import { describe, it, expect } from 'bun:test';
import { pickClassicNumber, roundToCommonNumber } from './classicNumber';

describe('pickClassicNumber', () => {
  it('spreads picks evenly across digit lengths within the range', () => {
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 5000; i++) {
      const n = pickClassicNumber(0, 99999, false);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(99999);
      counts[String(n).length]++;
    }
    for (let d = 1; d <= 5; d++) expect(counts[d]).toBeGreaterThan(800);
  });

  it('respects a min that cuts into a digit band', () => {
    for (let i = 0; i < 500; i++) {
      const n = pickClassicNumber(50, 120, false);
      expect(n).toBeGreaterThanOrEqual(50);
      expect(n).toBeLessThanOrEqual(120);
    }
  });
});

describe('roundToCommonNumber', () => {
  it('rounds to the nearest half step of the second significant digit', () => {
    expect(roundToCommonNumber(12182, 0, 99999)).toBe(12000);
    expect(roundToCommonNumber(12700, 0, 99999)).toBe(12500);
    expect(roundToCommonNumber(12900, 0, 99999)).toBe(13000);
    expect(roundToCommonNumber(1234, 0, 9999)).toBe(1250);
    expect(roundToCommonNumber(347, 0, 999)).toBe(345);
    expect(roundToCommonNumber(47, 0, 99)).toBe(47);
  });

  it('stays inside the selected range', () => {
    expect(roundToCommonNumber(99900, 10000, 99999)).toBe(99500);
    expect(roundToCommonNumber(10100, 10100, 99999)).toBe(10500);
  });
});
