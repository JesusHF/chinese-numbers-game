import { LanguageId } from '../types/language';
import { NumberTypeId } from '../types/game';

export const DEFAULT_TOKEN_GAP_MS = 5;
export const DEFAULT_TOKEN_GAP_MS_BY_LANGUAGE: Record<LanguageId, number> = {
  zh: 5,
  ja: 0,
};
export const MIN_TOKEN_GAP_MS = 0;
export const MAX_TOKEN_GAP_MS = 250;
export const TOKEN_GAP_STORAGE_KEY = 'cng_token_gap_ms';

export const TOKEN_GAP_STEPS: readonly number[] = [
  0, 1, 2, 3, 4, 5,
  ...Array.from({ length: (MAX_TOKEN_GAP_MS - 5) / 5 }, (_, i) => (i + 2) * 5),
];

export function getDefaultTokenGapMs(languageId: LanguageId = 'zh'): number {
  return DEFAULT_TOKEN_GAP_MS_BY_LANGUAGE[languageId] ?? DEFAULT_TOKEN_GAP_MS;
}

export function getTokenGapStepIndex(gapMs: number): number {
  const exactIndex = TOKEN_GAP_STEPS.indexOf(gapMs);
  if (exactIndex !== -1) return exactIndex;

  let closestIndex = 0;
  let closestDiff = Math.abs(TOKEN_GAP_STEPS[0] - gapMs);
  for (let i = 1; i < TOKEN_GAP_STEPS.length; i++) {
    const diff = Math.abs(TOKEN_GAP_STEPS[i] - gapMs);
    if (diff < closestDiff) {
      closestDiff = diff;
      closestIndex = i;
    }
  }
  return closestIndex;
}

export const DEFAULT_WORD_GAP_MS = 50;
export const DEFAULT_PHONE_WORD_GAP_MS = 150;
export const DEFAULT_DATE_WORD_GAP_MS = 150;
export const DEFAULT_TIME_WORD_GAP_MS = 150;
export const MIN_WORD_GAP_MS = 0;
export const MAX_WORD_GAP_MS = 500;
export const WORD_GAP_STORAGE_KEY = 'cng_word_gap_ms';
export const PHONE_WORD_GAP_STORAGE_KEY = 'cng_phone_word_gap_ms';
export const DATE_WORD_GAP_STORAGE_KEY = 'cng_date_word_gap_ms';
export const TIME_WORD_GAP_STORAGE_KEY = 'cng_time_word_gap_ms';

const UNIT_TOKENS = new Set([
  'nen', 'gatsu', 'nichi',
  'nian', 'yue', 'hao', 'ri',
  'dian', 'fen', 'ban', 'yike', 'sanke',
  'ji', 'yoji', 'shichiji', 'kuji', 'han',
  'ippun', 'nifun', 'sanpun', 'yonpun', 'gofun',
  'roppun', 'nanafun', 'happun', 'kyuufun', 'juppun',
]);

const COUNTER_TOKENS = new Set([
  '10', '100', '1000', '10000', '100000000',
  ...UNIT_TOKENS,
]);

/** Returns true when `token` is a counter/unit that attaches to the preceding token. */
export function isCounterToken(token: string): boolean {
  return COUNTER_TOKENS.has(token);
}

function clampMs(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Clamps a token gap duration (in ms) to the supported [0, 250] range. */
export function clampTokenGapMs(value: number, fallback: number = DEFAULT_TOKEN_GAP_MS): number {
  return clampMs(value, MIN_TOKEN_GAP_MS, MAX_TOKEN_GAP_MS, fallback);
}

/** Clamps a word gap duration (in ms) to the supported [0, 500] range. */
export function clampWordGapMs(value: number, fallback: number = DEFAULT_WORD_GAP_MS): number {
  return clampMs(value, MIN_WORD_GAP_MS, MAX_WORD_GAP_MS, fallback);
}

function loadStoredMs(key: string, clamp: (v: number) => number, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return clamp(Number(raw));
  } catch {
    return fallback;
  }
}

