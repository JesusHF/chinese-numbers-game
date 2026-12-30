#!/usr/bin/env python3
"""
Lightweight local HTTP server for real-time TTS testing (edge-tts & Chatterbox).

Supports:
  - GET  /api/tts/health   Check which TTS engines are importable and current device.
  - POST /api/tts          Generate audio for a full phrase (returns MP3 or WAV + timing headers).

Usage:
  # Low-power computer (edge-tts only):
  python3 scripts/realtime_tts_server.py

  # High-power computer (CUDA / Apple Silicon MPS with Chatterbox V3):
  .venv-chatterbox/bin/python scripts/realtime_tts_server.py --device auto --t3-model v3

  # Optional: pre-load Chatterbox on startup so question #1 doesn't pay model load latency:
  .venv-chatterbox/bin/python scripts/realtime_tts_server.py --preload-chatterbox
"""

import argparse
import asyncio
import importlib.util
import io
import json
import os
import shutil
import subprocess
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_EDGE_VOICES = {
    "zh": {
        "serena": "zh-CN-XiaoxiaoNeural",
        "dylan": "zh-CN-YunxiNeural",
        "default": "zh-CN-XiaoxiaoNeural",
    },
    "ja": {
        "nanami": "ja-JP-NanamiNeural",
        "keita": "ja-JP-KeitaNeural",
        "default": "ja-JP-NanamiNeural",
    },
}

DEFAULT_CHATTERBOX_T3_MODEL = "v3"


