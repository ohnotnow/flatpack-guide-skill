// Measures a piece of furniture from the line drawings in its manual.
//
//   python3 -I extract.py manual.pdf lines.json
//   node fit.mjs model.mjs lines.json measured.json [product.page.json]
//
// The model says which boards there are and how they join, with sizes guessed by eye, and which drawings
// show them (see reference/model-format.md). This finds the camera for each drawing and the real sizes by
// lining the model's visible edges up with the drawn lines. It then puts every hole drawn on the page on
// to the model. It also writes measured.overlay.html, with the model drawn over the manual. Look at it:
// a wrong answer can still get a fairly good score.
//
// The page file comes from product.py. With it, sizes come out in real centimetres, and an answer whose
// proportions disagree with the published measurements counts as worse.
//
// If measured.json is already there, this carries on from it, so a small change to the model only takes a moment.
// Delete it to start afresh.
//
// This keeps one processor core busy for up to a few minutes, so run one at a time.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { sum, axes, bounds, corners, solids, edgesAndFaces, turnAll, turnBack, project, visibility, firstHit, SLICES } from './geometry.mjs';

const [modelFile, linesFile, outFile, pageFile] = process.argv.slice(2);
if (!outFile) {
  console.error('usage: node fit.mjs model.mjs lines.json measured.json [product.page.json]');
  process.exit(1);
}
const model = await import(pathToFileURL(path.resolve(modelFile)));
const pages = JSON.parse(fs.readFileSync(linesFile));
const published = pageFile ? JSON.parse(fs.readFileSync(pageFile)).measurements : {};

// ---------- small maths ----------
function solveLinear(A, b) {
  const n = b.length;
  A = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    for (let j = i + 1; j < n; j++) {
      const f = A[j][i] / A[i][i];
      for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k];
    }
  }
  const x = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) x[i] = (A[i][n] - sum(x.map((v, k) => k > i ? A[i][k] * v : 0))) / A[i][i];
  return x;
}

// Levenberg-Marquardt least squares, working out slopes by nudging each number in turn.
function leastSquares(residuals, p, rounds) {
  let damping = 1e-2, r = residuals(p), cost = sum(r.map((x) => x * x));
  for (let round = 0; round < rounds; round++) {
    const J = p.map((v, i) => {
      const h = 1e-5 * (Math.abs(v) + 1), q = [...p];
      q[i] += h;
      return residuals(q).map((x, k) => (x - r[k]) / h);
    });
    const A = J.map((a) => J.map((b) => { let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; }));
    A.forEach((row, i) => { row[i] *= 1 + damping; });
    const step = solveLinear(A, J.map((a) => -sum(a.map((x, k) => x * r[k]))));
    const q = p.map((v, i) => v + step[i]), rq = residuals(q), cq = sum(rq.map((x) => x * x));
    if (cq < cost) { p = q; r = rq; cost = cq; damping /= 3; } else damping *= 4;
  }
  return p;
}

// ---------- the model as edges and faces ----------
// The furniture turns about its middle, which is also where the camera looks.
const middleOf = (size) => bounds(model.boards(size, model.everything).flatMap((b) => solids(b)).flatMap(corners)).map(([lo, hi]) => (lo + hi) / 2);
function placing(view, size) {
  const middle = middleOf(size), turns = model.stands[view.stand];
  return {
    place: (p) => turnAll(p.map((x, i) => x - middle[i]), turns),
    undo: (p) => turnBack(p, turns).map((x, i) => x + middle[i])
  };
}
function geometry(view, size) {
  const { place } = placing(view, size), edges = [], faces = [], curved = [];
  for (const solid of model.boards(size, view.shows).flatMap((b) => solids(b))) {
    const g = edgesAndFaces(solid);
    edges.push(...g.edges.map((e) => e.map(place)));
    faces.push(...g.faces.map((face) => face.map(place)));
    curved.push(...g.curved);
  }
  return { edges, faces, curved };
}

