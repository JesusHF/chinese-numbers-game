# Piper Chinese voices: loading bar and cached-model settings

Plan for replacing the pre-rendered Chinese WAVs with live **Piper** synthesis (via the `runonweb` SDK), with:

1. a **loading bar** (progress + MB/s) while a voice downloads, and
2. a **settings menu** that lists cached voices and lets the user delete one or all of them.

Scope: **Chinese only, Piper only, the 4 Mandarin voices**. Japanese keeps its current pre-cached audio.

Reference implementation (same design, in the runonweb site): `packages/web/src/scripts/models/ui.ts` (progress + speed), `packages/web/src/scripts/storage-panel.ts` and `packages/web/src/components/StoragePanel.astro` (storage popover).

---

## 1. The four voices

All are in `rhasspy/piper-voices` under `zh/zh_CN/`. They are Mandarin, trained on pinyin phonemes, so **no eSpeak download is needed**; only the `.onnx` + `.onnx.json` files.

| Voice id (`TTSVoice.id`) | Label | Size | Sample rate |
| --- | --- | --- | --- |
| `zh_CN-chaowen-medium` | Chaowen | ~63 MB | 22.05 kHz |
| `zh_CN-huayan-medium` | Huayan | ~63 MB | 22.05 kHz |
| `zh_CN-huayan-x_low` | Huayan (x-low, small) | ~21 MB | 16 kHz |
| `zh_CN-xiao_ya-medium` | Xiao Ya | ~63 MB | 22.05 kHz |

Each voice is downloaded **on first use** and cached in the browser (Cache Storage, bucket `runonweb-piper-tts`). The x-low voice is the quick option for slow connections.

Replace the voices in `src/languages/zh/index.ts`:

```ts
voices: {
  'zh_CN-chaowen-medium':  { id: 'zh_CN-chaowen-medium',  name: 'Chaowen',  gender: 'Female', avatar: '👩' },
  'zh_CN-huayan-medium':   { id: 'zh_CN-huayan-medium',   name: 'Huayan',   gender: 'Female', avatar: '👩' },
  'zh_CN-huayan-x_low':    { id: 'zh_CN-huayan-x_low',    name: 'Huayan (light)', gender: 'Female', avatar: '👩' },
  'zh_CN-xiao_ya-medium':  { id: 'zh_CN-xiao_ya-medium',  name: 'Xiao Ya',  gender: 'Female', avatar: '👩' },
},
defaultVoice: 'zh_CN-huayan-x_low', // smallest download for first run; switch if you prefer quality
```

Piper does not publish gender. Check by ear and adjust `gender`/`avatar` (the `VoiceConfig` type requires them).

## 2. Install the SDK

```bash
npm install runonweb
```

Needs a `runonweb` release that includes Piper (`piper-voices` size, `fetchPiperVoices`) and the storage helpers in `runonweb/core`. Until it is published, use `npm install ../runonweb.ai/packages/runonweb` (or `npm link`).

Relevant imports:

```ts
import { TextToSpeech } from 'runonweb/tts'
import {
  listCachedModels,
  clearModelCache,
  clearAllModelCache,
  storageEstimate,
  formatBytes,
  type ProgressInfo,
  type CachedModel,
} from 'runonweb/core'
```

## 3. Synthesis service (`src/utils/piperTTS.ts`)

Run the engine in a **Web Worker** so inference never blocks the UI. Vite supports `new Worker(new URL(...), { type: 'module' })`.

`src/workers/piper.worker.ts`:

