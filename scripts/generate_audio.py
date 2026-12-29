#!/usr/bin/env python3
"""
Generate and precision-trim natural language number audio assets.

- Chinese (zh): Chatterbox Multilingual V3 (default voice, native chunks) via chatterbox-tts,
  plus legacy Qwen3-TTS voices (Serena/Dylan) via mlx-audio
- Japanese (ja): edge-tts

Outputs are written to public/audio/<language>/<voice>/ so each language and
voice can provide its own token set without changing the audio player.

Usage:
    python3 scripts/generate_audio.py                 # all languages and voices
    python3 scripts/generate_audio.py --lang ja       # Japanese voices only
    python3 scripts/generate_audio.py --lang zh --voice chatterbox
    python3 scripts/generate_audio.py --lang zh --voice chatterbox --skip-existing
    python3 scripts/generate_audio.py --lang zh --voice chatterbox --keys 1,2,3
    python3 scripts/generate_audio.py --config custom.json --lang ja
"""

import argparse
import asyncio
import json
import os
import struct
import subprocess
import tempfile
import wave

AUDIO_BASE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../public/audio"))
DEFAULT_CONFIG_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "audio_config.json"))


def load_audio_config(config_path=DEFAULT_CONFIG_PATH):
    with open(config_path, "r", encoding="utf-8") as f:
        config = json.load(f)
    return config


AUDIO_CONFIG = load_audio_config()
QWEN3_DEFAULT_MODEL = AUDIO_CONFIG["qwen3"]["defaultModel"]
QWEN3_ZH_INSTRUCT = AUDIO_CONFIG["qwen3"]["zhInstruct"]
CHATTERBOX_DEFAULT_MODEL = AUDIO_CONFIG["chatterbox"]["model"]
CHATTERBOX_DEFAULT_T3_MODEL = AUDIO_CONFIG["chatterbox"]["t3Model"]
CHATTERBOX_DEFAULT_LANGUAGE_ID = AUDIO_CONFIG["chatterbox"]["languageId"]
LANGS = AUDIO_CONFIG["languages"]