// ---------- the drawing ----------
// Drawn lines shorter than this are left out.
let shortest = 18;
const inside = ([x0, y0, x1, y1], [x, y]) => x > x0 && x < x1 && y > y0 && y < y1;
const direction = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { l, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; };
function drawnLines(view, least = shortest) {
  const lines = [];
  for (const p of pages[view.page - 1]) {
    if (p.fill || p.w > 2.2) continue; // wide strokes are white masks and arrows
    const pts = p.closed ? [...p.pts, p.pts[0]] : p.pts;
    for (let i = 1; i < pts.length; i++) {
      const { l, u } = direction(pts[i - 1], pts[i]);
      if (l >= least && inside(view.box, pts[i - 1]) && inside(view.box, pts[i])) lines.push({ a: pts[i - 1], b: pts[i], l, u });
    }
  }
  return lines;
}
const samples = ({ a, l, u }) => {
  const n = Math.max(2, Math.min(12, Math.round(l / 25)));
  return Array.from({ length: n }, (_, i) => ({ p: [a[0] + u[0] * l * (i + 0.5) / n, a[1] + u[1] * l * (i + 0.5) / n], u, w: Math.sqrt(l / n / 25) }));
};

// Pair drawn lines with visible model edges, and visible model edges with drawn lines.
// With `scoring`, the model's curves are compared with every scrap of line, as that is what drawn curves are made of.
// They are too short to pair up while solving, but leaving curves out of the score would let a wrong one through.
function match(view, c, size, reach, scoring = false) {
  const g = geometry(view, size), seen = visibility(c, g);
  const edges = g.edges.map(([a, b], id) => { const p = project(c, a); return { id, p, ...direction(p, project(c, b)), seen: seen[id] }; })
    .filter((e) => e.l > 3 && e.seen.some(Boolean));
  const pairs = [], distance = (p, a, u, l, spans) => {
    const dx = p[0] - a[0], dy = p[1] - a[1], along = dx * u[0] + dy * u[1];
    return { along, d: Math.abs(dy * u[0] - dx * u[1]) + Math.min(...spans.map(([from, to]) => Math.max(0, from * l - along, along - to * l))) };
  };
  const tally = { drawn: [0, 0], model: [0, 0], matched: 0 };
  const best = (p, u, candidates, spansOf) => {
    let found = null, least = reach;
    for (const e of candidates) {
      const angle = Math.abs(e.u[0] * u[0] + e.u[1] * u[1]);
      if (angle < 0.98) continue;
      const { d, along } = distance(p, e.p ?? e.a, e.u, e.l, spansOf(e));
      if (d + (1 - angle) * 250 < least) { least = d + (1 - angle) * 250; found = { e, along }; }
    }
    return { found, least };
  };
  const spans = new Map(edges.map((e) => [e, e.seen.flatMap((s, i) => s ? [[i / SLICES, (i + 1) / SLICES]] : [])]));
  for (const s of view.samples) {
    const { found, least } = best(s.p, s.u, edges, (e) => spans.get(e));
    tally.drawn[0] += s.w * least; tally.drawn[1] += s.w;
    if (found) { tally.matched++; pairs.push({ edge: found.e.id, p: s.p, w: s.w }); }
  }
  for (const e of edges) if (e.l >= shortest) for (const [from, to] of spans.get(e)) {
    const m = (from + to) / 2 * e.l, w = 0.6 * Math.sqrt(e.l / SLICES / 25);
    const { found, least } = best([e.p[0] + e.u[0] * m, e.p[1] + e.u[1] * m], e.u, scoring && g.curved[e.id] ? view.scraps : view.lines, () => [[0, 1]]);
    tally.model[0] += w * least; tally.model[1] += w;
    if (found) pairs.push({ edge: e.id, p: [found.e.a[0] + found.e.u[0] * found.along, found.e.a[1] + found.e.u[1] * found.along], w });
  }
  return { pairs, drawn: tally.drawn[0] / tally.drawn[1], model: tally.model[0] / tally.model[1], matched: tally.matched / view.samples.length };
}

