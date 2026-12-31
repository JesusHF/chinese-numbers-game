import type { ProgressInfo } from './runonweb-core';

export type SpeakChunk = { audio: Float32Array; samplingRate: number };

export class TextToSpeech {
  constructor(options?: {
    size?: string;
    voice?: string;
    speed?: number;
    onProgress?: (info: ProgressInfo) => void;
  });
  load(): Promise<void>;
  speakStream(text: string, options?: { voice?: string; speed?: number }): AsyncGenerator<SpeakChunk>;
  dispose(): void;
}