export class AudioPlayer {
  private ctx: AudioContext | null = null;
  // Caches: `${languageId}/${voiceId}` -> (tokenKey -> AudioBuffer)
  private voiceCaches: Map<string, Map<string, AudioBuffer>> = new Map();
  private preloadedVoices: Set<string> = new Set();
  private activeSources: AudioBufferSourceNode[] = [];
  private isPlaying: boolean = false;
  private playTimeoutId: number | null = null;
  private tokenGapMsByLanguage: Record<LanguageId, number> = {
    zh: loadStoredMs(
      `${TOKEN_GAP_STORAGE_KEY}_zh`,
      (v) => clampTokenGapMs(v, getDefaultTokenGapMs('zh')),
      loadStoredMs(TOKEN_GAP_STORAGE_KEY, (v) => clampTokenGapMs(v, getDefaultTokenGapMs('zh')), getDefaultTokenGapMs('zh'))
    ),
    ja: loadStoredMs(
      `${TOKEN_GAP_STORAGE_KEY}_ja`,
      (v) => clampTokenGapMs(v, getDefaultTokenGapMs('ja')),
      getDefaultTokenGapMs('ja')
    ),
  };
  private wordGapMs: number = loadStoredMs(WORD_GAP_STORAGE_KEY, clampWordGapMs, DEFAULT_WORD_GAP_MS);
  private phoneWordGapMs: number = loadStoredMs(
    PHONE_WORD_GAP_STORAGE_KEY,
    (v) => clampWordGapMs(v, DEFAULT_PHONE_WORD_GAP_MS),
    DEFAULT_PHONE_WORD_GAP_MS
  );
  private dateWordGapMs: number = loadStoredMs(
    DATE_WORD_GAP_STORAGE_KEY,
    (v) => clampWordGapMs(v, DEFAULT_DATE_WORD_GAP_MS),
    DEFAULT_DATE_WORD_GAP_MS
  );
  private timeWordGapMs: number = loadStoredMs(
    TIME_WORD_GAP_STORAGE_KEY,
    (v) => clampWordGapMs(v, DEFAULT_TIME_WORD_GAP_MS),
    DEFAULT_TIME_WORD_GAP_MS
  );

  public getTokenGapMs(languageId: LanguageId = 'zh'): number {
    return this.tokenGapMsByLanguage[languageId] ?? getDefaultTokenGapMs(languageId);
  }

  public setTokenGapMs(ms: number, languageId: LanguageId = 'zh'): number {
    const clamped = clampTokenGapMs(ms, getDefaultTokenGapMs(languageId));
    this.tokenGapMsByLanguage[languageId] = clamped;
    this.persistMs(`${TOKEN_GAP_STORAGE_KEY}_${languageId}`, clamped);
    return clamped;
  }

  public getWordGapMs(): number {
    return this.wordGapMs;
  }

  public setWordGapMs(ms: number): number {
    const clamped = clampWordGapMs(ms);
    this.wordGapMs = clamped;
    this.persistMs(WORD_GAP_STORAGE_KEY, clamped);
    return clamped;
  }

  public getPhoneWordGapMs(): number {
    return this.phoneWordGapMs;
  }

  public setPhoneWordGapMs(ms: number): number {
    const clamped = clampWordGapMs(ms, DEFAULT_PHONE_WORD_GAP_MS);
    this.phoneWordGapMs = clamped;
    this.persistMs(PHONE_WORD_GAP_STORAGE_KEY, clamped);
    return clamped;
  }

  public getDateWordGapMs(): number {
    return this.dateWordGapMs;
  }

  public setDateWordGapMs(ms: number): number {
    const clamped = clampWordGapMs(ms, DEFAULT_DATE_WORD_GAP_MS);
    this.dateWordGapMs = clamped;
    this.persistMs(DATE_WORD_GAP_STORAGE_KEY, clamped);
    return clamped;
  }

  public getTimeWordGapMs(): number {
    return this.timeWordGapMs;
  }

  public setTimeWordGapMs(ms: number): number {
    const clamped = clampWordGapMs(ms, DEFAULT_TIME_WORD_GAP_MS);
    this.timeWordGapMs = clamped;
    this.persistMs(TIME_WORD_GAP_STORAGE_KEY, clamped);
    return clamped;
  }

  public getWordGapForNumberType(numberType: NumberTypeId): number {
    if (numberType === 'phone') return this.phoneWordGapMs;
    if (numberType === 'date') return this.dateWordGapMs;
    if (numberType === 'time') return this.timeWordGapMs;
    return this.wordGapMs;
  }

