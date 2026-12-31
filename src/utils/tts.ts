import type { ProgressInfo } from 'runonweb/core';
import type { TTSEngine } from '../types/language';
import type { TTSWorkerIn, TTSWorkerOut } from '../workers/tts.worker';

export interface TTSAudio {
  samples: Float32Array;
  samplingRate: number;
}

export function concatFloat32(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/** Removes leading/trailing near-silence, keeping `padMs` on each side. */
export function trimSilence(
  samples: Float32Array,
  samplingRate: number,
  threshold = 0.01,
  padMs = 5
): Float32Array {
  let start = 0;
  let end = samples.length - 1;
  while (start <= end && Math.abs(samples[start]) < threshold) start++;
  if (start > end) return samples.slice(0, 0);
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  const pad = Math.round((padMs / 1000) * samplingRate);
  return samples.slice(Math.max(0, start - pad), Math.min(samples.length, end + 1 + pad));
}

type Pending = { resolve: (r: TTSAudio) => void; reject: (e: Error) => void };

/** Main-thread wrapper around the TTS worker (Piper / Supertonic). The worker is created lazily and can be disposed. */
export class TTSService {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private onProgress?: (info: ProgressInfo) => void;
  private ready?: { resolve: () => void; reject: (e: Error) => void };
  private loadQueue: Promise<unknown> = Promise.resolve();

  private getWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('../workers/tts.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<TTSWorkerOut>) => {
      if (data.type === 'progress') {
        this.onProgress?.(data.info);
      } else if (data.type === 'ready') {
        this.ready?.resolve();
      } else if (data.type === 'audio') {
        this.pending.get(data.id)?.resolve({
          samples: concatFloat32(data.chunks),
          samplingRate: data.samplingRate,
        });
        this.pending.delete(data.id);
      } else if (data.type === 'error') {
        const err = new Error(data.message);
        if (data.id != null) {
          this.pending.get(data.id)?.reject(err);
          this.pending.delete(data.id);
        } else {
          this.ready?.reject(err);
        }
      }
    };
    worker.onerror = (e) => this.failAll(new Error(e.message || 'TTS worker crashed'));
    this.worker = worker;
    return worker;
  }

  private failAll(err: Error) {
    this.ready?.reject(err);
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
    this.worker?.terminate();
    this.worker = null;
  }

  /** Downloads (or reads from cache) the voice and initialises it. Loads are serialised. */
  load(engine: TTSEngine, voice: string, language: string, onProgress?: (info: ProgressInfo) => void): Promise<void> {
    const run = () =>
      new Promise<void>((resolve, reject) => {
        this.onProgress = onProgress;
        this.ready = { resolve, reject };
        this.getWorker().postMessage({ type: 'load', engine, voice, language } satisfies TTSWorkerIn);
      });
    const result = this.loadQueue.then(run, run);
    this.loadQueue = result.catch(() => undefined);
    return result;
  }

  speak(engine: TTSEngine, text: string, voice: string, language: string, speed = 1): Promise<TTSAudio> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.getWorker().postMessage({ type: 'speak', id, engine, text, voice, language, speed } satisfies TTSWorkerIn);
    });
  }

  /** Drops the in-memory engine; the next load() recreates it. */
  dispose(): void {
    this.failAll(new Error('TTS engine was disposed'));
  }
}

export const tts = new TTSService();
