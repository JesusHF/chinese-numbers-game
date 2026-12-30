import { NumberTypeId, Question, TtsMode } from '../types/game';
import { LanguageId } from '../types/language';
import { audioPlayer } from './audioPlayer';

export const TTS_MODE_STORAGE_KEY = 'cng_tts_mode';
export const DEFAULT_TTS_MODE: TtsMode = 'edge-tts';

export const TTS_MODE_META: Record<
  TtsMode,
  { label: string; shortLabel: string; hint: string }
> = {
  precompiled: {
    label: 'Precompiled WAV',
    shortLabel: 'Precompiled',
    hint: 'Instant local token clips (baseline)',
  },
  'edge-tts': {
    label: 'Edge-TTS (Real-time)',
    shortLabel: 'Edge-TTS',
    hint: 'Best for low-power computers (cloud neural voice)',
  },
  chatterbox: {
    label: 'Chatterbox (Real-time)',
    shortLabel: 'Chatterbox',
    hint: 'Best for high-power computers (local GPU / MPS)',
  },
};

export interface RealtimeTtsHealth {
  status: 'ok' | 'offline';
  edgeTtsAvailable: boolean;
  chatterboxAvailable: boolean;
  chatterboxLoaded: boolean;
  device?: string;
  t3Model?: string;
  error?: string;
}

export interface RealtimeTtsTiming {
  engine: TtsMode;
  genMs: number;
  totalMs: number;
  waitMs: number;
  modelLoadMs?: number;
  device?: string;
  voice?: string;
  cached: boolean;
  status: 'loading' | 'ready' | 'error';
  text: string;
  error?: string;
}

interface CacheEntry {
  buffer: AudioBuffer;
  genMs: number;
  totalMs: number;
  modelLoadMs?: number;
  device?: string;
  voice?: string;
  rateApplied?: boolean;
}

