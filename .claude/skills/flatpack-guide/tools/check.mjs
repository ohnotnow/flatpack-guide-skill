// Checks a guide for mistakes that are easy to make and hard to see.
//
//   node check.mjs guide.json
//
// - every fitting in the box is used, and no more
// - every fitting goes into a hole, and every hole gets a fitting
// - every peg fitted at the factory reaches a hole in another board
// - nothing passes through anything else while it moves
// - every name used is a name that exists, and times run in order
import fs from 'fs';
import { slant, unslant, solids, corners, bounds, insideOutline, flatten, point, turn, sub, dot } from './geometry.mjs';

const file = process.argv[2];
if (!file) { console.error('usage: node check.mjs guide.json'); process.exit(1); }
const guide = JSON.parse(fs.readFileSync(file)), problems = [];
const problem = (text) => problems.push(text);

// ---------- parts, holes and names ----------
const parts = {}, holes = [], factoryHoles = [], pegs = [];
for (const part of guide.parts) {
  const source = part.group ? guide.groups[part.group] : part;
  const place = (list) => list.flatMap((p) => solids(p, part.offset, part.mirrorY));
  const pieces = place(source.pieces.filter((p) => !p.factory));
  // Factory pegs end up inside another board on purpose, so they are checked by themselves.
  pegs.push(...place(source.pieces.filter((p) => p.factory)).map((s) => ({ part: part.id, box: bounds(corners(s)) })));
  parts[part.id] = { pieces, pivot: bounds(pieces.flatMap(corners)).map(([a, b]) => (a + b) / 2) };
  for (const h of source.holes ?? []) for (const at of h.at) for (const face of h.faces) {
    const p = point(h.facing, at, face).map((x, i) => x + (part.offset?.[i] ?? 0));
    if (part.mirrorY !== undefined) p[1] = part.mirrorY - p[1];
    (h.factory ? factoryHoles : holes).push({ part: part.id, for: h.for, facing: h.facing, p, used: false });
  }
}
const fittings = Object.fromEntries(guide.fittings.map((f) => [f.id, f]));
const known = (id, where) => { if (!parts[id]) problem(`${where}: there is no part called "${id}"`); return Boolean(parts[id]); };

const used = {};
for (const step of guide.steps) {
  const where = `Step ${step.number}`;
  step.show.forEach((id) => known(id, where));
  if (!guide.stands[step.stand]) problem(`${where}: there is no stand called "${step.stand}"`);
  if (!step.close) problem(`${where}: no close-up position`);
  if (step.actions[0]?.from !== 0) problem(`${where}: the first action does not start at 0`);
  step.actions.forEach((a, i) => { if (i && a.from <= step.actions[i - 1].from) problem(`${where}: action ${i + 1} starts before the one above it`); });
  for (const move of step.moves ?? []) {
    known(move.part, where);
    if (!step.show.includes(move.part)) problem(`${where}: moves ${move.part}, which is not shown`);
    move.path.forEach((k, i) => { if (i && k.t <= move.path[i - 1].t) problem(`${where}: the path of ${move.part} goes back in time`); });
  }
  for (const fit of step.fit ?? []) {
    if (!fittings[fit.fitting]) { problem(`${where}: there is no fitting called "${fit.fitting}"`); continue; }
    if (known(fit.on, where) && !step.show.includes(fit.on)) problem(`${where}: puts ${fit.fitting} on ${fit.on}, which is not shown`);
    if (step.tip && fit.start < step.tip.end) problem(`${where}: ${fit.fitting} starts before the furniture has finished turning`);
    used[fit.fitting] = (used[fit.fitting] ?? 0) + fit.spots.length;
    if (fit.noHole) continue; // brackets, and screws that go through them
    for (const spot of fit.spots) {
      const near = holes.filter((h) => {
        const gap = sub(h.p, spot), along = dot(gap, fit.into);
        return Math.hypot(...gap.map((g, i) => g - fit.into[i] * along)) < 0.8 && along > -4 && along < 8;
      });
      near.forEach((h) => { h.used = true; });
      if (!near.length) problem(`${where}: ${fittings[fit.fitting].name} at ${spot} does not line up with any hole`);
    }
  }
}
for (const f of guide.fittings) if ((used[f.id] ?? 0) !== f.inBox) problem(`${f.name} (${f.id}): ${f.inBox} in the box, but ${used[f.id] ?? 0} used`);
for (const h of holes.filter((x) => !x.used)) problem(`Empty hole in ${h.part} at ${h.p.map((x) => +x.toFixed(1))} (${h.for})`);
const reaches = (peg, h) => peg.part !== h.part && peg.box.every(([lo, hi], i) => h.p[i] > lo - 0.1 && h.p[i] < hi + 0.1);
for (const h of factoryHoles) if (!pegs.some((peg) => reaches(peg, h))) problem(`No factory peg reaches the hole in ${h.part} at ${h.p.map((x) => +x.toFixed(1))}`);
for (const peg of pegs) if (!factoryHoles.some((h) => reaches(peg, h))) problem(`A factory peg on ${peg.part} misses its hole`);

