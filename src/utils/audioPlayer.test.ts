import { describe, it, expect, mock } from 'bun:test';
import {
  AudioPlayer,
  clampTokenGapMs,
  clampWordGapMs,
  DEFAULT_DATE_WORD_GAP_MS,
  DEFAULT_PHONE_WORD_GAP_MS,
  DEFAULT_TOKEN_GAP_MS,
  DEFAULT_WORD_GAP_MS,
  getDefaultTokenGapMs,
  getTokenGapStepIndex,
  MAX_TOKEN_GAP_MS,
  MAX_WORD_GAP_MS,
  MIN_TOKEN_GAP_MS,
  MIN_WORD_GAP_MS,
  TOKEN_GAP_STEPS,
} from './audioPlayer';
import type { LanguageId } from '../types/language';

// Language without live TTS, which plays pre-rendered per-token audio.
const PRERENDERED = 'xx' as LanguageId;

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
        connect: mock(),
        stop: mock(),
        disconnect: mock(),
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
  internals.voiceCaches.set(`${PRERENDERED}/nanami`, cache);
  internals.preloadedVoices.add(`${PRERENDERED}/nanami`);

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

    await player.playTokens(['6', '10'], 1.0, PRERENDERED, 'nanami', undefined, 0);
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
    await player.playTokens(['10', 'gatsu', { pause: 150 }, '5'], 2.0, PRERENDERED, 'nanami', undefined, 200);
    player.stop();

    expect(scheduled).toHaveLength(3);
    expect(scheduled[0].startTime).toBeCloseTo(1.05, 5);
    // '10' duration at 2x is 0.1s + 0.1s gap = 1.25
    expect(scheduled[1].startTime).toBeCloseTo(1.25, 5);
    // 'gatsu' duration at 2x is 0.15s + 0.075s explicit pause (no extra standardGapSec) = 1.475
    expect(scheduled[2].startTime).toBeCloseTo(1.475, 5);
  });

  it('persists clamped tokenGapMs and wordGapMs via setters', () => {
    const player = new AudioPlayer();
    expect(player.setTokenGapMs(300)).toBe(250);
    expect(player.getTokenGapMs()).toBe(250);
    expect(player.setTokenGapMs(0)).toBe(0);
    expect(player.getTokenGapMs()).toBe(0);

    expect(clampWordGapMs(-5)).toBe(MIN_WORD_GAP_MS);
    expect(clampWordGapMs(Number.NaN)).toBe(DEFAULT_WORD_GAP_MS);
    expect(player.setWordGapMs(700)).toBe(MAX_WORD_GAP_MS);
    expect(player.getWordGapMs()).toBe(500);
    expect(player.setWordGapMs(120)).toBe(120);
    expect(player.getWordGapMs()).toBe(120);
  });

  it('defaults Japanese token gap to 0ms and Chinese to 5ms independently', async () => {
    expect(getDefaultTokenGapMs('ja')).toBe(0);
    expect(getDefaultTokenGapMs('zh')).toBe(5);

    const { player, scheduled } = createMockPlayer({
      '6': 0.3,
      '10': 0.25,
    });

    expect(player.getTokenGapMs('ja')).toBe(0);
    expect(player.getTokenGapMs('zh')).toBe(5);

    player.setTokenGapMs(0, PRERENDERED);
    await player.playTokens(['6', '10'], 1.0, PRERENDERED, 'nanami');
    player.stop();
    expect(scheduled).toHaveLength(2);
    expect(scheduled[0].startTime).toBeCloseTo(1.05, 5);
    expect(scheduled[1].startTime).toBeCloseTo(1.35, 5);

    // Setting Japanese token gap does not change Chinese token gap
    expect(player.setTokenGapMs(15, 'ja')).toBe(15);
    expect(player.getTokenGapMs('ja')).toBe(15);
    expect(player.getTokenGapMs('zh')).toBe(5);
  });

  it('applies tokenGapMs before counters and wordGapMs between separate words (4321)', async () => {
    const { player, scheduled } = createMockPlayer({
      '4': 0.2,
      '1000': 0.2,
      '300': 0.4,
      '2': 0.15,
      '10': 0.2,
      '1': 0.25,
    });

    // 4321 in Japanese: ['4', '1000', '300', '2', '10', '1']
    // tokenGapMs = 50ms (0.05s) before '1000' and '10'; wordGapMs = 300ms (0.3s) before '300', '2', '1'
    await player.playTokens(['4', '1000', '300', '2', '10', '1'], 1.0, PRERENDERED, 'nanami', undefined, 50, 300);
    player.stop();

    expect(scheduled).toHaveLength(6);
    expect(scheduled[0].startTime).toBeCloseTo(1.05, 5);   // '4'
    expect(scheduled[1].startTime).toBeCloseTo(1.30, 5);   // 1.05 + 0.2 + 0.05 (tokenGap)
    expect(scheduled[2].startTime).toBeCloseTo(1.80, 5);   // 1.30 + 0.2 + 0.30 (wordGap)
    expect(scheduled[3].startTime).toBeCloseTo(2.50, 5);   // 1.80 + 0.4 + 0.30 (wordGap)
    expect(scheduled[4].startTime).toBeCloseTo(2.70, 5);   // 2.50 + 0.15 + 0.05 (tokenGap)
    expect(scheduled[5].startTime).toBeCloseTo(3.20, 5);   // 2.70 + 0.2 + 0.30 (wordGap)
  });
});

