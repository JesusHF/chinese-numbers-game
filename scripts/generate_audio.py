#!/usr/bin/env python3
"""
Generate and precision-trim natural language number audio assets.

- Chinese (zh): Qwen3-TTS CustomVoice via mlx-audio (local Apple Silicon GPU)
- Japanese (ja): edge-tts

Outputs are written to public/audio/<language>/<voice>/ so each language can
provide its own voices and token sets without changing the audio player.

Usage:
    python3 scripts/generate_audio.py                 # all languages and voices
    python3 scripts/generate_audio.py --lang ja       # Japanese voices only
    python3 scripts/generate_audio.py --lang zh --voice serena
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

ZH_TOKENS = [
    # Digits 0-9
    {"key": "0", "char": "零", "pinyin": "líng", "desc": "Zero"},
    {"key": "1", "char": "一", "pinyin": "yī", "desc": "One (Standard)"},
    {"key": "2", "char": "二", "pinyin": "èr", "desc": "Two (Standard/Digits)"},
    {"key": "2_liang", "char": "两", "pinyin": "liǎng", "desc": "Two (Before 百, 千, 万, 亿)"},
    {"key": "3", "char": "三", "pinyin": "sān", "desc": "Three"},
    {"key": "4", "char": "四", "pinyin": "sì", "desc": "Four"},
    {"key": "5", "char": "五", "pinyin": "wǔ", "desc": "Five"},
    {"key": "6", "char": "六", "pinyin": "liù", "desc": "Six"},
    {"key": "7", "char": "七", "pinyin": "qī", "desc": "Seven"},
    {"key": "8", "char": "八", "pinyin": "bā", "desc": "Eight"},
    {"key": "9", "char": "九", "pinyin": "jiǔ", "desc": "Nine"},

    # Base units
    {"key": "10", "char": "十", "pinyin": "shí", "desc": "Ten"},
    {"key": "100", "char": "百", "pinyin": "bǎi", "desc": "Hundred"},
    {"key": "1000", "char": "千", "pinyin": "qiān", "desc": "Thousand"},
    {"key": "10000", "char": "万", "pinyin": "wàn", "desc": "Ten Thousand (Myriad)"},
    {"key": "100000000", "char": "亿", "pinyin": "yì", "desc": "Hundred Million"},

    # Phone number special
    {"key": "yao", "char": "幺", "pinyin": "yāo", "desc": "One (Phone numbers / codes)"},

    # Date units
    {"key": "nian", "char": "年", "pinyin": "nián", "desc": "Year"},
    {"key": "yue", "char": "月", "pinyin": "yuè", "desc": "Month"},
    {"key": "hao", "char": "号", "pinyin": "hào", "desc": "Day (Spoken)"},
    {"key": "ri", "char": "日", "pinyin": "rì", "desc": "Day (Formal)"},

    # Time units & colloquial clock expressions
    {"key": "dian", "char": "点", "pinyin": "diǎn", "desc": "O'clock / Hour"},
    {"key": "fen", "char": "分", "pinyin": "fēn", "desc": "Minute"},
    {"key": "ban", "char": "半", "pinyin": "bàn", "desc": "Half past (:30)"},
    {"key": "yike", "char": "一刻", "pinyin": "yī kè", "desc": "Quarter past (:15)"},
    {"key": "sanke", "char": "三刻", "pinyin": "sān kè", "desc": "Three quarters past (:45)"},
    {"key": "cha", "char": "差", "pinyin": "chà", "desc": "Short of / minus minutes"},
]

JA_TOKENS = [
    # Digits 0-9
    {"key": "0", "char": "ゼロ", "pinyin": "zero", "desc": "Zero"},
    {"key": "1", "char": "いち", "pinyin": "ichi", "desc": "One"},
    {"key": "2", "char": "に", "pinyin": "ni", "desc": "Two"},
    {"key": "3", "char": "さん", "pinyin": "san", "desc": "Three"},
    {"key": "4", "char": "よん", "pinyin": "yon", "desc": "Four (Phone / dates)"},
    {"key": "5", "char": "ご", "pinyin": "go", "desc": "Five"},
    {"key": "6", "char": "ろく", "pinyin": "roku", "desc": "Six"},
    {"key": "7", "char": "なな", "pinyin": "nana", "desc": "Seven"},
    {"key": "8", "char": "はち", "pinyin": "hachi", "desc": "Eight"},
    {"key": "9", "char": "きゅう", "pinyin": "kyū", "desc": "Nine"},

    # Base units
    {"key": "10", "char": "じゅう", "pinyin": "jū", "desc": "Ten"},
    {"key": "100", "char": "ひゃく", "pinyin": "hyaku", "desc": "Hundred"},
    {"key": "1000", "char": "せん", "pinyin": "sen", "desc": "Thousand"},
    {"key": "10000", "char": "まん", "pinyin": "man", "desc": "Ten Thousand"},
    {"key": "100000000", "char": "おく", "pinyin": "oku", "desc": "Hundred Million"},

    # Rendaku sound shifts
    {"key": "300", "char": "さんびゃく", "pinyin": "sanbyaku", "desc": "300 (sanbyaku)"},
    {"key": "600", "char": "ろっぴゃく", "pinyin": "roppyaku", "desc": "600 (roppyaku)"},
    {"key": "800", "char": "はっぴゃく", "pinyin": "happyaku", "desc": "800 (happyaku)"},
    {"key": "3000", "char": "さんぜん", "pinyin": "sanzen", "desc": "3000 (sanzen)"},
    {"key": "8000", "char": "はっせん", "pinyin": "hassen", "desc": "8000 (hassen)"},
    {"key": "4_shi", "char": "し", "pinyin": "shi", "desc": "4 (shi, before 月/日)"},
    {"key": "7_shichi", "char": "しち", "pinyin": "shichi", "desc": "7 (shichi, in dates)"},
    {"key": "9_ku", "char": "く", "pinyin": "ku", "desc": "9 (ku, in dates)"},

    # Phone number separator and date units
    {"key": "no", "char": "の", "pinyin": "no", "desc": "Phone number chunk separator"},
    {"key": "gatsu", "char": "がつ", "pinyin": "gatsu", "desc": "Month (月)"},
    {"key": "nichi", "char": "にち", "pinyin": "nichi", "desc": "Day (日)"},
    {"key": "nen", "char": "ねん", "pinyin": "nen", "desc": "Year (年)"},

    # Irregular native day readings
    {"key": "tsuitachi", "char": "ついたち", "pinyin": "tsuitachi", "desc": "1st"},
    {"key": "futsuka", "char": "ふつか", "pinyin": "futsuka", "desc": "2nd"},
    {"key": "mikka", "char": "みっか", "pinyin": "mikka", "desc": "3rd"},
    {"key": "yokka", "char": "よっか", "pinyin": "yokka", "desc": "4th"},
    {"key": "itsuka", "char": "いつか", "pinyin": "itsuka", "desc": "5th"},
    {"key": "muika", "char": "むいか", "pinyin": "muika", "desc": "6th"},
    {"key": "nanoka", "char": "なのか", "pinyin": "nanoka", "desc": "7th"},
    {"key": "youka", "char": "ようか", "pinyin": "yōka", "desc": "8th"},
    {"key": "kokonoka", "char": "ここのか", "pinyin": "kokonoka", "desc": "9th"},
    {"key": "tooka", "char": "とおか", "pinyin": "tōka", "desc": "10th"},
    {"key": "hatsuka", "char": "はつか", "pinyin": "hatsuka", "desc": "20th"},

    # Time hours (regular suffix + irregular hours + half)
    {"key": "ji", "char": "じ", "pinyin": "ji", "desc": "O'clock (時)"},
    {"key": "yoji", "char": "よじ", "pinyin": "yoji", "desc": "4 o'clock"},
    {"key": "shichiji", "char": "しちじ", "pinyin": "shichiji", "desc": "7 o'clock"},
    {"key": "kuji", "char": "くじ", "pinyin": "kuji", "desc": "9 o'clock"},
    {"key": "han", "char": "はん", "pinyin": "han", "desc": "Half past (半)"},

    # Time minutes (combined rendaku/gemination-aware tokens for 0-59)
    {"key": "ippun", "char": "いっぷん", "pinyin": "ippun", "desc": "1 minute"},
    {"key": "nifun", "char": "にふん", "pinyin": "nifun", "desc": "2 minutes"},
    {"key": "sanpun", "char": "さんぷん", "pinyin": "sanpun", "desc": "3 minutes"},
    {"key": "yonpun", "char": "よんぷん", "pinyin": "yonpun", "desc": "4 minutes"},
    {"key": "gofun", "char": "ごふん", "pinyin": "gofun", "desc": "5 minutes"},
    {"key": "roppun", "char": "ろっぷん", "pinyin": "roppun", "desc": "6 minutes"},
    {"key": "nanafun", "char": "ななふん", "pinyin": "nanafun", "desc": "7 minutes"},
    {"key": "happun", "char": "はっぷん", "pinyin": "happun", "desc": "8 minutes"},
    {"key": "kyuufun", "char": "きゅうふん", "pinyin": "kyūfun", "desc": "9 minutes"},
    {"key": "juppun", "char": "じゅっぷん", "pinyin": "juppun", "desc": "10 minutes"},
]

QWEN3_DEFAULT_MODEL = "mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-8bit"
QWEN3_ZH_INSTRUCT = "Speak clearly, naturally, and at a steady, neutral pace."

LANGS = {
    "zh": {
        "voices": [
            {
                "id": "serena",
                "name": "Serena",
                "gender": "Female",
                "backend": "mlx_qwen3",
                "speaker": "Serena",
            },
            {
                "id": "dylan",
                "name": "Dylan",
                "gender": "Male",
                "backend": "mlx_qwen3",
                "speaker": "Dylan",
            },
        ],
        "tokens": ZH_TOKENS,
    },
    "ja": {
        "voices": [
            {"id": "nanami", "name": "Nanami", "gender": "Female", "backend": "edge_tts", "tts_voice": "ja-JP-NanamiNeural"},
            {"id": "keita", "name": "Keita", "gender": "Male", "backend": "edge_tts", "tts_voice": "ja-JP-KeitaNeural"},
        ],
        "tokens": JA_TOKENS,
    },
}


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


def build_manifest_entry(item, final_wav, duration):
    return {
        "key": item["key"],
        "char": item["char"],
        "pinyin": item["pinyin"],
        "desc": item["desc"],
        "file": f"{item['key']}.wav",
        "durationSec": round(duration, 3),
        "sizeBytes": os.path.getsize(final_wav),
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


async def generate_edge_tts_voice_assets(language, voice_conf, tokens, temp_dir, only_keys=None):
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
                manifest.append(existing_by_key[key])
            continue

        raw_mp3 = os.path.join(temp_dir, f"{language}_{voice_id}_{key}.mp3")
        raw_wav = os.path.join(temp_dir, f"{language}_{voice_id}_{key}_raw.wav")
        final_wav = os.path.join(output_dir, f"{key}.wav")

        await edge_tts.Communicate(char, tts_voice).save(raw_mp3)

        subprocess.run([
            "afconvert", "-f", "WAVE", "-d", "LEI16@24000", "-c", "1",
            raw_mp3, raw_wav,
        ], check=True)

        duration = trim_and_fade_audio(raw_wav, final_wav)
        manifest.append(build_manifest_entry(item, final_wav, duration))
        print(f"  ✓ [{language}/{voice_id}] {key:>9} ({item['pinyin']}) -> {duration:.3f}s")

        for temp_file in (raw_mp3, raw_wav):
            if os.path.exists(temp_file):
                os.remove(temp_file)

    write_manifest(output_dir, manifest)


def generate_qwen3_voice_assets(language, voice_conf, tokens, temp_dir, model, only_keys=None):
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
                manifest.append(existing_by_key[key])
            continue

        raw_wav = os.path.join(temp_dir, f"{language}_{voice_id}_{key}_raw.wav")
        final_wav = os.path.join(output_dir, f"{key}.wav")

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

        manifest.append(build_manifest_entry(item, final_wav, duration))

        warn = " [WARN: unusual duration]" if duration < 0.15 or duration > 0.90 else ""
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
        manifest.append(build_manifest_entry(item, final_wav, duration))
        print(f"  ✓ [{language}/{voice_id}] {key:>9} ({item['pinyin']}) -> {duration:.3f}s")

    write_manifest(output_dir, manifest)


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--lang", choices=["all", *LANGS], default="all")
    parser.add_argument("--voice", help="Generate only this voice id (requires --lang, not 'all')")
    parser.add_argument("--retrim", action="store_true", help="Re-trim existing WAV files in place with pad_ms=0")
    parser.add_argument("--keys", help="Comma-separated token keys to regenerate")
    parser.add_argument("--qwen3-model", default=QWEN3_DEFAULT_MODEL, help="Hugging Face / MLX model ID for Qwen3-TTS")
    args = parser.parse_args()

    only_keys = {k.strip() for k in args.keys.split(",") if k.strip()} if args.keys else None

    if args.voice and args.lang == "all":
        parser.error("--voice requires --lang zh or --lang ja")

    temp_dir = os.path.join(tempfile.gettempdir(), "language_neural_tmp")
    os.makedirs(temp_dir, exist_ok=True)

    qwen3_model = None

    for lang_id, lang_conf in LANGS.items():
        if args.lang != "all" and args.lang != lang_id:
            continue
        for voice_conf in lang_conf["voices"]:
            if args.voice and args.voice != voice_conf["id"]:
                continue
            if args.retrim:
                retrim_voice_assets(lang_id, voice_conf, lang_conf["tokens"])
            elif voice_conf["backend"] == "mlx_qwen3":
                if qwen3_model is None:
                    from mlx_audio.tts.utils import load_model

                    print(f"Loading Qwen3-TTS model: {args.qwen3_model} ...")
                    qwen3_model = load_model(args.qwen3_model)
                generate_qwen3_voice_assets(lang_id, voice_conf, lang_conf["tokens"], temp_dir, qwen3_model, only_keys=only_keys)
            else:
                await generate_edge_tts_voice_assets(lang_id, voice_conf, lang_conf["tokens"], temp_dir, only_keys=only_keys)

    print("\nAll requested audio assets processed successfully!")


if __name__ == "__main__":
    asyncio.run(main())
