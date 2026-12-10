import { describe, it, expect, vi } from 'vitest';
import {
  AudioPlayer,
  clampTokenGapMs,
  DEFAULT_TOKEN_GAP_MS,
  MAX_TOKEN_GAP_MS,
  MIN_TOKEN_GAP_MS,
} from './audioPlayer';

function createMockPlayer(durations: Record<string, number>) {
  const scheduled: Array<{ token: string; startTime: number }> = [];
  const tokenByBuffer = new Map<AudioBuffer, string>();
  const cache = new Map<string, AudioBuffer>();

  for (const [token, duration] of Object.entries(durations)) {
    const buf = { duration } as AudioBuffer;
    cache.set(token, buf);
    tokenByBuffer.set(buf, token);
  }

  const mockCtx = {
    currentTime: 1.0,
    state: 'running',
    destination: {},
    createBufferSource: () => {
      const src = {
        buffer: null as AudioBuffer | null,
        playbackRate: { value: 1 },
        connect: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
        start: (when: number) => {
          const tok = src.buffer ? tokenByBuffer.get(src.buffer) ?? '?' : '?';
          scheduled.push({ token: tok, startTime: when });
        },
      };
      return src;
    },
  };

  const player = new AudioPlayer();
  const internals = player as unknown as {
    ctx: typeof mockCtx;
    voiceCaches: Map<string, Map<string, AudioBuffer>>;
    preloadedVoices: Set<string>;
  };
  internals.ctx = mockCtx;
  internals.voiceCaches.set('ja/nanami', cache);
  internals.preloadedVoices.add('ja/nanami');

  return { player, scheduled };
}

describe('clampTokenGapMs', () => {
  it('clamps values to [0, 250] and handles non-finite inputs', () => {
    expect(clampTokenGapMs(-10)).toBe(MIN_TOKEN_GAP_MS);
    expect(clampTokenGapMs(0)).toBe(0);
    expect(clampTokenGapMs(125.4)).toBe(125);
    expect(clampTokenGapMs(500)).toBe(MAX_TOKEN_GAP_MS);
    expect(clampTokenGapMs(Number.NaN)).toBe(DEFAULT_TOKEN_GAP_MS);
  });
});

describe('AudioPlayer.playTokens', () => {
  it('schedules consecutive tokens back-to-back when tokenGapMs is 0', async () => {
    const { player, scheduled } = createMockPlayer({
      '6': 0.3,
      '10': 0.25,
    });

    await player.playTokens(['6', '10'], 1.0, 'ja', 'nanami', undefined, 0);
    player.stop();

    expect(scheduled).toHaveLength(2);
    expect(scheduled[0].startTime).toBeCloseTo(1.05, 5);
    expect(scheduled[1].startTime).toBeCloseTo(1.35, 5);
  });

  it('adds tokenGapMs scaled by speed only between consecutive string tokens (not before pause)', async () => {
    const { player, scheduled } = createMockPlayer({
      '10': 0.2,
      'gatsu': 0.3,
      '5': 0.25,
    });

    // 200ms gap at 2.0x speed = 0.1s per gap; explicit { pause: 150 } at 2.0x = 0.075s
    await player.playTokens(['10', 'gatsu', { pause: 150 }, '5'], 2.0, 'ja', 'nanami', undefined, 200);
    player.stop();

    expect(scheduled).toHaveLength(3);
    expect(scheduled[0].startTime).toBeCloseTo(1.05, 5);
    // '10' duration at 2x is 0.1s + 0.1s gap = 1.25
    expect(scheduled[1].startTime).toBeCloseTo(1.25, 5);
    // 'gatsu' duration at 2x is 0.15s + 0.075s explicit pause (no extra standardGapSec) = 1.475
    expect(scheduled[2].startTime).toBeCloseTo(1.475, 5);
  });

  it('persists clamped tokenGapMs via setTokenGapMs', () => {
    const player = new AudioPlayer();
    expect(player.setTokenGapMs(300)).toBe(250);
    expect(player.getTokenGapMs()).toBe(250);
    expect(player.setTokenGapMs(0)).toBe(0);
    expect(player.getTokenGapMs()).toBe(0);
  });
});