describe('TOKEN_GAP_STEPS', () => {
  it('starts with 0,1,2,3,4,5 then steps by 5 up to 250', () => {
    expect(TOKEN_GAP_STEPS.slice(0, 10)).toEqual([0, 1, 2, 3, 4, 5, 10, 15, 20, 25]);
    expect(TOKEN_GAP_STEPS[TOKEN_GAP_STEPS.length - 1]).toBe(250);
    expect(TOKEN_GAP_STEPS).toHaveLength(55);
    expect(getTokenGapStepIndex(0)).toBe(0);
    expect(getTokenGapStepIndex(4)).toBe(4);
    expect(getTokenGapStepIndex(5)).toBe(5);
    expect(getTokenGapStepIndex(10)).toBe(6);
    expect(getTokenGapStepIndex(250)).toBe(54);
    expect(getTokenGapStepIndex(7)).toBe(5); // nearest step is 5
  });
});

describe('phoneWordGapMs', () => {
  it('defaults to 150ms, clamps to [0, 500], and scales by speed (0.9x easy / 1.2x hard)', async () => {
    const { player, scheduled } = createMockPlayer({
      '1': 0.2,
      '2': 0.2,
    });

    expect(player.getPhoneWordGapMs()).toBe(DEFAULT_PHONE_WORD_GAP_MS);
    expect(player.getPhoneWordGapMs()).toBe(150);
    expect(player.setPhoneWordGapMs(700)).toBe(MAX_WORD_GAP_MS);
    expect(player.setPhoneWordGapMs(-10)).toBe(MIN_WORD_GAP_MS);
    expect(player.setPhoneWordGapMs(150)).toBe(150);

    // At 1.2x (hard): 150ms / 1.2 = 125ms (0.125s), token '1' duration 0.2 / 1.2
    await player.playTokens(['1', '2'], 1.2, PRERENDERED, 'nanami', undefined, undefined, player.getPhoneWordGapMs());
    player.stop();
    expect(scheduled[1].startTime - scheduled[0].startTime).toBeCloseTo(0.2 / 1.2 + 0.15 / 1.2, 5);
  });
});

describe('dateWordGapMs and getWordGapForNumberType', () => {
  it('defaults dateWordGapMs to 150ms, clamps to [0, 500], and resolves per mode', () => {
    const player = new AudioPlayer();
    expect(player.getDateWordGapMs()).toBe(DEFAULT_DATE_WORD_GAP_MS);
    expect(player.getDateWordGapMs()).toBe(150);
    expect(player.setDateWordGapMs(700)).toBe(MAX_WORD_GAP_MS);
    expect(player.setDateWordGapMs(-10)).toBe(MIN_WORD_GAP_MS);
    expect(player.setDateWordGapMs(180)).toBe(180);

    player.setWordGapMs(60);
    player.setPhoneWordGapMs(140);
    expect(player.getWordGapForNumberType('classic')).toBe(60);
    expect(player.getWordGapForNumberType('phone')).toBe(140);
    expect(player.getWordGapForNumberType('date')).toBe(180);
  });

  it('applies wordGapMs (not tokenGapMs) after unit tokens like yue even before 10', async () => {
    const { player, scheduled } = createMockPlayer({
      '1': 0.2,
      'yue': 0.2,
      '10': 0.2,
      'hao': 0.2,
    });

    await player.playTokens(['1', 'yue', '10', 'hao'], 1.0, PRERENDERED, 'nanami', undefined, 5, 250);
    player.stop();

    expect(scheduled).toHaveLength(4);
    expect(scheduled[0].startTime).toBeCloseTo(1.05, 5);   // '1'
    expect(scheduled[1].startTime).toBeCloseTo(1.255, 5);  // 1.05 + 0.2 + 0.005 (tokenGap)
    expect(scheduled[2].startTime).toBeCloseTo(1.705, 5);  // 1.255 + 0.2 + 0.250 (wordGap after 'yue')
    expect(scheduled[3].startTime).toBeCloseTo(1.91, 5);   // 1.705 + 0.2 + 0.005 (tokenGap)
  });
});
