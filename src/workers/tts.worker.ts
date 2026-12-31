import { TextToSpeech } from 'runonweb/tts';
import type { ProgressInfo } from 'runonweb/core';
import type { TTSEngine } from '../types/language';

interface VoiceRequest {
  engine: TTSEngine;
  voice: string;
  language: string;
}

export type TTSWorkerIn =
  | ({ type: 'load' } & VoiceRequest)
  | ({ type: 'speak'; id: number; text: string; speed?: number } & VoiceRequest);

export type TTSWorkerOut =
  | { type: 'progress'; info: ProgressInfo }
  | { type: 'ready' }
  | { type: 'audio'; id: number; chunks: Float32Array[]; samplingRate: number }
  | { type: 'error'; id?: number; message: string };

const SIZE_BY_ENGINE: Record<TTSEngine, string> = {
  piper: 'piper-voices',
  supertonic: 'multi',
};

const WARMUP_TEXT: Record<string, string> = { zh: '八', ja: 'はち' };

const engines = new Map<TTSEngine, TextToSpeech>();

const post = (message: TTSWorkerOut, transfer?: Transferable[]) =>
  self.postMessage(message, transfer ? { transfer } : undefined);

function getEngine({ engine, voice, language }: VoiceRequest): TextToSpeech {
  let tts = engines.get(engine);
  if (!tts) {
    tts = new TextToSpeech({
      size: SIZE_BY_ENGINE[engine],
      voice,
      language,
      onProgress: (info) => post({ type: 'progress', info }),
    });
    engines.set(engine, tts);
  }
  return tts;
}

async function synthesize(req: VoiceRequest, text: string, speed?: number) {
  const tts = getEngine(req);
  const chunks: Float32Array[] = [];
  let samplingRate = 22050;
  // Piper loads another `voice` on demand; Supertonic only fetches its small style file.
  for await (const c of tts.speakStream(text, { voice: req.voice, language: req.language, speed })) {
    chunks.push(c.audio);
    samplingRate = c.samplingRate;
  }
  return { chunks, samplingRate };
}

self.onmessage = async ({ data }: MessageEvent<TTSWorkerIn>) => {
  try {
    if (data.type === 'load') {
      await getEngine(data).load();
      // Short utterance makes sure this particular voice is downloaded/cached and initialised.
      await synthesize(data, WARMUP_TEXT[data.language] ?? '8');
      post({ type: 'ready' });
      return;
    }
    const { chunks, samplingRate } = await synthesize(data, data.text, data.speed);
    post({ type: 'audio', id: data.id, chunks, samplingRate }, chunks.map((c) => c.buffer));
  } catch (e) {
    post({
      type: 'error',
      id: data.type === 'speak' ? data.id : undefined,
      message: e instanceof Error ? e.message : String(e),
    });
  }
};
