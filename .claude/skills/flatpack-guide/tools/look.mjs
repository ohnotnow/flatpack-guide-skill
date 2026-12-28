// Shows part of a manual page, from the lines extract.py found, with a grid for reading off positions.
//
//   node look.mjs lines.json <page> look.html [left top right bottom]
//
// The numbers are the ones a model's views use for their boxes. Leave them out to see the whole page.
import fs from 'fs';

const [linesFile, page, outFile, ...box] = process.argv.slice(2);
if (!outFile) {
  console.error('usage: node look.mjs lines.json <page> look.html [left top right bottom]');
  process.exit(1);
}
const paths = JSON.parse(fs.readFileSync(linesFile))[page - 1];
const [x0, y0, x1, y1] = box.length === 4 ? box.map(Number) : [0, 0, 1190, 1684];
const wide = x1 - x0, tall = y1 - y0, gap = [10, 20, 50, 100].find((g) => wide / g <= 14) ?? 200, text = wide / 70;
const marks = (from, to) => Array.from({ length: Math.floor(to / gap) - Math.ceil(from / gap) + 1 }, (_, i) => (Math.ceil(from / gap) + i) * gap);
const grid = [
  ...marks(x0, x1).map((x) => `<path d="M${x} ${y0}V${y1}"/><text x="${x + text / 5}" y="${y0 + text}">${x}</text>`),
  ...marks(y0, y1).map((y) => `<path d="M${x0} ${y}H${x1}"/><text x="${x0 + text / 5}" y="${y - text / 5}">${y}</text>`)
];
const drawn = paths.map((p) => {
  const d = 'M' + p.pts.map((q) => q.join(' ')).join('L') + (p.closed ? 'Z' : '');
  return p.fill ? `<path d="${d}" fill="#bbb" stroke="none"/>` : p.w > 2.5 ? '' : `<path d="${d}" fill="none" stroke="#111" stroke-width="${p.w}"/>`;
});
fs.writeFileSync(outFile, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Page ${page}</title><style>body{margin:0}</style>
<svg width="1200" viewBox="${x0} ${y0} ${wide} ${tall}">${drawn.join('')}<g stroke="#09f" stroke-width="${wide / 2500}" fill="#06c" font-size="${text}" font-family="sans-serif">${grid.join('').replaceAll('<text', '<text stroke="none"')}</g></svg></html>\n`);
console.log('Saved', outFile);