```ts
import { TextToSpeech } from 'runonweb/tts'
import type { ProgressInfo } from 'runonweb/core'

type In =
  | { type: 'load'; voice: string }
  | { type: 'speak'; id: number; text: string; voice: string; speed?: number }

type Out =
  | { type: 'progress'; info: ProgressInfo }
  | { type: 'ready' }
  | { type: 'audio'; id: number; chunks: Float32Array[]; samplingRate: number }
  | { type: 'error'; id?: number; message: string }

let tts: TextToSpeech | null = null
const post = (m: Out, t?: Transferable[]) => self.postMessage(m, t ? { transfer: t } : undefined)

self.onmessage = async ({ data }: MessageEvent<In>) => {
  try {
    if (data.type === 'load') {
      tts ??= new TextToSpeech({
        size: 'piper-voices',
        voice: data.voice,
        onProgress: (info) => post({ type: 'progress', info }),
      })
      await tts.load() // downloads the default voice (or reads it from cache)
      post({ type: 'ready' })
      return
    }
    if (!tts) throw new Error('Piper is not loaded')
    const chunks: Float32Array[] = []
    let samplingRate = 22050
    // Passing another `voice` loads that model on demand; the engine keeps the last two in memory.
    for await (const c of tts.speakStream(data.text, { voice: data.voice, speed: data.speed })) {
      chunks.push(c.audio)
      samplingRate = c.samplingRate
    }
    post({ type: 'audio', id: data.id, chunks, samplingRate }, chunks.map((c) => c.buffer))
  } catch (e) {
    post({ type: 'error', id: (data as { id?: number }).id, message: e instanceof Error ? e.message : String(e) })
  }
}
```

Main thread wrapper, exposing `load(voice, onProgress)` and `speak(text, voice, speed)` that resolves with an `AudioBuffer`:

```ts
export class PiperService {
  private worker = new Worker(new URL('../workers/piper.worker.ts', import.meta.url), { type: 'module' })
  private nextId = 1
  private pending = new Map<number, { resolve: (r: { chunks: Float32Array[]; samplingRate: number }) => void; reject: (e: Error) => void }>()
  private onProgress?: (info: ProgressInfo) => void
  private ready?: { resolve: () => void; reject: (e: Error) => void }

  constructor() {
    this.worker.onmessage = ({ data }) => {
      if (data.type === 'progress') this.onProgress?.(data.info)
      else if (data.type === 'ready') this.ready?.resolve()
      else if (data.type === 'audio') this.pending.get(data.id)?.resolve(data), this.pending.delete(data.id)
      else if (data.type === 'error') {
        const err = new Error(data.message)
        if (data.id != null) this.pending.get(data.id)?.reject(err), this.pending.delete(data.id)
        else this.ready?.reject(err)
      }
    }
  }

  load(voice: string, onProgress?: (info: ProgressInfo) => void) {
    this.onProgress = onProgress
    return new Promise<void>((resolve, reject) => {
      this.ready = { resolve, reject }
      this.worker.postMessage({ type: 'load', voice })
    })
  }

  speak(text: string, voice: string, speed = 1) {
    const id = this.nextId++
    return new Promise<{ chunks: Float32Array[]; samplingRate: number }>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.worker.postMessage({ type: 'speak', id, text, voice, speed })
    })
  }
}
```

Hook it into `audioPlayer`: instead of fetching `public/audio/zh/<voice>/<token>.wav`, call `speak()` for the question text (see section 6), build an `AudioBuffer` from the Float32 chunks with `ctx.createBuffer(1, total, samplingRate)` and play it through the existing Web Audio scheduling.

### Switching voices

- Selecting another voice calls `load(voice)` again (shows the loading bar the first time, instant when cached).
- Preloading: after the first voice is ready, do not auto-download the others. Only download when the user picks one.

## 4. Loading bar

`TextToSpeech` calls `onProgress` with `ProgressInfo` (`status`, `file`, `loaded`, `total`, `progress` 0 to 100). Piper downloads the `.onnx` (large) and the `.onnx.json` (tiny), so the percentage reflects the model file.

### Component (`src/components/ModelLoadingBar.tsx`)

The demo shows two things: a **status line** with the download progress text (for example `progress: es_MX-ald-medium.onnx (100%)`, plus a backend badge like `WASM · Piper` and the elapsed time on the right), and the **bar** with the speed (`40 MB/s`) next to it. Build both:

State: `progress: number | null` (`null` hides the bar), `speed: number | null`, `status: string`, `elapsedMs: number`.

```tsx
import { formatBytes } from 'runonweb/core'

export function ModelLoadingBar({ progress, speed, status, elapsedMs }: {
  progress: number | null
  speed: number | null
  status: string
  elapsedMs: number
}) {
  if (progress == null) return null
  return (
    <div role="status" aria-live="polite" className="font-mono text-xs uppercase">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">
        <span className="text-white/60">WASM · Piper</span>
        {/* e.g. "progress: zh_CN-huayan-medium.onnx (63%)" */}
        <span className="flex-1 px-6 text-white">{status}</span>
        <span className="text-amber-400">{(elapsedMs / 1000).toFixed(2)} s</span>
      </div>
      <div className="flex items-center gap-3 px-4 py-3">
        <progress
          className="h-1.5 flex-1 accent-amber-400"
          value={progress}
          max={100}
          aria-valuetext={`${Math.round(progress)}%${speed ? `, ${formatBytes(speed)}/s` : ''}`}
        />
        <span className="w-20 text-right text-amber-400">
          {speed ? `${formatBytes(speed)}/s` : `${Math.round(progress)}%`}
        </span>
      </div>
    </div>
  )
}
```

The status text comes from the hook below: `` `${info.status}${info.file ? `: ${info.file}` : ''} (${percent}%)` ``. `info.status` is `progress` while downloading, so it reads `progress: zh_CN-huayan-medium.onnx (63%)`. Before the first progress event show `loading`; when finished show `ready` / `done`. Track `elapsedMs` with `performance.now()` from the start of `selectVoice()` and stop it when the load resolves (keep the final value visible, like the `4.46 s` in the demo).

### Progress + speed hook (`src/hooks/useModelProgress.ts`)

Port of the logic in runonweb's `ui.ts`:

- Throttle UI updates to ~25 Hz (`now - last < 40` ms, except when complete).
- **Speed** = smoothed bytes/sec: `speed = speed === 0 ? instant : speed * 0.65 + instant * 0.35`, computed over windows of at least 250 ms, ignoring non-positive deltas.
- Reset (`progress = null`, `speed = null`) when loading finishes or a new load starts.

```ts
import { useRef, useState } from 'react'
import type { ProgressInfo } from 'runonweb/core'

export function useModelProgress() {
  const [progress, setProgress] = useState<number | null>(null)
  const [speed, setSpeed] = useState<number | null>(null)
  const [status, setStatus] = useState('')
  const s = useRef({ lastBytes: 0, lastTime: 0, speed: 0, lastUi: 0 })

  const reset = () => {
    s.current = { lastBytes: 0, lastTime: 0, speed: 0, lastUi: 0 }
    setProgress(null)
    setSpeed(null)
  }

  const onProgress = (info: ProgressInfo) => {
    const now = performance.now()
    const st = s.current
    if (typeof info.loaded === 'number') {
      if (st.lastTime === 0) {
        st.lastTime = now
        st.lastBytes = info.loaded
      } else if (now - st.lastTime >= 250) {
        const delta = info.loaded - st.lastBytes
        if (delta > 0) {
          const instant = delta / ((now - st.lastTime) / 1000)
          st.speed = st.speed === 0 ? instant : st.speed * 0.65 + instant * 0.35
        }
        st.lastBytes = info.loaded
        st.lastTime = now
      }
    }
    if (typeof info.progress === 'number') {
      const done = info.progress >= 100 || info.status === 'ready' || info.status === 'done'
      if (!done && now - st.lastUi < 40) return
      st.lastUi = now
      setProgress(info.progress)
      setSpeed(st.speed || null)
      setStatus(`${info.status}${info.file ? `: ${info.file}` : ''} (${Math.round(info.progress)}%)`)
    }
  }

  return { progress, speed, status, onProgress, reset }
}
```

### Wiring