  private persistMs(key: string, value: number): void {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(key, String(value));
      } catch {
        // Ignore storage errors (e.g. private browsing / quota)
      }
    }
  }

  public async init(): Promise<void> {
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioContextClass();
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  public async preloadVoice(languageId: LanguageId, voiceId: string): Promise<void> {
    const cacheKey = `${languageId}/${voiceId}`;
    if (this.preloadedVoices.has(cacheKey)) return;
    await this.init();

    try {
      const response = await fetch(`/audio/${languageId}/${voiceId}/manifest.json`);
      if (!response.ok) {
        console.warn(`Manifest not found for ${cacheKey}`);
        return;
      }
      const manifest: Array<{ key: string; file: string }> = await response.json();

      let cache = this.voiceCaches.get(cacheKey);
      if (!cache) {
        cache = new Map();
        this.voiceCaches.set(cacheKey, cache);
      }

      await Promise.all(
        manifest.map(async (item) => {
          try {
            const audioRes = await fetch(`/audio/${languageId}/${voiceId}/${item.file}`);
            const arrayBuffer = await audioRes.arrayBuffer();
            if (this.ctx) {
              const audioBuffer = await this.ctx.decodeAudioData(arrayBuffer);
              cache!.set(item.key, audioBuffer);
            }
          } catch (err) {
            console.warn(`Failed to preload ${cacheKey}/${item.key}:`, err);
          }
        })
      );
      this.preloadedVoices.add(cacheKey);
    } catch (err) {
      console.warn(`Failed to load manifest for voice ${cacheKey}:`, err);
    }
  }

  public stop(): void {
    if (this.playTimeoutId !== null) {
      globalThis.clearTimeout(this.playTimeoutId);
      this.playTimeoutId = null;
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources = [];
    this.isPlaying = false;
  }

  public async playTokens(
    tokens: (string | { pause: number })[],
    speed: number = 1.0,
    languageId: LanguageId = 'zh',
    voiceId: string = 'serena',
    onEnded?: () => void,
    tokenGapMs?: number,
    wordGapMs?: number
  ): Promise<void> {
    const cacheKey = `${languageId}/${voiceId}`;
    await this.preloadVoice(languageId, voiceId);
    this.stop();

    if (!this.ctx) return;

    const cache = this.voiceCaches.get(cacheKey);
    if (!cache) return;

    this.isPlaying = true;
    let currentTime = this.ctx.currentTime + 0.05;
    const resolvedTokenGapMs = clampTokenGapMs(
      tokenGapMs ?? this.getTokenGapMs(languageId),
      getDefaultTokenGapMs(languageId)
    );
    const resolvedWordGapMs = clampWordGapMs(wordGapMs ?? this.wordGapMs);
    const tokenGapSec = (resolvedTokenGapMs / 1000.0) / speed;
    const wordGapSec = (resolvedWordGapMs / 1000.0) / speed;

    for (let i = 0; i < tokens.length; i++) {
      const item = tokens[i];
      if (typeof item === 'object' && 'pause' in item) {
        currentTime += (item.pause / 1000.0) / speed;
        continue;
      }

      const buffer = cache.get(item);
      if (!buffer) {
        console.warn(`Audio buffer missing for ${cacheKey}/${item}`);
        continue;
      }

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = speed;
      source.connect(this.ctx.destination);

      source.start(currentTime);
      this.activeSources.push(source);

      const duration = buffer.duration / speed;
      currentTime += duration;

      // Apply tokenGapSec before counters/units (within a word), and wordGapSec between separate words (including after unit tokens)
      const nextItem = tokens[i + 1];
      if (typeof nextItem === 'string') {
        const isWordBoundary = UNIT_TOKENS.has(item) || !isCounterToken(nextItem);
        currentTime += isWordBoundary ? wordGapSec : tokenGapSec;
      }
    }

    const totalDurationMs = Math.max(0, (currentTime - this.ctx.currentTime) * 1000);
    this.playTimeoutId = globalThis.setTimeout(() => {
      this.isPlaying = false;
      if (onEnded) onEnded();
    }, totalDurationMs) as unknown as number;
  }

  public async decodeBuffer(arrayBuffer: ArrayBuffer): Promise<AudioBuffer> {
    await this.init();
    if (!this.ctx) {
      throw new Error('AudioContext is not available');
    }
    // Slice defensively because decodeAudioData detaches the passed ArrayBuffer.
    return this.ctx.decodeAudioData(arrayBuffer.slice(0));
  }

  public async playBuffer(
    buffer: AudioBuffer,
    speed: number = 1.0,
    onEnded?: () => void
  ): Promise<void> {
    await this.init();
    this.stop();

    if (!this.ctx) return;

    this.isPlaying = true;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    source.connect(this.ctx.destination);

    const startTime = this.ctx.currentTime + 0.02;
    source.start(startTime);
    this.activeSources.push(source);

    const totalDurationMs = Math.max(0, (buffer.duration / speed) * 1000 + 25);
    this.playTimeoutId = globalThis.setTimeout(() => {
      this.isPlaying = false;
      if (onEnded) onEnded();
    }, totalDurationMs) as unknown as number;
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }
}

export const audioPlayer = new AudioPlayer();
