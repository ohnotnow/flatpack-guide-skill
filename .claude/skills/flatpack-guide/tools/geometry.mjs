// Shapes, turns and cameras shared by the tools. See reference/guide-format.md for the piece format.

export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sum = (a) => a.reduce((x, y) => x + y, 0);

// ---------- slants ----------
// skew: [['z', 'x', -0.2, 45], ...] adds -0.2 * (x - 45) to z, so a piece can lean, slope or splay. They happen in order.
const at = { x: 0, y: 1, z: 2 };
const skewBy = (p, [to, by, amount, from], sign) => p.map((v, i) => i === at[to] ? v + sign * amount * (p[at[by]] - from) : v);
export const slant = (p, skew = []) => skew.reduce((q, s) => skewBy(q, s, 1), p);
export const unslant = (p, skew = []) => [...skew].reverse().reduce((q, s) => skewBy(q, s, -1), p);
// The same slant once its piece has been moved, or turned into its mirror image.
const moveSkew = (skew, offset, mirrorY) => skew?.map(([to, by, amount, from]) => {
  const start = from + offset[at[by]];
  if (mirrorY === undefined || to !== 'y' && by !== 'y') return [to, by, amount, start];
  return [to, by, -amount, by === 'y' ? mirrorY - start : start];
});

// ---------- pieces ----------
// An outline is drawn in the two directions it does not run along, in x, y, z order.
export const point = (along, [a, b], t) => along === 'x' ? [t, a, b] : along === 'y' ? [a, t, b] : [a, b, t];
export const flatten = (along, [x, y, z]) => along === 'x' ? [[y, z], x] : along === 'y' ? [[x, z], y] : [[x, y], z];

// Boxes and repeats become plain outlines, so everything else only has one kind of piece to deal with.
export function solids(piece, offset = [0, 0, 0], mirrorY) {
  let { along = 'y', outline, span } = piece;
  if (piece.from) {
    const [f, t] = [piece.from, piece.to];
    outline = [[f[0], f[2]], [t[0], f[2]], [t[0], t[2]], [f[0], t[2]]];
    span = [f[1], t[1]];
    along = 'y';
  }
  return Array.from({ length: piece.repeat ?? 1 }, (_, i) => {
    const [[da, db], dt] = flatten(along, offset.map((o, k) => o + i * (piece.step?.[k] ?? 0)));
    const out = { along, outline: outline.map(([a, b]) => [a + da, b + db]), span: span.map((s) => s + dt), smooth: piece.smooth, skew: moveSkew(piece.skew, offset, mirrorY) };
    if (mirrorY === undefined) return out;
    if (along === 'y') out.span = out.span.map((y) => mirrorY - y).reverse();
    if (along === 'x') out.outline = out.outline.map(([y, z]) => [mirrorY - y, z]);
    if (along === 'z') out.outline = out.outline.map(([x, y]) => [x, mirrorY - y]);
    return out;
  });
}

export function bounds(points) {
  return [0, 1, 2].map((k) => [Math.min(...points.map((p) => p[k])), Math.max(...points.map((p) => p[k]))]);
}
export const corners = ({ along, outline, span, skew }) => outline.flatMap((p) => span.map((t) => slant(point(along, p, t), skew)));

// How far the outline turns at each corner, in degrees.
function bend(outline, i) {
  const n = outline.length, [p, q, r] = [outline[(i + n - 1) % n], outline[i], outline[(i + 1) % n]];
  const a = Math.atan2(q[1] - p[1], q[0] - p[0]), b = Math.atan2(r[1] - q[1], r[0] - q[0]);
  const turned = Math.abs(a - b) * 180 / Math.PI;
  return Math.min(turned, 360 - turned);
}

// smooth: true leaves out the lines a gentle curve would not show. A list names corners to leave out instead.
// `curved` says which edges are only a short straight bit of a curve.
export function edgesAndFaces({ along, outline, span: [t0, t1], smooth, skew }) {
  const edges = [], faces = [], curved = [];
  const gentle = (i) => Array.isArray(smooth) ? smooth.includes(i) : Boolean(smooth) && bend(outline, i) < 30;
  outline.forEach((p, i) => {
    const next = (i + 1) % outline.length, q = outline[next];
    if (!gentle(i)) { edges.push([point(along, p, t0), point(along, p, t1)]); curved.push(false); }
    for (const t of [t0, t1]) { edges.push([point(along, p, t), point(along, q, t)]); curved.push(gentle(i) && gentle(next)); }
    faces.push([point(along, p, t0), point(along, q, t0), point(along, q, t1), point(along, p, t1)]);
  });
  for (const t of [t0, t1]) faces.push(outline.map((p) => point(along, p, t)));
  const slanted = (lists) => lists.map((list) => list.map((p) => slant(p, skew)));
  return { edges: slanted(edges), faces: slanted(faces), curved };
}