```ts
const { progress, speed, status, onProgress, reset } = useModelProgress()

async function selectVoice(voice: string) {
  setLoading(true)
  try {
    await piper.load(voice, onProgress)
  } finally {
    reset()
    setLoading(false)
  }
}
```

Pass `status` and `elapsedMs` (measured around `piper.load`) to the component. Place `<ModelLoadingBar />` in the setup screen under the voice picker and disable "Start" while `loading` is true. A cached voice finishes instantly and never shows the bar.

Errors (offline on first download, blocked storage): show the message in the UI and keep the previous voice selected.

## 5. Settings menu: cached models and delete

`runonweb/core` already does all the Cache Storage work. The Piper bucket (`runonweb-piper-tts`) is included by `listCachedModels()`/`clearAllModelCache()`. Files are grouped by their Hugging Face repo, so the 4 voices appear together as one entry, **`rhasspy/piper-voices`** (files = `.onnx` and `.onnx.json` per downloaded voice).

### API used

| Function | Purpose |
| --- | --- |
| `listCachedModels(): Promise<CachedModel[]>` | `{ id, files: [{ url, path, bytes }], bytes }` per model, largest first |
| `clearModelCache(id)` | delete the files of one entry |
| `clearAllModelCache()` | delete everything cached by the SDK for this origin |
| `storageEstimate()` | `{ usage, quota }` for "Origin uses X of Y" |
| `formatBytes(n)` | `63 MB` style text |

Because all voices share one repo id, `clearModelCache('rhasspy/piper-voices')` removes every voice. For **per-voice deletion** (recommended here, since there are 4), group by `file.path` instead and delete the cache entries directly:

```ts
import { PIPER_CACHE_NAME } from 'runonweb/core'

// voice id -> files, from the path `zh/zh_CN/<name>/<quality>/<id>.onnx[.json]`
export function groupByVoice(models: CachedModel[]) {
  const voices = new Map<string, { bytes: number; urls: string[] }>()
  for (const model of models) {
    if (model.id !== 'rhasspy/piper-voices') continue
    for (const f of model.files) {
      const id = f.path.split('/').pop()!.replace(/\.onnx(\.json)?$/, '')
      const v = voices.get(id) ?? { bytes: 0, urls: [] }
      v.bytes += f.bytes
      v.urls.push(f.url)
      voices.set(id, v)
    }
  }
  return voices
}

export async function deleteVoice(urls: string[]) {
  const cache = await caches.open(PIPER_CACHE_NAME)
  await Promise.all(urls.map((u) => cache.delete(u)))
}
```

(If `PIPER_CACHE_NAME` is not exported from your `runonweb/core` version, hardcode `'runonweb-piper-tts'`.)

### Component (`src/components/StorageMenu.tsx`)

Behavior copied from the runonweb popover (see the second screenshot):

- A gear button (`Settings` icon from lucide, already used in `Header.tsx`) toggles a popover. Show a small accent dot on the gear when something is cached (check once on idle with `hasCachedModels()`).
- On open, call `refresh()`:
  - `const [models, est] = await Promise.all([listCachedModels(), storageEstimate()])`
  - Header stats: **Cached voices** (count) and **On disk** (`formatBytes(sum)`).
  - One row per voice: name, `N files · size`, **Delete** button (disabled and relabeled "Deleting…" while running, then `refresh()`).
  - Empty state: "No voices cached yet".
  - Footer note: `Origin uses {usage} of {quota}.` and a **Delete all data** button.
- **Delete all data** uses a two-step confirm without a blocking dialog: first click changes the label to "Confirm delete" for 4 seconds; a second click within that window calls `clearAllModelCache()`; otherwise it disarms.
- Close on outside click and `Escape`. Add `aria-label="Storage and settings"` on the gear button.

Skeleton:

