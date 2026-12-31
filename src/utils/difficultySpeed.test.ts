import { describe, it, expect } from 'bun:test';
import { clampSpeed, SPEED_RANGES } from './difficultySpeed';

describe('clampSpeed', () => {
  it('keeps each difficulty inside its range', () => {
    expect(clampSpeed('easy', 1.2)).toBe(0.8);
    expect(clampSpeed('easy', 0.1)).toBe(0.5);
    expect(clampSpeed('medium', 0.62)).toBe(0.7);
    expect(clampSpeed('hard', 0.93)).toBe(0.95);
    expect(clampSpeed('hard', NaN)).toBe(SPEED_RANGES.hard.default);
  });
});