// ---------- find each camera from scratch ----------
const extent = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; };
function likelyCameras(view, size) {
  const want = extent(view.lines.flatMap((s) => [s.a, s.b])), spots = geometry(view, size).edges.flat();
  const found = [];
  for (let yaw = 24; yaw <= 60; yaw += 4) for (let pitch = 6; pitch <= 34; pitch += 4) {
    const c = [yaw / 57.3, pitch / 57.3, 0, 500, 5, 0, 0], got = extent(spots.map((p) => project(c, p)));
    const grow = ((want[1] - want[0]) / (got[1] - got[0]) + (want[3] - want[2]) / (got[3] - got[2])) / 2;
    c[4] *= grow;
    c[5] = (want[0] + want[1] - grow * (got[0] + got[1])) / 2;
    c[6] = (want[2] + want[3] - grow * (got[2] + got[3])) / 2;
    const m = match(view, c, size, 30), score = m.drawn + m.model;
    found.push({ score, c });
  }
  return found.sort((a, b) => a.score - b.score).map((f) => f.c);
}
const findCamera = (view, size) => likelyCameras(view, size)[0];
// Rows of slats, or legs that look alike, can leave a camera one slat out. When the sizes are about right, solving for
// a camera alone is quick, so start from several likely ones, and the one it has, and keep whichever fits best.
function settleCamera(view, size) {
  const starts = [], apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.06;
  for (const c of likelyCameras(view, size)) if (starts.length < 12 && starts.every((s) => apart(s, c))) starts.push(c);
  let best = null;
  for (const c of [...(view.camera ? [view.camera] : []), ...starts]) for (const reach of [40, 12]) {
    view.camera = c;
    solve([view], size, reach, []);
    const off = misfit(view, size);
    if (!best || off < best.off) best = { off, c: view.camera };
  }
  view.camera = best.c;
}

// ---------- solve every camera and every size together ----------
// `from` is how far apart lines can be, in px, and still be paired at first. Start small if it is nearly right already.
function solve(views, start, from = 40, free = Object.keys(start).filter((k) => !model.fixed.includes(k))) {
  let size = { ...start };
  const n = views.length * 7;
  const steps = [...views.flatMap(() => [0.01, 0.01, 0.005, 50, 0.1, 2, 2]), ...free.map(() => 0.3)];
  for (const reach of [40, 30, 25, 20, 16, 12, 10, 8, 6, 5, 4, 4, 3, 3, 3].filter((r) => r <= from)) {
    const pairs = views.map((v) => match(v, v.camera, size, reach).pairs);
    const origin = [...views.flatMap((v) => v.camera), ...free.map((k) => size[k])];
    const unpack = (x) => ({ ...size, ...Object.fromEntries(free.map((k, i) => [k, x[n + i]])) });
    const moved = leastSquares((u) => {
      const x = u.map((q, i) => origin[i] + q * steps[i]), now = unpack(x), r = [];
      views.forEach((v, vi) => {
        const c = x.slice(vi * 7, vi * 7 + 7), { edges } = geometry(v, now), lines = new Map();
        for (const { edge, p, w } of pairs[vi]) {
          if (!lines.has(edge)) { const a = project(c, edges[edge][0]); lines.set(edge, { a, ...direction(a, project(c, edges[edge][1])) }); }
          const { a, u: d } = lines.get(edge), off = w * ((p[1] - a[1]) * d[0] - (p[0] - a[0]) * d[1]);
          r.push(off / Math.sqrt(1 + (off / 4) ** 2)); // one badly paired line should not drag everything
        }
        r.push(4 * c[2], (c[3] - 600) / 600);
      });
      // Sizes the drawings say nothing about stay near the first guess.
      u.forEach((q, i) => r.push(q * (i < n ? 0.02 : 0.04)));
      free.forEach((k, i) => r.push(0.3 * (x[n + i] - start[k])));
      return r;
    }, origin.map(() => 0), 5);
    const x = moved.map((q, i) => origin[i] + q * steps[i]);
    views.forEach((v, i) => { v.camera = x.slice(i * 7, i * 7 + 7); });
    size = unpack(x);
  }
  return size;
}