```tsx
export function StorageMenu({ onCleared }: { onCleared: () => void }) {
  const [open, setOpen] = useState(false)
  const [voices, setVoices] = useState<[string, { bytes: number; urls: string[] }][]>([])
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null)
  const [armed, setArmed] = useState(false)

  const refresh = async () => {
    const [models, est] = await Promise.all([listCachedModels(), storageEstimate()])
    setVoices([...groupByVoice(models)])
    setUsage(est)
  }

  useEffect(() => { if (open) void refresh() }, [open])
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])

  const total = voices.reduce((n, [, v]) => n + v.bytes, 0)
  // render: gear button + popover with stats, voice rows, and the footer described above
}
```

### Deleting the active voice

After deleting a voice that is currently selected, or after "Delete all data", the in-memory engine still holds the weights. Call `onCleared()` so the app drops its loaded state; the next `selectVoice()` / "Start" then re-downloads and shows the loading bar again. Simplest: `piper.dispose()` and recreate `PiperService`.

## 6. Replacing the pre-cached audio

The game already builds questions as token sequences (`classicMode.ts`, `phoneMode.ts`, ...) played with custom gaps (`audioPlayer.ts`). With Piper there are two options; choose one:

1. **Whole phrase (simplest):** synthesize the full Chinese reading of the question (for example `五百二十三`) with one `speak()` call. Prosody is natural, but the per-token gap settings (`tokenGapMs`, `wordGapMs`, ...) no longer apply. Hide those controls for Chinese.
2. **Per-token with cache (keeps the timing controls):** synthesize each distinct token once (`一`..`九`, `十`, `百`, `千`, `万`, `亿`, `月`, `号`, ...), keep the `AudioBuffer`s in a `Map<voice, Map<token, AudioBuffer>>`, and reuse the existing scheduling. Trim leading/trailing silence from each buffer (threshold about 0.01 amplitude) to get the tight spacing the current WAVs have. Token audio is tiny, so warm the cache right after the voice loads (show "Preparing voice…" while doing it).

Use `speed` (`0.9`, `1.0`, `1.2` for easy/medium/hard) via the `speed` option instead of playback-rate changes. Piper's `speed` maps to `length_scale = 1 / speed`.

Ordering: the loading bar covers the **download**; token warm-up is a separate short step after it.

## 7. Implementation checklist

- [ ] `npm install runonweb`; confirm Vite handles the worker (`vite.config.ts` needs nothing special). The ONNX/WASM assets are fetched at runtime.
- [ ] Update `src/languages/zh/index.ts` with the four voice ids; keep `ja` unchanged.
- [ ] Add `piper.worker.ts` and `PiperService`.
- [ ] Add `useModelProgress` and `ModelLoadingBar`; show it in `SetupScreen`.
- [ ] Add `StorageMenu` to `Header.tsx`; wire `onCleared`.
- [ ] Rework `audioPlayer` (zh only) to play Piper output; remove `public/audio/zh/**` when done (large files).
- [ ] Tests (vitest): `groupByVoice`, speed smoothing, delete-all two-step confirm with mocked `caches`.
- [ ] Manual checks: first load shows bar and MB/s; second load is instant (cached); Delete one voice, then the next use re-downloads; Delete all data; offline with a cached voice still works; incognito (cache may fail, which must not block playback).

## 8. Notes and caveats

- Downloads come from `huggingface.co/rhasspy/piper-voices`; the browser needs network access on first use of each voice. After that everything runs offline.
- The browser may evict cached data under storage pressure; handle a cache miss by simply downloading again.
- `Delete all data` also clears any other runonweb models cached by this origin, which in this app is only Piper.
- Quality guide: `medium` (22.05 kHz) sounds best; `x_low` (16 kHz) is smaller and faster, with audibly lower fidelity.
- Chinese text is converted to pinyin inside the SDK (`pinyin-pro`, dictionary based), so contextual readings such as `一` (yī/yāo) or `两` can differ from what the current hand-made WAVs say. Listen to every number mode and, if a reading is wrong, change the text you send (for example write digits out as `幺` for phone numbers).

## 9. Reference files

Copies of the source files this guide is based on are in [`reference/`](./reference/README.md).
