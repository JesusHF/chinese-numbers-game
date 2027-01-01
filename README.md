# Chinese Numbers Game | 中文数字听力练习

An interactive web-based listening practice game for Mandarin Chinese and Japanese numbers. Switch languages from the header dropdown; each language supplies its own voices, UI labels, and question generators. The game trains listening comprehension with natural neural pronunciations, immediate autoplay, and modular practice modes.

## Features

- **Two languages, one contract**: `src/languages/zh` and `src/languages/ja` each provide a `LanguageDefinition` (voices, localized labels, question generator). Adding another language means adding a folder, not touching the game loop.
- **Extensible Practice Modes**:
  - **Classic Numbers**: Positional values (`十`/`千`/`万`/`亿` in Chinese, `百`/`千`/`万`/`億` in Japanese), internal zeroes, with language-specific sound shifts (e.g. `sanbyaku`, `roppyaku`, `sanzen`).
  - **Phone Numbers**: Spoken digit-by-digit — Chinese uses **yāo (幺)** for `1`; Japanese uses `yon`, `nana`, `kyū` and `no` between chunks.
  - **Dates**: Chinese months (`月`) and days (`号`), or Japanese months with native day readings (`ついたち`, `ふつか`, `みっか`…), with an optional year toggle.
- **Decoupled Difficulty & Range**:
  - **Difficulty**:
    - **Easy**: `0.9x` speed + visual scaffolding (Hanzi & Pinyin guides).
    - **Medium**: `1.0x` speed + **strict audio-only** (zero visual clues).
    - **Hard**: `1.2x` speed + **strict audio-only** (fast speech).
  - **Number Range**: Dual dropdowns (Min: `0` to `1,000,000`, Max: `9` to `9,999,999`) with smart defaults per difficulty.
  - **Rounded Numbers**: Optional classic-mode toggle that rounds to common amounts (e.g. `12,182 → 12,000`, `12,700 → 12,500`, `12,900 → 13,000`).
- **Live in-browser voices** (`runonweb`, Web Worker, downloaded on first use with a progress bar and MB/s readout):
  - **Chinese — Piper**: four Mandarin voices (WASM, ~21–63 MB each).
  - **Japanese — [Supertonic 3](https://huggingface.co/Supertone/supertonic-3)**: ten preset voices (5 female, 5 male) sharing one ~200 MB model (WebGPU, WASM fallback, 44.1 kHz).
  - Models are cached in Cache Storage; the storage button in the header lists them and lets you delete one or all. Note: `runonweb` is installed from `../runonweb.ai/packages/runonweb` until a release with Piper is published.
- **Detailed Feedback & Review**:
  - Instant check with Hanzi, tone-marked Pinyin, and structural breakdowns.
  - Results summary screen with replay for every attempted number.

## Getting Started

### Prerequisites

- [Bun](https://bun.sh)

### Installation & Run

```bash
# Install dependencies
bun install

# Start development server
bun run dev
```

Open `http://localhost:5173` in your browser.

### Scripts

- `bun run dev`: Starts local Vite dev server.
- `bun run build`: Type-checks and creates production build.
- `bun run preview`: Previews production build locally.
- `bun test`: Runs unit tests via Bun's built-in test runner.
- `python3 scripts/generate_audio.py`: Regenerates audio and silence-trims it into `public/audio/<lang>/<voice>/`.
  - Chinese (`--lang zh`) uses local **Qwen3-TTS** via `mlx-audio` (Apple Silicon, Python 3.10+, e.g. `.venv-tts/bin/python scripts/generate_audio.py --lang zh`).
  - Use `--voice <id>` to limit generation to a single voice.

## License

MIT
