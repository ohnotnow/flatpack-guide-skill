// Draws the stool's pretend manual, from sizes only this file knows. A real manual comes from extract.py.
//
//   node draw.mjs lines.json
//
// It is also a test of fit.mjs: the sizes it finds should come out as the ones below.
import fs from 'fs';
import { solids, corners, bounds, edgesAndFaces, turnAll, project, visibility, SLICES } from '../tools/geometry.mjs';
import * as model from './stool-model.mjs';

const real = {
  height: 41, width: 36, depthHalf: 13, sideThick: 1.8, archFoot: 8, archTop: 4, archHeight: 8,
  railUp: 24, railTall: 8, railThick: 1.8, seatThick: 2, seatOver: 2, seatHalf: 15
};
const cameras = {
  step3: [0.66, 0.36, 0, 420, 7, 320, 420],
  step4: [0.72, 0.33, 0, 420, 7, 860, 420],
  step5: [0.72, 0.33, 0, 420, 9, 650, 460]
};
const mid = real.railUp + real.railTall / 2, top = real.height + real.seatThick, y0 = real.sideThick / 2, y1 = real.width - y0;
const holes = {
  step3: [[mid, real.width, 0, 'y']],
  step4: [[mid, real.width, 0, 'y'], ...[y0, y1].flatMap((y) => [8, -8].map((z) => [real.height, y, z, 'x']))],
  step5: [[mid, real.width, 0, 'y'], ...[y0, y1].flatMap((y) => [8, -8].map((z) => [top, y, z, 'x']))]
};

const pages = [[], []];
const middle = bounds(model.boards(real, model.everything).flatMap((b) => solids(b)).flatMap(corners)).map(([a, b]) => (a + b) / 2);
for (const [name, view] of Object.entries(model.views)) {
  const place = (p) => turnAll(p.map((x, i) => x - middle[i]), model.stands[view.stand]);
  const onPage = (p) => project(cameras[name], p).map((n) => +n.toFixed(2));
  const draw = (pts, w, closed = false) => pages[view.page - 1].push({ w, pts, closed, fill: false, dash: false });
  const shapes = model.boards(real, view.shows).flatMap((b) => solids(b)).map(edgesAndFaces);
  const edges = shapes.flatMap((s) => s.edges).map((e) => e.map(place)), faces = shapes.flatMap((s) => s.faces).map((f) => f.map(place));
  visibility(cameras[name], { edges, faces }).forEach((seen, i) => {
    const [a, b] = edges[i], at = (t) => a.map((x, k) => x + (b[k] - x) * t);
    for (let from = 0; from < SLICES; from++) if (seen[from]) {
      let to = from;
      while (seen[to]) to++;
      draw([onPage(at(from / SLICES)), onPage(at(to / SLICES))], 0.75);
      from = to;
    }
  });
  for (const [x, y, z, faces] of holes[name]) {
    draw(Array.from({ length: 24 }, (_, i) => i / 12 * Math.PI).map((a) => {
      const u = 0.4 * Math.cos(a), v = 0.4 * Math.sin(a);
      return onPage(place(faces === 'x' ? [x, y + u, z + v] : [x + u, y, z + v]));
    }), 0.5, true);
  }
}
fs.writeFileSync(process.argv[2] ?? 'lines.json', JSON.stringify(pages));
console.log('Drew the stool. Real sizes:', real);
