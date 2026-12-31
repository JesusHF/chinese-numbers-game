import { listCachedModels, type CachedModel } from 'runonweb/core';

export const PIPER_REPO_ID = 'rhasspy/piper-voices';
export const PIPER_CACHE_NAME = 'runonweb-piper-tts';

export interface CachedVoice {
  bytes: number;
  urls: string[];
}

/** Groups the files of the Piper repo entry by voice id (`.../<id>.onnx[.json]`). */
export function groupByVoice(models: CachedModel[]): Map<string, CachedVoice> {
  const voices = new Map<string, CachedVoice>();
  for (const model of models) {
    if (model.id !== PIPER_REPO_ID) continue;
    for (const f of model.files) {
      const id = f.path.split('/').pop()!.replace(/\.onnx(\.json)?$/, '');
      const v = voices.get(id) ?? { bytes: 0, urls: [] };
      v.bytes += f.bytes;
      v.urls.push(f.url);
      voices.set(id, v);
    }
  }
  return voices;
}

export async function listCachedVoices(): Promise<Map<string, CachedVoice>> {
  return groupByVoice(await listCachedModels());
}

export async function deleteVoice(urls: string[]): Promise<void> {
  const cache = await caches.open(PIPER_CACHE_NAME);
  await Promise.all(urls.map((u) => cache.delete(u)));
}
