import sharp from 'sharp';
import { DESIGNS, yearRange } from './config.js';

export async function renderPng(version, year, progress) {
  if (!Object.hasOwn(DESIGNS, version)) {
    throw new RangeError(`unknown design version: ${version}`);
  }
  yearRange({ from: year, to: year });
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
    throw new RangeError(
      `progress must be an integer from 0 to 100: ${progress}`,
    );
  }
  const svg = DESIGNS[version].renderSvg(year, progress);
  return sharp(Buffer.from(svg))
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer();
}