// ---------- collisions ----------
const MARGIN = 0.25; // boards that touch are fine
function nearEdge(outline, [a, b]) {
  return outline.some((p, i) => {
    const q = outline[(i + 1) % outline.length], d = [q[0] - p[0], q[1] - p[1]], l = d[0] ** 2 + d[1] ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((a - p[0]) * d[0] + (b - p[1]) * d[1]) / l));
    return Math.hypot(a - p[0] - d[0] * t, b - p[1] - d[1] * t) < MARGIN;
  });
}
function wellInside({ along, outline, span, skew }, p) {
  const [flat, t] = flatten(along, unslant(p, skew));
  return t > span[0] + MARGIN && t < span[1] - MARGIN && insideOutline(outline, flat) && !nearEdge(outline, flat);
}
// Points spread through a piece, close enough together not to miss a thin board.
function sample(piece) {
  const box = bounds(corners({ ...piece, skew: undefined })), points = [];
  const marks = box.map(([a, b]) => { const n = Math.max(2, Math.min(24, Math.ceil((b - a) / 2))); return Array.from({ length: n }, (_, i) => a + 0.05 + (b - a - 0.1) * i / (n - 1)); });
  for (const x of marks[0]) for (const y of marks[1]) for (const z of marks[2]) {
    const [flat] = flatten(piece.along, [x, y, z]);
    if (insideOutline(piece.outline, flat)) points.push(slant([x, y, z], piece.skew));
  }
  return points;
}
const ease = (x) => x * x * (3 - 2 * x);
function poseAt(path, t) {
  const next = path.findIndex((k) => k.t > t);
  if (next <= 0) return next === 0 ? path[0] : path.at(-1);
  const [a, b] = [path[next - 1], path[next]], x = ease((t - a.t) / (b.t - a.t)), mix = (p, q) => p + (q - p) * x;
  return { shift: a.shift.map((v, i) => mix(v, b.shift[i])), turn: mix(a.turn ?? 0, b.turn ?? 0) };
}
const samples = Object.fromEntries(Object.entries(parts).map(([id, p]) => [id, p.pieces.flatMap(sample)]));
for (const step of guide.steps) {
  const moves = Object.fromEntries((step.moves ?? []).map((m) => [m.part, m])), moving = (id) => moves[id]?.path.length > 1;
  // Where a point of a part is at this moment, and the reverse.
  const mover = (id, t) => {
    const m = moves[id], { shift, turn: degrees = 0 } = m ? poseAt(m.path, t) : { shift: [0, 0, 0] }, { pivot } = parts[id];
    return {
      out: (p) => turn(sub(p, pivot), m?.about ?? 'x', degrees).map((x, i) => x + pivot[i] + shift[i]),
      back: (p) => turn(p.map((x, i) => x - pivot[i] - shift[i]), m?.about ?? 'x', -degrees).map((x, i) => x + pivot[i])
    };
  };
  const seen = step.show.filter((id) => parts[id]), hit = new Map();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, at = Object.fromEntries(seen.map((id) => [id, mover(id, t)]));
    for (const a of seen) for (const b of seen) {
      if (a === b || !(moving(a) || moving(b)) && i > 0 || hit.has([a, b].sort().join())) continue;
      if (samples[a].some((p) => { const q = at[b].back(at[a].out(p)); return parts[b].pieces.some((piece) => wellInside(piece, q)); })) hit.set([a, b].sort().join(), t);
    }
  }
  for (const [pair, t] of hit) problem(`Step ${step.number}: ${pair.replace(',', ' and ')} are in the same place at ${t.toFixed(2)}`);
}

if (problems.length) {
  console.log(`${problems.length} to look at:\n` + problems.map((p) => `- ${p}`).join('\n'));
  process.exit(1);
}
console.log(`All good: ${guide.steps.length} steps, ${Object.values(used).reduce((a, b) => a + b, 0)} fittings, ${holes.length} holes${pegs.length ? `, ${pegs.length} factory pegs` : ''}.`);