export function insideOutline(outline, [a, b]) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [p, q] = [outline[i], outline[j]];
    if ((p[1] > b) !== (q[1] > b) && a < (q[0] - p[0]) * (b - p[1]) / (q[1] - p[1]) + p[0]) inside = !inside;
  }
  return inside;
}

// ---------- turns ----------
const unit = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export function turn(p, about, degrees) {
  const from = unit[about] ?? about, l = Math.hypot(...from), k = from.map((x) => x / l);
  const a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), side = cross(k, p), d = dot(k, p) * (1 - c);
  return p.map((x, i) => x * c + side[i] * s + k[i] * d);
}
// Turns happen one after another, each about a fixed direction in the room.
export const turnAll = (p, turns) => turns.reduce((q, [about, degrees]) => turn(q, about, degrees), p);
export const turnBack = (p, turns) => [...turns].reverse().reduce((q, [about, degrees]) => turn(q, about, -degrees), p);

// ---------- camera: yaw, pitch, roll, distance, scale, centre x, centre y ----------
export function axes([yaw, pitch]) {
  const right = [Math.cos(yaw), 0, Math.sin(yaw)];
  const back = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  return { right, back, up: cross(back, right) };
}
export function project(c, p) {
  const { right, back, up } = axes(c), [, , roll, distance, scale, cx, cy] = c;
  const k = scale / (1 - dot(back, p) / distance), x = dot(right, p) * k, y = -dot(up, p) * k;
  return [cx + x * Math.cos(roll) - y * Math.sin(roll), cy + x * Math.sin(roll) + y * Math.cos(roll)];
}

// ---------- what can be seen ----------
const plane = (face) => {
  const n = face.reduce((s, p, i) => { const c = cross(p, face[(i + 1) % face.length]); return s.map((x, j) => x + c[j]); }, [0, 0, 0]);
  const flat = [0, 1, 2].sort((i, j) => Math.abs(n[j]) - Math.abs(n[i]))[0], [u, v] = [0, 1, 2].filter((i) => i !== flat);
  return { n, offset: dot(n, face[0]), u, v, outline: face.map((p) => [p[u], p[v]]) };
};
// How far along the ray (as a fraction of its length) it meets the face, or null.
function meets({ n, offset, u, v, outline }, from, ray) {
  const slope = dot(n, ray);
  if (Math.abs(slope) < 1e-9) return null;
  const s = (offset - dot(n, from)) / slope;
  return insideOutline(outline, [from[u] + ray[u] * s, from[v] + ray[v] * s]) ? s : null;
}
export const SLICES = 10;
// For each edge, which tenths of it the camera can see.
export function visibility(c, { edges, faces }) {
  const eye = axes(c).back.map((x) => x * c[3]), planes = faces.map(plane);
  return edges.map(([a, b]) => Array.from({ length: SLICES }, (_, i) => {
    const p = a.map((x, k) => x + (b[k] - x) * (i + 0.5) / SLICES), toEye = sub(eye, p);
    return !planes.some((f) => { const s = meets(f, p, toEye); return s !== null && s > 8e-4 && s < 1; });
  }));
}
// The line of sight through a spot on the page: where the eye is, and which way it looks.
function sight(c, [px, py]) {
  const { right, back, up } = axes(c), [, , roll, distance, scale, cx, cy] = c;
  const x = (px - cx) * Math.cos(roll) + (py - cy) * Math.sin(roll), y = (py - cy) * Math.cos(roll) - (px - cx) * Math.sin(roll);
  const eye = back.map((b) => b * distance);
  return { eye, ray: sub(right.map((r, i) => (r * x - up[i] * y) / scale), eye) };
}
// The first thing the camera sees at a spot on the page.
export function firstHit(c, faces, spot) {
  const { eye, ray } = sight(c, spot);
  const hits = faces.map((f) => meets(plane(f), eye, ray)).filter((s) => s !== null && s > 0);
  return hits.length ? eye.map((e, i) => e + ray[i] * Math.min(...hits)) : null;
}

// ---------- reading measured.json ----------
// Where a spot on the page is on the furniture, if it is on the surface where `axis` has this value. For holes
// that hole() does not find: onFace(measured, 'step5', [612, 340], 'z', 42) for one on a surface facing the front.
export function onFace(measured, drawing, spot, axis, value) {
  const { eye, ray } = sight(measured.cameras[drawing], spot), turns = measured.turns[drawing], k = at[axis];
  const from = turnBack(eye, turns).map((v, i) => v + measured.middle[i]), way = turnBack(ray, turns), t = (value - from[k]) / way[k];
  return from.map((v, i) => +(v + way[i] * t).toFixed(2));
}
// Average every drawn hole within a few centimetres of a spot, over all the drawings that show it.
export function hole(measured, about, within = 1.5) {
  const found = Object.values(measured.holes).flat().filter((h) => h.at && Math.hypot(...sub(h.at, about)) < within).map((h) => h.at);
  if (!found.length) throw new Error(`No drawn hole within ${within} cm of ${about}`);
  return [0, 1, 2].map((k) => +(sum(found.map((p) => p[k])) / found.length).toFixed(2));
}
