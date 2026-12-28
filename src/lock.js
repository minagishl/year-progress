// designs.lock.json records a digest of every published version and year.
// `pnpm verify` fails if a published image would change or disappear, and this
// script only ever adds entries.
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  DESIGNS,
  imagePath,
  PROGRESS_VALUES,
  YEARS,
  yearRange,
} from './config.js';

export const LOCK_FILE = new URL('../designs.lock.json', import.meta.url);
const DIST = new URL('../dist/', import.meta.url);

export async function readLock() {
  try {
    return JSON.parse(await readFile(LOCK_FILE, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

export async function digestYear(version, year) {
  const hash = createHash('sha256');
  for (const progress of PROGRESS_VALUES) {
    hash.update(
      await readFile(new URL(imagePath(version, year, progress), DIST)),
    );
  }
  return hash.digest('hex');
}

async function lock() {
  const entries = await readLock();
  for (const version of Object.keys(DESIGNS)) {
    entries[version] ??= {};
    for (const year of yearRange(YEARS)) {
      const digest = await digestYear(version, year);
      const locked = entries[version][year];
      if (locked && locked !== digest) {
        throw new Error(
          `${version}/${year} differs from the published images. Add a new design version instead.`,
        );
      }
      entries[version][year] = digest;
    }
  }
  await writeFile(LOCK_FILE, `${JSON.stringify(entries, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await lock();
}
