import { describe, it, expect } from 'bun:test';
import { generatePhoneQuestion } from './phoneMode';
import { generateDateQuestion } from './dateMode';
import { buildChineseTimeQuestion, generateTimeQuestion } from './timeMode';

describe('phoneMode', () => {
  it('generates short service numbers (3-4 digits)', () => {
    const q = generatePhoneQuestion('short');
    expect(q.expectedAnswer.length).toBeGreaterThanOrEqual(3);
    expect(q.expectedAnswer.length).toBeLessThanOrEqual(4);
    expect(q.audioTokens.length).toBeGreaterThan(0);
  });

  it('replaces 1 with yao in audio and pinyin', () => {
    // Generate phone numbers until we find one with digit '1'
    let found = false;
    for (let i = 0; i < 20; i++) {
      const q = generatePhoneQuestion('mobile');
      if (q.expectedAnswer.includes('1')) {
        expect(q.audioTokens).toContain('yao');
        expect(q.hanzi).toContain('幺');
        expect(q.pinyin).toContain('yāo');
        found = true;
        break;
      }
    }
    expect(found).toBe(true);
  });

  it('generates 11-digit mobile numbers with 3-4-4 chunking', () => {
    const q = generatePhoneQuestion('mobile');
    expect(q.expectedAnswer.length).toBe(11);
    expect(q.displayLabel).toMatch(/^\d{3}-\d{4}-\d{4}$/);
  });
});

describe('dateMode', () => {
  it('generates month and day without year by default', () => {
    const q = generateDateQuestion(false);
    expect(q.displayLabel).toMatch(/^\d{1,2}月\d{1,2}号$/);
    expect(q.audioTokens).toContain('yue');
    expect(q.audioTokens).toContain('hao');
    expect(q.audioTokens).not.toContain('nian');
  });

  it('generates year, month, and day when includeYears is true', () => {
    const q = generateDateQuestion(true);
    expect(q.displayLabel).toMatch(/^\d{4}年\d{1,2}月\d{1,2}号$/);
    expect(q.audioTokens).toContain('nian');
    expect(q.audioTokens).toContain('yue');
    expect(q.audioTokens).toContain('hao');
  });
});

describe('timeMode', () => {
  it('generates 12-hour clock times in HH:MM format', () => {
    for (let i = 0; i < 30; i++) {
      const q = generateTimeQuestion(true, true);
      expect(q.expectedAnswer).toMatch(/^(0[1-9]|1[0-2]):[0-5]\d$/);
      expect(q.audioTokens.length).toBeGreaterThan(0);
    }
  });

  it('always uses 两点 (2_liang) for 2 o’clock, and 十二点 for 12 o’clock', () => {
    const q2 = buildChineseTimeQuestion(2, 0, true, true);
    expect(q2.audioTokens).toEqual(['2_liang', 'dian']);
    expect(q2.hanzi).toBe('两点');

    const q12 = buildChineseTimeQuestion(12, 0, true, true);
    expect(q12.audioTokens).toEqual(['10', '2', 'dian']);
    expect(q12.hanzi).toBe('十二点');
  });

  it('uses 零二分 (0 + 2, not 2_liang) for :02 minutes', () => {
    const q = buildChineseTimeQuestion(2, 2, true, true);
    expect(q.expectedAnswer).toBe('02:02');
    expect(q.audioTokens).toEqual(['2_liang', 'dian', '0', '2', 'fen']);
    expect(q.hanzi).toBe('两点零二分');
    expect(q.pinyin).toBe('liǎng diǎn líng èr fēn');
  });

  it('omits 分 for <10 and >10 when includeFen is false, but NEVER omits 分 for :10', () => {
    const q5 = buildChineseTimeQuestion(3, 5, false, true);
    expect(q5.audioTokens).toEqual(['3', 'dian', '0', '5']);
    expect(q5.hanzi).toBe('三点零五');

    const q25 = buildChineseTimeQuestion(3, 25, false, true);
    expect(q25.audioTokens).toEqual(['3', 'dian', '2', '10', '5']);
    expect(q25.hanzi).toBe('三点二十五');

    const q10 = buildChineseTimeQuestion(3, 10, false, true);
    expect(q10.audioTokens).toEqual(['3', 'dian', '10', 'fen']);
    expect(q10.hanzi).toBe('三点十分');
  });

  it('includes colloquial 一刻, 半, 三刻, and 差 (before the hour, wrapping 12 -> 1)', () => {
    expect(buildChineseTimeQuestion(4, 15, true, true).audioTokens).toEqual(['4', 'dian', 'yike']);
    expect(buildChineseTimeQuestion(4, 30, true, true).audioTokens).toEqual(['4', 'dian', 'ban']);
    expect(buildChineseTimeQuestion(4, 45, true, true).audioTokens).toEqual(['4', 'dian', 'sanke']);

    const q350 = buildChineseTimeQuestion(3, 50, false, true);
    expect(q350.expectedAnswer).toBe('03:50');
    expect(q350.audioTokens).toEqual(['cha', '10', 'fen', '4', 'dian']);
    expect(q350.hanzi).toBe('差十分四点');

    const q155 = buildChineseTimeQuestion(1, 55, true, true);
    expect(q155.audioTokens).toEqual(['cha', '5', 'fen', '2_liang', 'dian']);
    expect(q155.hanzi).toBe('差五分两点');

    const q1255 = buildChineseTimeQuestion(12, 55, true, true);
    expect(q1255.audioTokens).toEqual(['cha', '5', 'fen', '1', 'dian']);
    expect(q1255.hanzi).toBe('差五分一点');
  });

  it('uses numeric minutes when colloquial forms are disabled', () => {
    const q = buildChineseTimeQuestion(4, 30, true, false);
    expect(q.audioTokens).toEqual(['4', 'dian', '3', '10', 'fen']);
    expect(q.hanzi).toBe('四点三十分');
  });
});
