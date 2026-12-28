import { mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import {
  DESIGNS,
  imagePath,
  PROGRESS_VALUES,
  YEARS,
  yearRange,
} from './config.js';
import { renderPng } from './render.js';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const CONCURRENCY = Math.min(os.availableParallelism(), 4);

export function parseYears(args) {
  const { values } = parseArgs({
    // pnpm passes a literal "--" through to the script.
    args: args.filter((arg) => arg !== '--'),
    options: { from: { type: 'string' }, to: { type: 'string' } },
  });
  const range = {
    from: values.from === undefined ? YEARS.from : Number(values.from),
    to: values.to === undefined ? YEARS.to : Number(values.to),
  };
  return yearRange(range);
}

// Versioned files never change, so they can be cached for a year. Workers also
// applies these rules to 404 responses, so there is one rule per built year: a
// year that is added later must not already be cached as missing.
function headers(years) {
  const rules = Object.keys(DESIGNS).flatMap((version) =>
    years.map(
      (year) =>
        `/${version}/${year}/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
    ),
  );
  if (rules.length > 100) {
    throw new Error(`_headers allows 100 rules, got ${rules.length}`);
  }
  return rules.join('');
}

async function build(years) {
  const started = performance.now();
  // One libvips thread per image; parallelism comes from the workers below.
  sharp.concurrency(1);
  // Fail on too many rules before rendering anything.
  const rules = headers(years);
  await rm(DIST, { recursive: true, force: true });

  const jobs = [];
  for (const version of Object.keys(DESIGNS)) {
    for (const year of years) {
      await mkdir(path.join(DIST, version, String(year)), { recursive: true });
      for (const progress of PROGRESS_VALUES) {
        jobs.push({ version, year, progress });
      }
    }
  }

  let next = 0;
  let bytes = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < jobs.length) {
        const { version, year, progress } = jobs[next++];
        const png = await renderPng(version, year, progress);
        bytes += png.length;
        await writeFile(
          path.join(DIST, imagePath(version, year, progress)),
          png,
        );
      }
    }),
  );
  await writeFile(path.join(DIST, '_headers'), rules);

  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  console.log(
    `Generated ${jobs.length} images (${(bytes / 1024 / 1024).toFixed(2)} MiB) for ${years[0]}-${years.at(-1)} in ${seconds}s`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await build(parseYears(process.argv.slice(2)));
}
