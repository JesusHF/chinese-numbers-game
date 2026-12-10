import { LanguageId } from '../types/language';

export const DEFAULT_TOKEN_GAP_MS = 0;
export const MIN_TOKEN_GAP_MS = 0;
export const MAX_TOKEN_GAP_MS = 250;
export const TOKEN_GAP_STORAGE_KEY = 'cng_token_gap_ms';

/** Clamps a token gap duration (in ms) to the supported [0, 250] range. */
export function clampTokenGapMs(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TOKEN_GAP_MS;
  return Math.min(MAX_TOKEN_GAP_MS, Math.max(MIN_TOKEN_GAP_MS, Math.round(value)));
}

function loadStoredTokenGapMs(): number {
  if (typeof window === 'undefined') return DEFAULT_TOKEN_GAP_MS;
  try {
    const raw = window.localStorage.getItem(TOKEN_GAP_STORAGE_KEY);
    if (raw === null) return DEFAULT_TOKEN_GAP_MS;
    return clampTokenGapMs(Number(raw));
  } catch {
    return DEFAULT_TOKEN_GAP_MS;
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
  private tokenGapMs: number = loadStoredTokenGapMs();

  public getTokenGapMs(): number {
    return this.tokenGapMs;
  }

  public setTokenGapMs(ms: number): number {
    const clamped = clampTokenGapMs(ms);
    this.tokenGapMs = clamped;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(TOKEN_GAP_STORAGE_KEY, String(clamped));
      } catch {
        // Ignore storage errors (e.g. private browsing / quota)
      }
    }
    return clamped;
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
    voiceId: string = 'xiaoxiao',
    onEnded?: () => void,
    tokenGapMs?: number
  ): Promise<void> {
    const cacheKey = `${languageId}/${voiceId}`;
    await this.preloadVoice(languageId, voiceId);
    this.stop();

    if (!this.ctx) return;

    const cache = this.voiceCaches.get(cacheKey);
    if (!cache) return;

    this.isPlaying = true;
    let currentTime = this.ctx.currentTime + 0.05;
    const gapMs = clampTokenGapMs(tokenGapMs ?? this.tokenGapMs);
    const standardGapSec = (gapMs / 1000.0) / speed;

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

      // Only add inter-token gap between consecutive audio tokens without an explicit { pause }
      const nextItem = tokens[i + 1];
      if (typeof nextItem === 'string') {
        currentTime += standardGapSec;
      }
    }

    const totalDurationMs = Math.max(0, (currentTime - this.ctx.currentTime) * 1000);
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
