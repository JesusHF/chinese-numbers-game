import { clearModelCache, listCachedModels, type CachedModel } from 'runonweb/core';

export const PIPER_REPO_ID = 'rhasspy/piper-voices';
export const PIPER_CACHE_NAME = 'runonweb-piper-tts';
/** Supertonic 3 (Transformers.js ONNX export of `Supertone/supertonic-3`) used by `runonweb/tts` `multi`. */
export const SUPERTONIC_REPO_ID = 'open-world-group/Supertonic-3-ONNX';
export const SUPERTONIC_STORAGE_ID = 'supertonic-3';

export interface CachedVoice {
  bytes: number;
  urls: string[];
  /** Set for models whose files span several caches; deleted as a whole via `clearModelCache`. */
  modelId?: string;
}

/**
 * Groups cached TTS files into deletable entries: one per Piper voice (`.../<id>.onnx[.json]`)
 * and one for the shared Supertonic model (weights plus voice styles).
 */
export function groupByVoice(models: CachedModel[]): Map<string, CachedVoice> {
  const voices = new Map<string, CachedVoice>();
  const add = (id: string, bytes: number, url: string, modelId?: string) => {
    const v = voices.get(id) ?? { bytes: 0, urls: [], ...(modelId ? { modelId } : {}) };
    v.bytes += bytes;
    v.urls.push(url);
    voices.set(id, v);
  };
  for (const model of models) {
    if (model.id === PIPER_REPO_ID) {
      for (const f of model.files) add(f.path.split('/').pop()!.replace(/\.onnx(\.json)?$/, ''), f.bytes, f.url);
    } else if (model.id === SUPERTONIC_REPO_ID) {
      for (const f of model.files) add(SUPERTONIC_STORAGE_ID, f.bytes, f.url, SUPERTONIC_REPO_ID);
    }
  }
  return voices;
}

export async function listCachedVoices(): Promise<Map<string, CachedVoice>> {
  return groupByVoice(await listCachedModels());
}

export async function deleteVoice(voice: CachedVoice): Promise<void> {
  if (voice.modelId) {
    await clearModelCache(voice.modelId);
    return;
  }
  const cache = await caches.open(PIPER_CACHE_NAME);
  await Promise.all(voice.urls.map((u) => cache.delete(u)));
}
