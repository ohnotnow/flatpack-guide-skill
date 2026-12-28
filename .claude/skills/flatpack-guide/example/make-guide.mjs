// Turns the measured stool into a guide the viewer can play. Copy this as a starting point, and change the
// two import paths below to match where the copy is.
//
//   node make-guide.mjs measured.json stool.json
//
// Sizes and holes come from measured.json, never typed in, so measuring again updates everything.
import fs from 'fs';
import { hole } from '../tools/geometry.mjs';
import { side } from './stool-model.mjs';

const [measuredFile, outFile] = process.argv.slice(2);
const measured = JSON.parse(fs.readFileSync(measuredFile)), s = measured.size;
const n = (v) => +v.toFixed(2);

const inner = [n(s.sideThick), n(s.width - s.sideThick)], width = n(s.width), height = n(s.height), top = n(s.height + s.seatThick);
const railTop = n(s.railUp + s.railTall), half = n(s.railThick / 2);

// Holes the manual draws are measured. Look near where each should be.
const [screwX] = hole(measured, [s.railUp + s.railTall / 2, s.width, 0]);
const [, , screwZ] = hole(measured, [top, s.width - s.sideThick / 2, s.seatHalf / 2], 3);
const seatY = [n(s.sideThick / 2), n(s.width - s.sideThick / 2)];
// Nothing shows how far the dowels are from the edges of the rail, so this one is judged by eye.
const dowelX = [n(s.railUp + s.railTall * 0.2), n(railTop - s.railTall * 0.2)];

const sideHoles = (inside, outside) => [
  { for: 'screw into the rail', facing: 'y', at: [[screwX, 0]], faces: [inside, outside], radius: 0.4 },
  { for: 'dowels, inside face', facing: 'y', at: dowelX.map((x) => [x, 0]), faces: [inside], radius: 0.4 },
  { for: 'seat screws, top edge', facing: 'x', at: [screwZ, -screwZ].map((z) => [inside < outside ? seatY[1] : seatY[0], z]), faces: [height], radius: 0.25 }
];
const outline = side(s).map((p) => p.map(n));

