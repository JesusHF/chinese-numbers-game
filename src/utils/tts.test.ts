import { describe, it, expect } from 'bun:test';
import { concatFloat32, trimSilence } from './tts';

describe('trimSilence', () => {
  it('removes leading/trailing silence keeping padding', () => {
    const sr = 1000;
    const samples = new Float32Array(100);
    samples[40] = 0.5;
    samples[60] = -0.5;
    expect(trimSilence(samples, sr, 0.01, 5).length).toBe(21 + 10);
  });

  it('returns empty for pure silence', () => {
    expect(trimSilence(new Float32Array(50), 1000).length).toBe(0);
  });
});

describe('concatFloat32', () => {
  it('joins chunks in order', () => {
    expect([...concatFloat32([new Float32Array([1, 2]), new Float32Array([3])])]).toEqual([1, 2, 3]);
  });
});

import { tokensToText } from './audioPlayer';

describe('tokensToText', () => {
  it('maps tokens to Chinese and turns pauses into commas', () => {
    expect(tokensToText(['5', '100', '2', '10', '3'])).toBe('五百二十三');
    expect(tokensToText(['yao', '3', { pause: 180 }, '8', { pause: 180 }])).toBe('幺三，八');
  });

  it('maps tokens to Japanese kana and turns pauses into commas', () => {
    expect(tokensToText(['5', '100', '2', '10', '3'], 'ja')).toBe('ごひゃくにじゅうさん');
    expect(tokensToText(['7_shichi', 'gatsu', { pause: 180 }, '3', 'nichi', { pause: 180 }], 'ja')).toBe('しちがつ、さんにち');
  });
});