def trim_and_fade_audio(input_wav_path, output_wav_path, threshold_ratio=0.02, pad_ms=0, fade_ms=10):
    with wave.open(input_wav_path, 'rb') as w:
        nchannels = w.getnchannels()
        sampwidth = w.getsampwidth()
        framerate = w.getframerate()
        nframes = w.getnframes()
        raw_frames = w.readframes(nframes)

    assert sampwidth == 2, "Only 16-bit PCM is supported"

    total_samples = nframes * nchannels
    samples = list(struct.unpack(f'<{total_samples}h', raw_frames))
    if not samples:
        return 0.0

    peak = max(abs(s) for s in samples)
    threshold = max(300, int(peak * threshold_ratio))

    start_frame = 0
    for i in range(0, total_samples, nchannels):
        frame_max = max(abs(samples[i + c]) for c in range(nchannels))
        if frame_max > threshold:
            pad_frames = int(framerate * (pad_ms / 1000.0))
            start_frame = max(0, (i // nchannels) - pad_frames)
            break

    end_frame = nframes
    for i in range(total_samples - nchannels, -1, -nchannels):
        frame_max = max(abs(samples[i + c]) for c in range(nchannels))
        if frame_max > threshold:
            pad_frames = int(framerate * (pad_ms / 1000.0))
            end_frame = min(nframes, (i // nchannels) + 1 + pad_frames)
            break

    trimmed_samples = samples[start_frame * nchannels : end_frame * nchannels]
    trimmed_frame_count = len(trimmed_samples) // nchannels

    fade_frames = min(trimmed_frame_count // 4, int(framerate * (fade_ms / 1000.0)))
    if fade_frames > 0:
        for f in range(fade_frames):
            factor = f / float(fade_frames)
            for c in range(nchannels):
                idx = f * nchannels + c
                trimmed_samples[idx] = int(trimmed_samples[idx] * factor)
                end_idx = (trimmed_frame_count - 1 - f) * nchannels + c
                trimmed_samples[end_idx] = int(trimmed_samples[end_idx] * factor)

    with wave.open(output_wav_path, 'wb') as out_w:
        out_w.setparams((nchannels, sampwidth, framerate, trimmed_frame_count, 'NONE', 'not compressed'))
        out_w.writeframes(struct.pack(f'<{len(trimmed_samples)}h', *trimmed_samples))

    return trimmed_frame_count / float(framerate)


def build_manifest_entry(item):
    return {
        "key": item["key"],
        "file": f"{item['key']}.wav",
    }


def write_manifest(output_dir, manifest):
    manifest_path = os.path.join(output_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)


def write_pcm16_wav(wav_path, audio_samples, sample_rate):
    import numpy as np

    arr = np.asarray(audio_samples, dtype=np.float32).flatten()
    peak = float(np.max(np.abs(arr))) if arr.size > 0 else 0.0
    if peak > 1.0:
        arr = arr / peak
    pcm = np.clip(arr * 32767.0, -32768, 32767).astype("<i2")

    with wave.open(wav_path, "wb") as out_w:
        out_w.setparams((1, 2, int(sample_rate), len(pcm), "NONE", "not compressed"))
        out_w.writeframes(pcm.tobytes())


async def generate_edge_tts_voice_assets(language, voice_conf, tokens, temp_dir, only_keys=None, skip_existing=False):
    import edge_tts

    voice_id = voice_conf["id"]
    tts_voice = voice_conf["tts_voice"]
    output_dir = os.path.join(AUDIO_BASE_DIR, language, voice_id)
    os.makedirs(output_dir, exist_ok=True)

    manifest_path = os.path.join(output_dir, "manifest.json")
    existing_by_key = {}
    if only_keys and os.path.exists(manifest_path):
        with open(manifest_path, "r", encoding="utf-8") as f:
            existing_by_key = {entry["key"]: entry for entry in json.load(f)}

    manifest = []
    print(f"\n--- {language}/{voice_id}: {voice_conf['name']} ({tts_voice}) ---")

    for item in tokens:
        key = item["key"]
        char = item["char"]

        if only_keys and key not in only_keys:
            if key in existing_by_key:
                manifest.append({"key": existing_by_key[key]["key"], "file": existing_by_key[key]["file"]})
            continue

        raw_mp3 = os.path.join(temp_dir, f"{language}_{voice_id}_{key}.mp3")
        raw_wav = os.path.join(temp_dir, f"{language}_{voice_id}_{key}_raw.wav")
        final_wav = os.path.join(output_dir, f"{key}.wav")

        if skip_existing and os.path.exists(final_wav):
            manifest.append(build_manifest_entry(item))
            print(f"  • [{language}/{voice_id}] {key:>9} (existing)")
            continue

        await edge_tts.Communicate(char, tts_voice).save(raw_mp3)

        subprocess.run([
            "afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1",
            raw_mp3, raw_wav,
        ], check=True)

        duration = trim_and_fade_audio(raw_wav, final_wav)
        manifest.append(build_manifest_entry(item))
        print(f"  ✓ [{language}/{voice_id}] {key:>9} ({item['pinyin']}) -> {duration:.3f}s")

        for temp_file in (raw_mp3, raw_wav):
            if os.path.exists(temp_file):
                os.remove(temp_file)

    write_manifest(output_dir, manifest)


def generate_qwen3_voice_assets(language, voice_conf, tokens, temp_dir, model, only_keys=None, skip_existing=False):
    voice_id = voice_conf["id"]
    speaker = voice_conf["speaker"]
    output_dir = os.path.join(AUDIO_BASE_DIR, language, voice_id)
    os.makedirs(output_dir, exist_ok=True)

    sample_rate = getattr(model, "sample_rate", 24000)
    manifest_path = os.path.join(output_dir, "manifest.json")
    existing_by_key = {}
    if only_keys and os.path.exists(manifest_path):
        with open(manifest_path, "r", encoding="utf-8") as f:
            existing_by_key = {entry["key"]: entry for entry in json.load(f)}

    manifest = []
    print(f"\n--- {language}/{voice_id}: {voice_conf['name']} (Qwen3-TTS speaker={speaker}) ---")

    for item in tokens:
        key = item["key"]
        char = item["char"]

        if only_keys and key not in only_keys:
            if key in existing_by_key:
                manifest.append({"key": existing_by_key[key]["key"], "file": existing_by_key[key]["file"]})
            continue

        raw_wav = os.path.join(temp_dir, f"{language}_{voice_id}_{key}_raw.wav")
        final_wav = os.path.join(output_dir, f"{key}.wav")

        if skip_existing and os.path.exists(final_wav):
            manifest.append(build_manifest_entry(item))
            print(f"  • [{language}/{voice_id}] {key:>9} (existing)")
            continue

        duration = 0.0
        max_attempts = 4
        for attempt in range(1, max_attempts + 1):
            results = list(
                model.generate_custom_voice(
                    text=char,
                    speaker=speaker,
                    language="Chinese",
                    instruct=QWEN3_ZH_INSTRUCT,
                )
            )
            if not results:
                raise RuntimeError(f"Qwen3-TTS returned no audio for {language}/{voice_id}/{key}")

            write_pcm16_wav(raw_wav, results[0].audio, sample_rate)
            duration = trim_and_fade_audio(raw_wav, final_wav)
            if 0.15 <= duration <= 0.90:
                break
            print(f"  ! [{language}/{voice_id}] {key} attempt {attempt}/{max_attempts} had unusual duration ({duration:.3f}s), retrying...")

        manifest.append(build_manifest_entry(item))

        warn = " [WARN: unusual duration]" if duration < 0.15 or duration > 0.90 else ""
        print(f"  ✓ [{language}/{voice_id}] {key:>9} ({item['pinyin']}) -> {duration:.3f}s{warn}")

        if os.path.exists(raw_wav):
            os.remove(raw_wav)

    write_manifest(output_dir, manifest)


def generate_chatterbox_voice_assets(language, voice_conf, tokens, temp_dir, model, only_keys=None, skip_existing=False):
    voice_id = voice_conf["id"]
    output_dir = os.path.join(AUDIO_BASE_DIR, language, voice_id)
    os.makedirs(output_dir, exist_ok=True)

    language_id = voice_conf.get("languageId", CHATTERBOX_DEFAULT_LANGUAGE_ID)
    cfg_weight = voice_conf.get("cfgWeight", 0.5)
    exaggeration = voice_conf.get("exaggeration", 0.5)
    repetition_penalty = voice_conf.get("repetitionPenalty", 1.2)
    sample_rate = getattr(model, "sr", 24000)

    manifest_path = os.path.join(output_dir, "manifest.json")
    existing_by_key = {}
    if only_keys and os.path.exists(manifest_path):
        with open(manifest_path, "r", encoding="utf-8") as f:
            existing_by_key = {entry["key"]: entry for entry in json.load(f)}

    manifest = []
    print(f"\n--- {language}/{voice_id}: {voice_conf['name']} (Chatterbox language={language_id}) ---")

    for item in tokens:
        key = item["key"]
        char = item["char"]

        if only_keys and key not in only_keys:
            if key in existing_by_key:
                manifest.append({"key": existing_by_key[key]["key"], "file": existing_by_key[key]["file"]})
            continue

        raw_wav = os.path.join(temp_dir, f"{language}_{voice_id}_{key}_raw.wav")
        final_wav = os.path.join(output_dir, f"{key}.wav")

        if skip_existing and os.path.exists(final_wav):
            manifest.append(build_manifest_entry(item))
            print(f"  • [{language}/{voice_id}] {key:>9} (existing)")
            continue

        wav = model.generate(
            char,
            language_id=language_id,
            cfg_weight=cfg_weight,
            exaggeration=exaggeration,
            repetition_penalty=repetition_penalty,
        )
        write_pcm16_wav(raw_wav, wav.detach().cpu().squeeze(), sample_rate)
        duration = trim_and_fade_audio(raw_wav, final_wav)

        manifest.append(build_manifest_entry(item))
        warn = " [WARN: unusual duration]" if duration < 0.15 or duration > 1.20 else ""
        print(f"  ✓ [{language}/{voice_id}] {key:>9} ({item['pinyin']}) -> {duration:.3f}s{warn}")

        if os.path.exists(raw_wav):
            os.remove(raw_wav)

    write_manifest(output_dir, manifest)


def retrim_voice_assets(language, voice_conf, tokens):
    """Re-trim existing WAV files in place with pad_ms=0 and refresh manifest metadata."""
    voice_id = voice_conf["id"]
    output_dir = os.path.join(AUDIO_BASE_DIR, language, voice_id)
    if not os.path.isdir(output_dir):
        print(f"Skipping missing directory: {output_dir}")
        return

    manifest = []
    print(f"\n--- Retrimming {language}/{voice_id}: {voice_conf['name']} ---")

    for item in tokens:
        key = item["key"]
        final_wav = os.path.join(output_dir, f"{key}.wav")
        if not os.path.exists(final_wav):
            print(f"  ! Missing {final_wav}, skipping")
            continue

        duration = trim_and_fade_audio(final_wav, final_wav, pad_ms=0)
        manifest.append(build_manifest_entry(item))
        print(f"  ✓ [{language}/{voice_id}] {key:>9} ({item['pinyin']}) -> {duration:.3f}s")

    write_manifest(output_dir, manifest)


async def main():
    global AUDIO_CONFIG, QWEN3_DEFAULT_MODEL, QWEN3_ZH_INSTRUCT, CHATTERBOX_DEFAULT_MODEL, CHATTERBOX_DEFAULT_T3_MODEL, CHATTERBOX_DEFAULT_LANGUAGE_ID, LANGS

    config_parser = argparse.ArgumentParser(add_help=False)
    config_parser.add_argument("--config", default=DEFAULT_CONFIG_PATH)
    config_args, _ = config_parser.parse_known_args()

    AUDIO_CONFIG = load_audio_config(config_args.config)
    QWEN3_DEFAULT_MODEL = AUDIO_CONFIG["qwen3"]["defaultModel"]
    QWEN3_ZH_INSTRUCT = AUDIO_CONFIG["qwen3"]["zhInstruct"]
    CHATTERBOX_DEFAULT_MODEL = AUDIO_CONFIG["chatterbox"]["model"]
    CHATTERBOX_DEFAULT_T3_MODEL = AUDIO_CONFIG["chatterbox"]["t3Model"]
    CHATTERBOX_DEFAULT_LANGUAGE_ID = AUDIO_CONFIG["chatterbox"]["languageId"]
    LANGS = AUDIO_CONFIG["languages"]

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", default=config_args.config, help="Path to audio config JSON")
    parser.add_argument("--lang", choices=["all", *LANGS], default="all")
    parser.add_argument("--voice", help="Generate only this voice id (requires --lang, not 'all')")
    parser.add_argument("--retrim", action="store_true", help="Re-trim existing WAV files in place with pad_ms=0")
    parser.add_argument("--keys", help="Comma-separated token keys to regenerate (overrides config generateKeys)")
    parser.add_argument("--skip-existing", action="store_true", help="Skip generation for keys whose WAV already exists")
    parser.add_argument("--device", choices=["auto", "cpu", "cuda", "mps"], default="auto", help="Device for Chatterbox inference")
    parser.add_argument("--t3-model", default=CHATTERBOX_DEFAULT_T3_MODEL, choices=["v2", "v3"], help="Chatterbox multilingual T3 checkpoint")
    args = parser.parse_args()

    cli_keys = {k.strip() for k in args.keys.split(",") if k.strip()} if args.keys else None

    if args.voice and args.lang == "all":
        parser.error("--voice requires --lang zh or --lang ja")

    temp_dir = os.path.join(tempfile.gettempdir(), "language_neural_tmp")
    os.makedirs(temp_dir, exist_ok=True)

    chatterbox_model = None
    qwen3_model = None
    device = args.device

    for lang_id, lang_conf in LANGS.items():
        if args.lang != "all" and args.lang != lang_id:
            continue
        only_keys = cli_keys if cli_keys is not None else (
            set(lang_conf["generateKeys"]) if "generateKeys" in lang_conf else None
        )
        for voice_conf in lang_conf["voices"]:
            if args.voice and args.voice != voice_conf["id"]:
                continue
            token_set = voice_conf.get("tokenSet")
            tokens = lang_conf["tokenSets"][token_set] if token_set else lang_conf["tokens"]
            if args.retrim:
                retrim_voice_assets(lang_id, voice_conf, tokens)
            elif voice_conf["backend"] == "chatterbox":
                if chatterbox_model is None:
                    import torch
                    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

                    resolved_device = device
                    if resolved_device == "auto":
                        resolved_device = (
                            "cuda" if torch.cuda.is_available()
                            else "mps" if torch.backends.mps.is_available()
                            else "cpu"
                        )
                    if resolved_device == "cpu":
                        torch.set_num_threads(min(4, os.cpu_count() or 1))
                    print(f"Loading Chatterbox ({CHATTERBOX_DEFAULT_MODEL}, t3={args.t3_model}) on {resolved_device} ...")
                    chatterbox_model = ChatterboxMultilingualTTS.from_pretrained(
                        device=resolved_device,
                        t3_model=args.t3_model,
                    )
                generate_chatterbox_voice_assets(
                    lang_id, voice_conf, tokens, temp_dir, chatterbox_model,
                    only_keys=only_keys, skip_existing=args.skip_existing,
                )
            elif voice_conf["backend"] == "mlx_qwen3":
                if qwen3_model is None:
                    from mlx_audio.tts.utils import load_model

                    print(f"Loading Qwen3-TTS model: {QWEN3_DEFAULT_MODEL} ...")
                    qwen3_model = load_model(QWEN3_DEFAULT_MODEL)
                generate_qwen3_voice_assets(
                    lang_id, voice_conf, tokens, temp_dir, qwen3_model,
                    only_keys=only_keys, skip_existing=args.skip_existing,
                )
            else:
                await generate_edge_tts_voice_assets(
                    lang_id, voice_conf, tokens, temp_dir,
                    only_keys=only_keys, skip_existing=args.skip_existing,
                )

    print("\nAll requested audio assets processed successfully!")


if __name__ == "__main__":
    asyncio.run(main())
