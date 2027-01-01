/**
 * Rounds to a "common" spoken number: the nearest half step of the second
 * significant digit (e.g. 12182 → 12000, 12700 → 12500, 12900 → 13000).
 * Numbers below 100 are left untouched. The result is kept within [min, max].
 */
export function roundToCommonNumber(num: number, min: number, max: number): number {
  const digits = Math.floor(Math.log10(Math.max(1, num))) + 1;
  if (digits < 3) return num;

  const step = 5 * 10 ** (digits - 3);
  let rounded = Math.round(num / step) * step;
  if (rounded > max) rounded = Math.floor(max / step) * step;
  if (rounded < min) rounded = Math.ceil(min / step) * step;
  return rounded >= min && rounded <= max ? rounded : num;
}

/** Inclusive [min, max] ranges for each digit length (0–9, 10–99, …) that overlap the given range. */
export function getDigitBands(min: number, max: number): [number, number][] {
  const bands: [number, number][] = [];
  for (let lo = 0, hi = 9; lo <= max; lo = hi + 1, hi = hi * 10 + 9) {
    const bandMin = Math.max(lo, min);
    const bandMax = Math.min(hi, max);
    if (bandMin <= bandMax) bands.push([bandMin, bandMax]);
  }
  return bands;
}

/**
 * Picks a random digit length allowed by [min, max] first, then a uniform number
 * of that length, so short numbers aren't drowned out by the widest band
 * (uniform over 0–99,999 would be 90% five-digit numbers).
 */
export function pickClassicNumber(min: number, max: number, rounded: boolean): number {
  const bands = getDigitBands(min, max);
  if (bands.length === 0) return min;

  const [bandMin, bandMax] = bands[Math.floor(Math.random() * bands.length)];
  const num = bandMin + Math.floor(Math.random() * (bandMax - bandMin + 1));
  return rounded ? roundToCommonNumber(num, min, max) : num;
}