// ---------- put drawn holes on the model ----------
function onModel(view, size, px) {
  const p = firstHit(view.camera, geometry(view, size).faces, px);
  return p && placing(view, size).undo(p).map((v) => +v.toFixed(1));
}
// Small closed curves are holes and screw heads.
function drawnHoles(view) {
  return pages[view.page - 1].filter((p) => !p.fill && p.w < 0.8 && p.pts.length > 20).map((p) => extent(p.pts))
    .filter(([x0, x1, y0, y1]) => x1 - x0 > 1.5 && y1 - y0 > 1.5 && x1 - x0 < 14 && y1 - y0 < 14)
    .map(([x0, x1, y0, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2]).filter((p) => inside(view.box, p));
}

// ---------- compare with the published measurements ----------
// The biggest one sets the scale, as rounding to a whole centimetre matters least there. The rest are a check.
function compare(size) {
  const rows = Object.entries(model.published ?? {}).filter(([label]) => /^[\d.]+ cm$/.test(published[label] ?? ''))
    .map(([label, of]) => ({ label, published: parseFloat(published[label]), model: of(size) })).sort((a, b) => b.published - a.published);
  const scale = rows.length ? rows[0].published / rows[0].model : 1;
  for (const r of rows) { r.model *= scale; r.out = r.model / r.published - 1; }
  return { rows, scale, worst: Math.max(0, ...rows.map((r) => Math.abs(r.out))) };
}

const began = Date.now();
const readLines = () => { for (const v of views) { v.lines = drawnLines(v); v.samples = v.lines.flatMap(samples); } };
const views = Object.entries(model.views).map(([name, v]) => ({ name, ...v }));
readLines();
for (const v of views) v.scraps = drawnLines(v, 2);

// A solve can settle on the wrong answer, so try several starting guesses and keep the best.
// The first is the model's own, then wild variations on it, then small ones on the best so far.
let seed = 1;
const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647 * 2 - 1; };
const vary = (sizes, by) => Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, model.fixed.includes(k) ? v : v * (1 + by * random())]));
const onlyCameras = Object.keys(model.start).every((k) => model.fixed.includes(k));
const TRIES = onlyCameras ? 0 : Number(process.env.TRIES ?? 12);
const misfit = (v, sizes) => { const m = match(v, v.camera, sizes, 12, true); return m.drawn + m.model; };
let size, best = Infinity;
const cameras = new Map();
function consider(name, found) {
  const { worst, rows } = compare(found);
  // Up to 4% out is within what the drawings themselves disagree by. Beyond that it counts against the answer.
  const pixels = sum(views.map((v) => misfit(v, found))) / views.length, off = pixels + 50 * Math.max(0, worst - 0.04);
  console.log(`${name}: off by ${pixels.toFixed(2)} px${rows.length > 1 ? `, proportions out by up to ${(worst * 100).toFixed(1)}%` : ''}`);
  if (off < best) { best = off; size = found; views.forEach((v) => cameras.set(v, v.camera)); }
}

