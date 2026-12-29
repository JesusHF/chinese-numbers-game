import { describe, expect, it } from 'vitest';
import { formatTtsTimingDebug, normalizeTextForTts } from './realtimeTts';

describe('realtimeTts helpers', () => {
  it('formats phone chunks with natural pauses and removes extra spaces in dates/times', () => {
    expect(normalizeTextForTts('幺三八 幺二三四 五六七八', 'zh', 'phone')).toBe(
      '幺三八，幺二三四，五六七八'
    );
    expect(normalizeTextForTts('1995年 3月 12号', 'zh', 'date')).toBe('1995年3月12号');
    expect(normalizeTextForTts('090 1234 5678', 'ja', 'phone')).toBe('090、1234、5678');
    expect(normalizeTextForTts('四千三百二十一', 'zh', 'classic')).toBe('四千三百二十一');
  });

  it('formats debug timing strings clearly', () => {
    expect(
      formatTtsTimingDebug({
        engine: 'edge-tts',
        genMs: 312.4,
        totalMs: 345.2,
        waitMs: 1.2,
        device: 'cloud',
        cached: true,
        status: 'ready',
        text: '四千三百二十一',
      })
    ).toBe('TTS: edge-tts (cloud) • gen: 312 ms • total: 345 ms • wait: 1 ms • cached');

    expect(
      formatTtsTimingDebug({
        engine: 'chatterbox',
        genMs: 1840,
        totalMs: 1890,
        waitMs: 1895,
        modelLoadMs: 6250,
        device: 'mps',
        cached: false,
        status: 'ready',
        text: '四千三百二十一',
      })
    ).toBe(
      'TTS: chatterbox (mps) • gen: 1840 ms • total: 1890 ms • wait: 1895 ms • load: 6.25s'
    );
  });
});