const guide = {
  title: 'Example stool',
  about: 'A made-up stool, not a real product.',
  axes: 'Centimetres. x: up from the floor. y: from the first side to the second. z: back to front, 0 down the middle.',
  fittings: [
    { id: 'D30', name: 'Dowel', shape: 'dowel', length: 3, inBox: 4, colour: '#15803d' },
    { id: 'S50', name: 'Screw', shape: 'woodScrew', inBox: 6, colour: '#c2410c' }
  ],
  stands: {
    onEnd: { turns: [], means: 'lying on the first side' },
    upright: { turns: [['z', 90]], means: 'the right way up' }
  },
  parts: [
    { id: 'firstSide', name: 'first side', pieces: [{ name: 'side', outline, span: [0, inner[0]], smooth: true }], holes: sideHoles(inner[0], 0) },
    { id: 'secondSide', name: 'second side', pieces: [{ name: 'side', outline, span: [inner[1], width], smooth: true }], holes: sideHoles(inner[1], width) },
    { id: 'rail', name: 'rail', pieces: [{ name: 'rail', from: [n(s.railUp), inner[0], -half], to: [railTop, inner[1], half] }], holes: [
      { for: 'dowels, ends', facing: 'y', at: dowelX.map((x) => [x, 0]), faces: inner, radius: 0.4 },
      { for: 'screws, ends', facing: 'y', at: [[screwX, 0]], faces: inner, radius: 0.25 }] },
    { id: 'seat', name: 'seat', pieces: [{ name: 'seat', from: [height, n(-s.seatOver), n(-s.seatHalf)], to: [top, n(s.width + s.seatOver), n(s.seatHalf)] }], holes: [
      { for: 'screws, right through', facing: 'x', at: seatY.flatMap((y) => [[y, screwZ], [y, -screwZ]]), faces: [height, top], radius: 0.4 }] }
  ],
  steps: [
    { number: 1, title: 'Put four dowels in the rail', seconds: 5, stand: 'upright', show: ['rail'], view: { yaw: 40, pitch: 28 },
      close: [n(s.railUp + s.railTall / 2), inner[1], 0], closeSize: 22,
      actions: [{ from: 0, text: 'Take the rail.' }, { from: 0.2, text: 'Push two dowels into each end, about half way in.' }],
      check: 'Leave the small hole in the middle of each end empty. It is for a screw.',
      fit: [[inner[0], 1], [inner[1], -1]].map(([y, into]) => (
        { fitting: 'D30', on: 'rail', into: [0, into, 0], spots: dowelX.map((x) => [x, y, 0]), start: 0.25, end: 0.9, distance: 10 })) },
    { number: 2, title: 'Stand the rail on one side', seconds: 6, stand: 'onEnd', show: ['firstSide', 'rail'], watch: [1], view: { yaw: 37, pitch: 24 },
      close: [n(s.railUp + s.railTall / 2), inner[0], 0], closeSize: 24,
      actions: [{ from: 0, text: 'Lay one side flat, with its small holes facing up.' }, { from: 0.2, text: 'Lower the rail until both dowels are right in.' }],
      check: 'The rail sits nearer the top of the side than the feet.',
      moves: [{ part: 'rail', path: [{ t: 0.2, shift: [0, 20, 0] }, { t: 0.95, shift: [0, 0, 0] }] }] },
    { number: 3, title: 'Put the other side on top', seconds: 6, stand: 'onEnd', show: ['firstSide', 'rail', 'secondSide'], watch: [1], view: { yaw: 37, pitch: 21 },
      close: [n(s.railUp + s.railTall / 2), inner[1], 0], closeSize: 24,
      actions: [{ from: 0, text: 'Hold the other side above, with its feet pointing the same way.' }, { from: 0.2, text: 'Lower it on to the dowels.' }],
      check: 'Both sets of feet point the same way.',
      moves: [{ part: 'secondSide', path: [{ t: 0.2, shift: [0, 20, 0] }, { t: 0.95, shift: [0, 0, 0] }] }] },
    { number: 4, title: 'Stand it up and screw the sides on', seconds: 10, stand: 'upright', tip: { about: 'z', degrees: 90, start: 0.03, end: 0.4 },
      show: ['firstSide', 'rail', 'secondSide'], view: { yaw: 41, pitch: 19 }, close: [screwX, width, 0], closeSize: 22,
      actions: [{ from: 0, text: 'Turn it on to its feet.' }, { from: 0.42, text: 'Put a screw through each side, into the end of the rail, and tighten it.' }],
      check: 'There are no gaps between the rail and the sides.',
      fit: [['firstSide', 0, 1], ['secondSide', width, -1]].map(([on, y, into]) => (
        { fitting: 'S50', on, into: [0, into, 0], spots: [[screwX, y, 0]], start: 0.48, end: 0.95, distance: 12, spins: 7 })) },
    { number: 5, title: 'Fit the seat', seconds: 10, stand: 'upright', show: ['firstSide', 'rail', 'secondSide', 'seat'], view: { yaw: 41, pitch: 19 },
      close: [top, seatY[1], n(screwZ / 2)], closeSize: 28,
      actions: [{ from: 0, text: 'Lower the seat on to the sides.' }, { from: 0.45, text: 'Put a screw into each of the four holes and tighten it.' }],
      check: 'The seat sticks out by the same amount on every side.',
      moves: [{ part: 'seat', path: [{ t: 0.05, shift: [12, 0, 0] }, { t: 0.4, shift: [0, 0, 0] }] }],
      fit: [{ fitting: 'S50', on: 'seat', into: [-1, 0, 0], spots: seatY.flatMap((y) => [[top, y, screwZ], [top, y, -screwZ]]), start: 0.5, end: 0.95, distance: 12, spins: 7 }] }
  ]
};
// Keep short lists and path points on one line, so the file can be read and checked by a person.
const text = JSON.stringify(guide, null, 2)
  .replace(/\[\s+([^\[\]{}]*?)\s+\]/g, (_, inside) => `[${inside.replace(/\s*\n\s*/g, ' ')}]`)
  .replace(/\{\s+("t"[^{}]*?)\s+\}/g, (_, inside) => `{ ${inside.replace(/\s*\n\s*/g, ' ')} }`);
fs.writeFileSync(outFile, text + '\n');
console.log('Saved', outFile);