// Carry on from the last answer. A fixed size that has been changed in the model since then is taken from the model.
const last = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile)) : null;
if (last?.start && !onlyCameras) {
  const guess = Object.fromEntries(Object.entries(model.start).map(([k, v]) =>
    [k, k in last.size && !(model.fixed.includes(k) && last.start[k] !== v) ? last.size[k] : v]));
  for (const v of views) v.camera = last.cameras[v.name] ?? findCamera(v, guess);
  consider('carrying on', solve(views, guess, views.every((v) => last.cameras[v.name]) ? 12 : 40));
}
if (onlyCameras) {
  for (const v of views) { v.camera = last?.cameras[v.name] ?? v.camera; settleCamera(v, model.start); }
  consider('cameras only', model.start);
}
for (let i = 0; i < TRIES && best > 1.6; i++) {
  const guess = i === 0 ? model.start : i < TRIES / 2 ? vary(model.start, 0.25) : vary(size, 0.12);
  for (const v of views) v.camera = findCamera(v, guess);
  let found = solve(views, guess);
  // One drawing with its camera stuck spoils the rest. Now the sizes are better, find that camera again.
  for (let again = 0; again < 3; again++) {
    const errors = views.map((v) => misfit(v, found)), typical = [...errors].sort((a, b) => a - b)[Math.floor(views.length / 2)];
    const stuck = views.filter((_, j) => errors[j] > Math.max(1.8, typical * 1.5));
    if (!stuck.length) break;
    for (const v of stuck) settleCamera(v, found);
    found = solve(views, found);
  }
  consider(`try ${i + 1}`, found);
}
views.forEach((v) => { v.camera = cameras.get(v); });
// Short lines confuse the search, but once it is nearly right they are what pins down curves and small ends.
shortest = 12;
readLines();
size = solve(views, size);
shortest = 18;
readLines();
const { rows, scale } = compare(size);
size = Object.fromEntries(Object.entries(size).map(([k, v]) => [k, v * scale]));
views.forEach(({ camera }) => { camera[3] *= scale; camera[4] /= scale; }); // same picture, bigger world
if (rows.length) console.table(rows.map((r) => ({ measurement: r.label, 'published (cm)': r.published, 'measured (cm)': +r.model.toFixed(1), out: (r.out * 100).toFixed(1) + '%' })));
else console.log('No published measurements used, so sizes are only right relative to each other.');
const report = views.map((v) => {
  const m = match(v, v.camera, size, 12, true);
  return { drawing: v.name, lines: v.lines.length, matched: Math.round(m.matched * 100) + '%', 'drawn off by (px)': +m.drawn.toFixed(2), 'model off by (px)': +m.model.toFixed(2),
    yaw: +(v.camera[0] * 57.3).toFixed(1), pitch: +(v.camera[1] * 57.3).toFixed(1) };
});
console.table(report);
console.log('sizes', Object.fromEntries(Object.entries(size).map(([k, v]) => [k, +v.toFixed(2)])));
console.log('seconds', (Date.now() - began) / 1000);
const written = {
  size, start: model.start, score: +best.toFixed(2), report,
  cameras: Object.fromEntries(views.map((v) => [v.name, v.camera])),
  turns: Object.fromEntries(views.map((v) => [v.name, model.stands[v.stand]])),
  middle: middleOf(size),
  holes: Object.fromEntries(views.map((v) => [v.name, drawnHoles(v).map((px) => ({ px, at: onModel(v, size, px) }))]))
};
if (last?.score < best - 0.1) {
  const kept = outFile.replace(/(\.json)?$/, '.better.json');
  fs.renameSync(outFile, kept);
  console.log(`This is worse than last time (${best.toFixed(2)} against ${last.score}). The better one is kept as ${kept}`);
}
fs.writeFileSync(outFile, JSON.stringify(written, null, 1));

// ---------- the model over the manual ----------
const overlay = views.map((v) => {
  const [x0, y0, x1, y1] = v.box, g = geometry(v, size), seen = visibility(v.camera, g);
  const line = (pts, colour, width) => `<polyline fill="none" stroke="${colour}" stroke-width="${width}" points="${pts.map((p) => p.map((n) => n.toFixed(1)).join()).join(' ')}"/>`;
  const drawn = pages[v.page - 1].filter((p) => !p.fill && p.w < 2.5).map((p) => line(p.closed ? [...p.pts, p.pts[0]] : p.pts, '#e00', p.w * 1.4));
  const modelled = g.edges.flatMap(([a, b], i) => seen[i].flatMap((ok, j) => ok
    ? [line([j, j + 1].map((k) => project(v.camera, a.map((x, n) => x + (b[n] - x) * k / SLICES))), '#03c', 0.8)] : []));
  return `<figure><figcaption>${v.name}</figcaption><svg width="${(x1 - x0) * 1.5}" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}">${drawn.join('')}${modelled.join('')}</svg></figure>`;
});
const overlayFile = outFile.replace(/(\.json)?$/, '.overlay.html');
fs.writeFileSync(overlayFile, `<!doctype html><html lang="en"><meta charset="utf-8"><title>Model over manual</title><style>body{font:1.1rem sans-serif;display:flex;flex-wrap:wrap}svg{background:#fff}</style><p>Red: drawn in the manual. Blue: the model. Purple is a match.</p>${overlay.join('\n')}</html>\n`);
console.log(`Saved ${outFile}. Now look at ${overlayFile}`);
