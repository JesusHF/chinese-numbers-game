import { describe, it, expect } from 'bun:test';
import { createSpeedTracker } from './useModelProgress';

describe('createSpeedTracker', () => {
  it('smooths speed over windows of at least 250 ms', () => {
    const t = createSpeedTracker();
    expect(t.update(0, 1000)).toBe(0);
    expect(t.update(1000, 1100)).toBe(0); // window too short
    expect(t.update(2500, 1500)).toBeCloseTo(5000); // 2500 B / 0.5 s
    // instant = 10000 B/s -> 5000 * 0.65 + 10000 * 0.35
    expect(t.update(7500, 2000)).toBeCloseTo(6750);
  });

  it('ignores non-positive deltas', () => {
    const t = createSpeedTracker();
    t.update(100, 1000);
    expect(t.update(100, 1500)).toBe(0);
  });
});
