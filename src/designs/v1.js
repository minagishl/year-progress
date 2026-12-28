// Design v1. Published images must not change: copy this file to v2.js instead
// of editing it (see README).
import { readFileSync } from 'node:fs';
import v8 from 'node:v8';
import opentype from 'opentype.js';

// On x64, V8's Maglev compiler changed glyph coordinates after a few dozen
// calls (observed with linux/amd64 under Rosetta), so it is turned off.
v8.setFlagsFromString('--no-maglev');

export const layout = {
  width: 1200,
  height: 320,
  marginX: 84, // 7% of the width
  fontSize: 64,
  baselineY: 134,
  bar: { y: 178, height: 56, radius: 16 },
};

export const colors = {
  background: '#ffffff',
  text: '#18181b',
  track: '#e4e4e7',
  fill: '#ffa600',
};

export const barWidth = layout.width - layout.marginX * 2;

// Text is converted to paths from the bundled font, so the rendering does not
// depend on the fonts installed on the machine.
const file = readFileSync(
  new URL('../../fonts/Inter-Bold.ttf', import.meta.url),
);
const font = opentype.parse(
  file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength),
);

export function title(year, progress) {
  return `${year} is ${progress}% complete.`;
}

export function fillWidth(progress) {
  return Math.round((barWidth * progress) / 100);
}

function textPath(text) {
  const { fontSize, marginX, baselineY } = layout;
  // Shift by the side bearing so that the glyph itself lines up with the bar.
  const bearing = font.getPath(text, 0, 0, fontSize).getBoundingBox().x1;
  return font
    .getPath(text, marginX - bearing, baselineY, fontSize)
    .toPathData(2);
}

export function renderSvg(year, progress) {
  const { width, height, marginX, bar } = layout;
  const rect = `x="${marginX}" y="${bar.y}" height="${bar.height}"`;
  const shape = `${rect} width="${barWidth}" rx="${bar.radius}"`;
  // At 100% the fill replaces the track, so no gray shows at the rounded ends.
  const track = progress < 100 ? `<rect ${shape} fill="${colors.track}"/>` : '';
  // The fill is clipped to the track shape, which keeps small values inside the
  // rounded ends.
  const fill =
    progress > 0
      ? `<rect ${rect} width="${fillWidth(progress)}" fill="${colors.fill}" clip-path="url(#bar)"/>`
      : '';

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`,
    `<defs><clipPath id="bar"><rect ${shape}/></clipPath></defs>`,
    `<rect width="${width}" height="${height}" fill="${colors.background}"/>`,
    `<path d="${textPath(title(year, progress))}" fill="${colors.text}"/>`,
    track,
    fill,
    '</svg>',
  ].join('');
}

export const v1 = { layout, colors, barWidth, fillWidth, title, renderSvg };
