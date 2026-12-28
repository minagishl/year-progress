import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import {
  DESIGNS,
  imagePath,
  PROGRESS_VALUES,
  YEARS,
  yearRange,
} from '../../src/config.js';
import { digestYear, readLock } from '../../src/lock.js';
import { renderPng } from '../../src/render.js';

const dist = new URL('../../dist/', import.meta.url);
const versions = Object.keys(DESIGNS);
const years = yearRange(YEARS);
const expected = versions.flatMap((version) =>
  years.flatMap((year) =>
    PROGRESS_VALUES.map((progress) => ({ version, year, progress })),
  ),
);
const read = ({ version, year, progress }) =>
  readFile(new URL(imagePath(version, year, progress), dist));

test('dist holds exactly the expected files', async () => {
  const entries = await readdir(fileURLToPath(dist), {
    recursive: true,
    withFileTypes: true,
  });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) =>
      `${entry.parentPath}/${entry.name}`
        .slice(fileURLToPath(dist).length)
        .replaceAll('\\', '/')
        .replace(/^\//, ''),
    );
  const images = expected.map((e) => imagePath(e.version, e.year, e.progress));
  assert.deepEqual(files.sort(), ['_headers', ...images].sort());
  const firstDecade = images.filter((file) =>
    /^v1\/(202[6-9]|203[0-5])\//.test(file),
  );
  assert.equal(firstDecade.length, 1010);
});

// Measures the bar from the pixels, independently of the SVG code.
test('every image is a 1200x320 PNG whose bar matches its file name', async () => {
  for (const item of expected) {
    const name = imagePath(item.version, item.year, item.progress);
    const png = await read(item);
    const metadata = await sharp(png).metadata();
    assert.equal(metadata.format, 'png', name);
    const { data, info } = await sharp(png)
      .raw()
      .toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [1200, 320], name);

    const { layout, barWidth } = DESIGNS[item.version];
    const row = (layout.bar.y + layout.bar.height / 2) * info.width;
    const pixel = (x) =>
      data.toString(
        'hex',
        (row + x) * info.channels,
        (row + x) * info.channels + 3,
      );
    const bar = Array.from({ length: info.width }, (_, x) => pixel(x));
    const count = (color) => bar.filter((value) => value === color).length;
    const filled = Math.round((barWidth * item.progress) / 100);
    assert.equal(count('ffa600'), filled, name);
    assert.equal(count('e4e4e7'), barWidth - filled, name);
    assert.equal(count('ffffff'), info.width - barWidth, name);
    if (filled > 0) assert.equal(bar.indexOf('ffa600'), layout.marginX, name);
  }
});

// The title is part of the render, so this checks the year and percentage text.
test('every file is a fresh render of its own name', async () => {
  const digests = new Set();
  for (const item of expected) {
    const png = await read(item);
    const fresh = await renderPng(item.version, item.year, item.progress);
    assert.ok(
      png.equals(fresh),
      imagePath(item.version, item.year, item.progress),
    );
    digests.add(createHash('sha256').update(png).digest('hex'));
  }
  assert.equal(digests.size, expected.length);
});

test('published images are unchanged (designs.lock.json)', async () => {
  const lock = await readLock();
  for (const version of versions) {
    for (const year of years) {
      assert.ok(lock[version]?.[year], `${version}/${year}: run pnpm lock`);
    }
  }
  for (const [version, entries] of Object.entries(lock)) {
    for (const [year, digest] of Object.entries(entries)) {
      assert.equal(
        await digestYear(version, Number(year)),
        digest,
        `${version}/${year}`,
      );
    }
  }
});
