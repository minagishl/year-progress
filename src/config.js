import { v1 } from './designs/v1.js';

// Years that are published to the CDN. To add years, raise `to` and run `pnpm lock`.
export const YEARS = { from: 2026, to: 2035 };

// Every published design stays here: a deploy replaces the whole asset set,
// so a version that is not built disappears from the CDN.
export const DESIGNS = { v1 };

export const PROGRESS_VALUES = Array.from({ length: 101 }, (_, i) => i);

export function yearRange({ from, to }) {
  for (const year of [from, to]) {
    if (!Number.isInteger(year) || year < 1000 || year > 9999) {
      throw new RangeError(`year must be a 4-digit integer: ${year}`);
    }
  }
  if (from > to) {
    throw new RangeError(`start year ${from} is after end year ${to}`);
  }
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

export function imagePath(version, year, progress) {
  return `${version}/${year}/${progress}.png`;
}
