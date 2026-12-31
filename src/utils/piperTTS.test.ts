import { describe, it, expect } from 'vitest';
import { concatFloat32, trimSilence } from './piperTTS';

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
