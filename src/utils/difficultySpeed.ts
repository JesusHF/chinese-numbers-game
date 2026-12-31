import type { DifficultyId } from '../types/game';

export interface SpeedRange {
  min: number;
  max: number;
  default: number;
}

export const SPEED_STEP = 0.05;

export const SPEED_RANGES: Record<DifficultyId, SpeedRange> = {
  easy: { min: 0.5, max: 0.8, default: 0.7 },
  medium: { min: 0.7, max: 1.0, default: 0.9 },
  hard: { min: 0.9, max: 1.2, default: 1.05 },
};

const storageKey = (id: DifficultyId) => `cng_speed_${id}`;

export function clampSpeed(id: DifficultyId, value: number): number {
  const { min, max, default: fallback } = SPEED_RANGES[id];
  if (!Number.isFinite(value)) return fallback;
  const stepped = Math.round(value / SPEED_STEP) * SPEED_STEP;
  return Math.round(Math.min(max, Math.max(min, stepped)) * 100) / 100;
}

export function getDifficultySpeed(id: DifficultyId): number {
  try {
    const raw = window.localStorage.getItem(storageKey(id));
    if (raw !== null) return clampSpeed(id, Number(raw));
  } catch {
    // Ignore storage errors
  }
  return SPEED_RANGES[id].default;
}

export function setDifficultySpeed(id: DifficultyId, value: number): number {
  const clamped = clampSpeed(id, value);
  try {
    window.localStorage.setItem(storageKey(id), String(clamped));
  } catch {
    // Ignore storage errors
  }
  return clamped;
}
