import { TextToSpeech } from 'runonweb/tts';
import type { ProgressInfo } from 'runonweb/core';

export type PiperWorkerIn =
  | { type: 'load'; voice: string }
  | { type: 'speak'; id: number; text: string; voice: string; speed?: number };

export type PiperWorkerOut =
  | { type: 'progress'; info: ProgressInfo }
  | { type: 'ready' }
  | { type: 'audio'; id: number; chunks: Float32Array[]; samplingRate: number }
  | { type: 'error'; id?: number; message: string };

let tts: TextToSpeech | null = null;

const post = (message: PiperWorkerOut, transfer?: Transferable[]) =>
  self.postMessage(message, transfer ? { transfer } : undefined);

async function synthesize(text: string, voice: string, speed?: number) {
  if (!tts) throw new Error('Piper is not loaded');
  const chunks: Float32Array[] = [];
  let samplingRate = 22050;
  // Passing another `voice` loads that model on demand (progress is reported too).
  for await (const c of tts.speakStream(text, { voice, speed })) {
    chunks.push(c.audio);
    samplingRate = c.samplingRate;
  }
  return { chunks, samplingRate };
}

self.onmessage = async ({ data }: MessageEvent<PiperWorkerIn>) => {
  try {
    if (data.type === 'load') {
      tts ??= new TextToSpeech({
        size: 'piper-voices',
        voice: data.voice,
        onProgress: (info) => post({ type: 'progress', info }),
      });
      await tts.load();
      // Short utterance makes sure this particular voice is downloaded/cached and initialised.
      await synthesize('八', data.voice);
      post({ type: 'ready' });
      return;
    }
    const { chunks, samplingRate } = await synthesize(data.text, data.voice, data.speed);
    post({ type: 'audio', id: data.id, chunks, samplingRate }, chunks.map((c) => c.buffer));
  } catch (e) {
    post({
      type: 'error',
      id: data.type === 'speak' ? data.id : undefined,
      message: e instanceof Error ? e.message : String(e),
    });
  }
};
