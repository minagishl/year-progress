import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { parseYears } from '../../src/build.js';
import { yearRange } from '../../src/config.js';
import { barWidth, fillWidth, title } from '../../src/designs/v1.js';
import { renderPng } from '../../src/render.js';

test('title and bar width', () => {
  assert.equal(title(2027, 50), '2027 is 50% complete.');
  assert.equal(fillWidth(0), 0);
  assert.equal(fillWidth(50), barWidth / 2);
  assert.equal(fillWidth(100), barWidth);
});

test('year range arguments', () => {
  assert.equal(parseYears([]).length, 10);
  assert.deepEqual(
    parseYears(['--from', '2036', '--to=2038']),
    [2036, 2037, 2038],
  );
  assert.deepEqual(parseYears(['--', '--to', '2026']), [2026]);
  for (const args of [
    ['--from', '2030', '--to', '2029'],
    ['--from', 'abc'],
    ['--from', '2027.5'],
    ['--to', '99999'],
    ['--from', ''],
    ['--form', '2027'],
  ]) {
    assert.throws(() => parseYears(args), args.join(' '));
  }
  assert.throws(() => yearRange({ from: 999, to: 2000 }), RangeError);
});

test('invalid render input is rejected', async () => {
  for (const [version, year, progress] of [
    ['v1', 2027, -1],
    ['v1', 2027, 101],
    ['v1', 2027, 1.5],
    ['v1', 2027, '50'],
    ['v1', 2027, Number.NaN],
    ['v1', 27, 50],
    ['v1', '2027', 50],
    ['v9', 2027, 50],
    ['toString', 2027, 50],
  ]) {
    await assert.rejects(renderPng(version, year, progress), RangeError);
  }
});

// Enough iterations to reach optimized code, where coordinates once drifted.
test('rendering is reproducible after JIT warm-up', async () => {
  const first = await renderPng('v1', 2027, 50);
  for (let i = 0; i < 200; i++) {
    assert.ok(first.equals(await renderPng('v1', 2027, 50)), `call ${i}`);
  }
});

test('the longest title stays within the margins', async () => {
  const { data, info } = await sharp(await renderPng('v1', 2028, 100))
    .raw()
    .toBuffer({ resolveWithObject: true });
  let left = info.width;
  let right = 0;
  let top = info.height;
  for (let y = 0; y < 170; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * info.channels] < 128) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
      }
    }
  }
  assert.ok(left >= 84 && left <= 85, `left ${left}`);
  assert.ok(right < info.width - 84, `right ${right}`);
  assert.ok(top >= 80, `top ${top}`);
});