def is_module_available(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


def detect_torch_device(preferred: str = "auto") -> str:
    if preferred != "auto":
        return preferred
    if not is_module_available("torch"):
        return "cpu"
    import torch

    if torch.cuda.is_available():
        return "cuda"
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def pcm16_wav_bytes(audio_samples, sample_rate: int) -> bytes:
    import numpy as np

    samples = np.asarray(audio_samples, dtype=np.float32).reshape(-1)
    pcm = np.clip(samples, -1.0, 1.0)
    pcm = (pcm * 32767.0).astype("<i2")

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_out:
        wav_out.setparams((1, 2, int(sample_rate), len(pcm), "NONE", "not compressed"))
        wav_out.writeframes(pcm.tobytes())
    return buf.getvalue()


def clamp_speed(value) -> float:
    try:
        speed = float(value)
    except (TypeError, ValueError):
        return 1.0
    if not (speed == speed):  # NaN check
        return 1.0
    return min(2.0, max(0.5, speed))


def speed_to_edge_rate(speed: float) -> str:
    pct = round((clamp_speed(speed) - 1.0) * 100)
    return f"{pct:+d}%"


def apply_ffmpeg_atempo(wav_bytes: bytes, speed: float) -> tuple[bytes, bool]:
    """Time-stretches WAV audio without changing pitch using ffmpeg's atempo filter."""
    speed = clamp_speed(speed)
    if abs(speed - 1.0) <= 1e-3:
        return wav_bytes, True

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return wav_bytes, False

    try:
        proc = subprocess.run(
            [
                ffmpeg_bin,
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                "pipe:0",
                "-filter:a",
                f"atempo={speed:.4f}",
                "-f",
                "wav",
                "pipe:1",
            ],
            input=wav_bytes,
            capture_output=True,
            check=True,
        )
        return proc.stdout, True
    except subprocess.SubprocessError as exc:
        print(f"[realtime-tts] ffmpeg atempo failed, falling back to raw WAV: {exc}")
        return wav_bytes, False


async def synthesize_edge_tts(
    text: str, language: str, voice_id: str | None, speed: float = 1.0
) -> bytes:
    import edge_tts

    lang_voices = DEFAULT_EDGE_VOICES.get(language, DEFAULT_EDGE_VOICES["zh"])
    tts_voice = lang_voices.get(voice_id or "", lang_voices["default"])
    rate_str = speed_to_edge_rate(speed)

    communicate = edge_tts.Communicate(text, tts_voice, rate=rate_str)
    chunks: list[bytes] = []
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio":
            chunks.append(chunk["data"])

    audio_bytes = b"".join(chunks)
    if not audio_bytes:
        raise RuntimeError(f"edge-tts returned no audio for {text!r}")
    return audio_bytes


class ChatterboxManager:
    def __init__(self, device: str = "auto", t3_model: str = DEFAULT_CHATTERBOX_T3_MODEL):
        self.preferred_device = device
        self.t3_model = t3_model
        self.resolved_device: str | None = None
        self.model = None
        self.lock = threading.Lock()
        self.load_ms: float | None = None

    def ensure_loaded(self) -> tuple[object, str, float | None]:
        """Loads Chatterbox lazily once. Returns (model, device, load_ms_if_just_loaded)."""
        if self.model is not None and self.resolved_device is not None:
            return self.model, self.resolved_device, None

        import torch
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS

        t0 = time.perf_counter()
        resolved = detect_torch_device(self.preferred_device)
        if resolved == "cpu":
            torch.set_num_threads(min(4, os.cpu_count() or 1))

        print(f"[realtime-tts] Loading Chatterbox Multilingual (t3={self.t3_model}) on {resolved} ...")
        model = ChatterboxMultilingualTTS.from_pretrained(
            device=resolved,
            t3_model=self.t3_model,
        )
        load_ms = (time.perf_counter() - t0) * 1000.0
        self.model = model
        self.resolved_device = resolved
        self.load_ms = load_ms
        print(f"[realtime-tts] Chatterbox loaded in {load_ms:.0f} ms on {resolved}")
        return model, resolved, load_ms

    def synthesize(self, text: str, language_id: str) -> tuple[bytes, str, float, float | None]:
        """Synthesizes text and returns (wav_bytes, device, gen_ms, load_ms_if_just_loaded)."""
        with self.lock:
            model, device, just_loaded_ms = self.ensure_loaded()
            sample_rate = getattr(model, "sr", 24000)

            t0 = time.perf_counter()
            wav = model.generate(
                text,
                language_id=language_id,
                cfg_weight=0.5,
                exaggeration=0.5,
                repetition_penalty=1.2,
            )
            gen_ms = (time.perf_counter() - t0) * 1000.0
            audio_bytes = pcm16_wav_bytes(wav.detach().cpu().squeeze(), sample_rate)
            return audio_bytes, device, gen_ms, just_loaded_ms


def make_handler(chatterbox: ChatterboxManager):
    edge_available = is_module_available("edge_tts")
    chatterbox_available = is_module_available("chatterbox") and is_module_available("torch")

    class RealtimeTtsHandler(BaseHTTPRequestHandler):
        def _send_cors_headers(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header(
                "Access-Control-Expose-Headers",
                "X-TTS-Engine, X-TTS-Gen-Ms, X-TTS-Model-Load-Ms, X-TTS-Device, X-TTS-Voice, X-TTS-Rate-Applied",
            )

        def _send_json(self, status: int, payload: dict):
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self._send_cors_headers()
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format, *args):
            print(f"[realtime-tts] {self.address_string()} - {format % args}")

        def do_OPTIONS(self):
            self.send_response(204)
            self._send_cors_headers()
            self.end_headers()

        def do_GET(self):
            if self.path.split("?", 1)[0] == "/api/tts/health":
                self._send_json(
                    200,
                    {
                        "status": "ok",
                        "edgeTtsAvailable": edge_available,
                        "chatterboxAvailable": chatterbox_available,
                        "chatterboxLoaded": chatterbox.model is not None,
                        "device": chatterbox.resolved_device or detect_torch_device(chatterbox.preferred_device),
                        "t3Model": chatterbox.t3_model,
                        "ffmpegAvailable": shutil.which("ffmpeg") is not None,
                    },
                )
                return

            self._send_json(404, {"error": "Not found"})

        def do_POST(self):
            if self.path.split("?", 1)[0] != "/api/tts":
                self._send_json(404, {"error": "Not found"})
                return

            try:
                content_length = int(self.headers.get("Content-Length", "0"))
                raw_body = self.rfile.read(content_length) if content_length > 0 else b"{}"
                data = json.loads(raw_body.decode("utf-8"))
            except (ValueError, UnicodeDecodeError) as exc:
                self._send_json(400, {"error": f"Invalid JSON body: {exc}"})
                return

            text = str(data.get("text", "")).strip()
            engine = str(data.get("engine", "edge-tts")).strip()
            language = str(data.get("language", "zh")).strip() or "zh"
            voice_id = data.get("voice")
            speed = clamp_speed(data.get("speed", 1.0))

            if not text:
                self._send_json(400, {"error": "Missing 'text' field"})
                return

            try:
                if engine == "edge-tts":
                    if not edge_available:
                        self._send_json(
                            503,
                            {"error": "edge-tts is not installed in this Python env (pip install edge-tts)."},
                        )
                        return
                    lang_voices = DEFAULT_EDGE_VOICES.get(language, DEFAULT_EDGE_VOICES["zh"])
                    resolved_voice = lang_voices.get(voice_id or "", lang_voices["default"])

                    t0 = time.perf_counter()
                    audio_bytes = asyncio.run(synthesize_edge_tts(text, language, voice_id, speed))
                    gen_ms = (time.perf_counter() - t0) * 1000.0

                    self.send_response(200)
                    self.send_header("Content-Type", "audio/mpeg")
                    self.send_header("Content-Length", str(len(audio_bytes)))
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("X-TTS-Engine", "edge-tts")
                    self.send_header("X-TTS-Gen-Ms", f"{gen_ms:.1f}")
                    self.send_header("X-TTS-Device", "cloud")
                    self.send_header("X-TTS-Voice", resolved_voice)
                    self.send_header("X-TTS-Rate-Applied", "true")
                    self._send_cors_headers()
                    self.end_headers()
                    self.wfile.write(audio_bytes)
                    return

                if engine == "chatterbox":
                    if not chatterbox_available:
                        self._send_json(
                            503,
                            {
                                "error": (
                                    "chatterbox-tts / torch is not installed in this Python env. "
                                    "Run this server with your Chatterbox virtualenv."
                                )
                            },
                        )
                        return
                    audio_bytes, device, gen_ms, load_ms = chatterbox.synthesize(text, language)
                    audio_bytes, rate_applied = apply_ffmpeg_atempo(audio_bytes, speed)

                    self.send_response(200)
                    self.send_header("Content-Type", "audio/wav")
                    self.send_header("Content-Length", str(len(audio_bytes)))
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("X-TTS-Engine", "chatterbox")
                    self.send_header("X-TTS-Gen-Ms", f"{gen_ms:.1f}")
                    if load_ms is not None:
                        self.send_header("X-TTS-Model-Load-Ms", f"{load_ms:.1f}")
                    self.send_header("X-TTS-Device", device)
                    self.send_header("X-TTS-Voice", f"chatterbox-{chatterbox.t3_model}")
                    self.send_header("X-TTS-Rate-Applied", "true" if rate_applied else "false")
                    self._send_cors_headers()
                    self.end_headers()
                    self.wfile.write(audio_bytes)
                    return

                self._send_json(400, {"error": f"Unsupported engine: {engine!r}"})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})

    return RealtimeTtsHandler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--device", choices=["auto", "cpu", "cuda", "mps"], default="auto")
    parser.add_argument("--t3-model", choices=["v2", "v3"], default=DEFAULT_CHATTERBOX_T3_MODEL)
    parser.add_argument(
        "--preload-chatterbox",
        action="store_true",
        help="Load Chatterbox into memory on startup instead of on the first request",
    )
    args = parser.parse_args()

    chatterbox = ChatterboxManager(device=args.device, t3_model=args.t3_model)
    if args.preload_chatterbox:
        with chatterbox.lock:
            chatterbox.ensure_loaded()

    edge_ok = is_module_available("edge_tts")
    cb_ok = is_module_available("chatterbox") and is_module_available("torch")
    detected_device = detect_torch_device(args.device)

    print(
        f"[realtime-tts] Listening on http://{args.host}:{args.port} "
        f"(edge-tts={'yes' if edge_ok else 'no'}, chatterbox={'yes' if cb_ok else 'no'}, device={detected_device}, t3={args.t3_model})"
    )

    server = ThreadingHTTPServer((args.host, args.port), make_handler(chatterbox))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[realtime-tts] Shutting down.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