export function loadStoredTtsMode(): TtsMode {
  if (typeof window === 'undefined') return DEFAULT_TTS_MODE;
  try {
    const raw = window.localStorage.getItem(TTS_MODE_STORAGE_KEY);
    if (raw === 'precompiled' || raw === 'edge-tts' || raw === 'chatterbox') {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_TTS_MODE;
}

export function persistTtsMode(mode: TtsMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TTS_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Formats a question's native text so whole-phrase TTS engines pause naturally
 * on phone digit groups and flow smoothly on dates/numbers.
 */
export function normalizeTextForTts(
  text: string,
  language: LanguageId,
  numberType: NumberTypeId
): string {
  const trimmed = text.trim();
  if (numberType === 'phone') {
    return trimmed.replace(/\s+/g, language === 'zh' ? '，' : '、');
  }
  if (numberType === 'date' || numberType === 'time') {
    return trimmed.replace(/\s+/g, '');
  }
  return trimmed;
}

function buildCacheKey(
  engine: Exclude<TtsMode, 'precompiled'>,
  language: LanguageId,
  voiceId: string,
  text: string,
  speed: number
): string {
  const effectiveVoice = engine === 'chatterbox' ? 'chatterbox' : voiceId;
  return `${engine}:${language}:${effectiveVoice}:${speed.toFixed(2)}:${text}`;
}

export class RealtimeTtsClient {
  private resolvedCache = new Map<string, CacheEntry>();
  private inflightCache = new Map<string, Promise<CacheEntry>>();
  private prefetchRunId = 0;

  public async checkHealth(): Promise<RealtimeTtsHealth> {
    try {
      const res = await fetch('/api/tts/health', { cache: 'no-store' });
      if (!res.ok) {
        return {
          status: 'offline',
          edgeTtsAvailable: false,
          chatterboxAvailable: false,
          chatterboxLoaded: false,
          error: `HTTP ${res.status}`,
        };
      }
      const data = await res.json();
      return {
        status: 'ok',
        edgeTtsAvailable: Boolean(data.edgeTtsAvailable),
        chatterboxAvailable: Boolean(data.chatterboxAvailable),
        chatterboxLoaded: Boolean(data.chatterboxLoaded),
        device: data.device,
        t3Model: data.t3Model,
      };
    } catch {
      return {
        status: 'offline',
        edgeTtsAvailable: false,
        chatterboxAvailable: false,
        chatterboxLoaded: false,
        error: 'Start server: python3 scripts/realtime_tts_server.py',
      };
    }
  }

  public async synthesize(
    text: string,
    engine: Exclude<TtsMode, 'precompiled'>,
    language: LanguageId,
    voiceId: string,
    speed: number = 1.0
  ): Promise<{ entry: CacheEntry; cached: boolean; waitMs: number }> {
    const key = buildCacheKey(engine, language, voiceId, text, speed);
    const waitStart = performance.now();

    const existing = this.resolvedCache.get(key);
    if (existing) {
      return {
        entry: existing,
        cached: true,
        waitMs: performance.now() - waitStart,
      };
    }

    let pending = this.inflightCache.get(key);
    if (!pending) {
      pending = (async (): Promise<CacheEntry> => {
        const reqStart = performance.now();
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            engine,
            language,
            voice: voiceId,
            speed,
          }),
        });

        if (!res.ok) {
          let message = `TTS server returned HTTP ${res.status}`;
          try {
            const payload = await res.json();
            if (payload?.error) message = String(payload.error);
          } catch {
            // Keep default HTTP error message
          }
          throw new Error(message);
        }

        const serverGenRaw = Number(res.headers.get('X-TTS-Gen-Ms'));
        const modelLoadRaw = res.headers.get('X-TTS-Model-Load-Ms');
        const device = res.headers.get('X-TTS-Device') || undefined;
        const voice = res.headers.get('X-TTS-Voice') || undefined;
        const rateApplied = res.headers.get('X-TTS-Rate-Applied') === 'true';

        const arrayBuffer = await res.arrayBuffer();
        const buffer = await audioPlayer.decodeBuffer(arrayBuffer);
        const totalMs = performance.now() - reqStart;

        const entry: CacheEntry = {
          buffer,
          genMs: Number.isFinite(serverGenRaw) && serverGenRaw >= 0 ? serverGenRaw : totalMs,
          totalMs,
          modelLoadMs:
            modelLoadRaw !== null && Number.isFinite(Number(modelLoadRaw))
              ? Number(modelLoadRaw)
              : undefined,
          device,
          voice,
          rateApplied,
        };
        this.resolvedCache.set(key, entry);
        return entry;
      })();

      this.inflightCache.set(key, pending);
      pending.finally(() => {
        if (this.inflightCache.get(key) === pending) {
          this.inflightCache.delete(key);
        }
      });
    }

    const entry = await pending;
    return {
      entry,
      cached: false,
      waitMs: performance.now() - waitStart,
    };
  }

  public cancelPrefetch(): void {
    this.prefetchRunId += 1;
  }

  /**
   * Sequentially warms the in-memory cache so question 1 runs immediately
   * without competing against later questions on local GPU/CPU.
   */
  public prefetchQuestions(
    questions: Question[],
    engine: TtsMode,
    language: LanguageId,
    voiceId: string,
    numberType: NumberTypeId,
    speed: number = 1.0
  ): void {
    const runId = ++this.prefetchRunId;
    if (engine === 'precompiled' || questions.length === 0) return;

    void (async () => {
      for (const question of questions) {
        if (this.prefetchRunId !== runId) return;
        const text = normalizeTextForTts(question.hanzi, language, numberType);
        try {
          await this.synthesize(text, engine, language, voiceId, speed);
        } catch {
          // Stop spamming the backend if the server is offline or missing deps
          return;
        }
      }
    })();
  }

  public clearCache(): void {
    this.cancelPrefetch();
    this.resolvedCache.clear();
  }
}

export const realtimeTts = new RealtimeTtsClient();

export function formatTtsTimingDebug(timing: RealtimeTtsTiming): string {
  if (timing.status === 'loading') {
    return `TTS: ${timing.engine} • generating "${timing.text}"...`;
  }
  if (timing.status === 'error') {
    return `TTS error (${timing.engine}): ${timing.error ?? 'Unknown error'}`;
  }
  if (timing.engine === 'precompiled') {
    return `TTS: precompiled WAV • gen: 0 ms • wait: ${Math.round(timing.waitMs)} ms`;
  }

  const deviceTag = timing.device ? ` (${timing.device})` : '';
  const loadTag =
    timing.modelLoadMs !== undefined
      ? ` • load: ${(timing.modelLoadMs / 1000).toFixed(2)}s`
      : '';
  const cacheTag = timing.cached ? ' • cached' : '';
  return `TTS: ${timing.engine}${deviceTag} • gen: ${Math.round(timing.genMs)} ms • total: ${Math.round(timing.totalMs)} ms • wait: ${Math.round(timing.waitMs)} ms${loadTag}${cacheTag}`;
}
