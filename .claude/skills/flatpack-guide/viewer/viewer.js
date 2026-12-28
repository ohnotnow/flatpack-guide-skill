import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

// ?guide=stool shows guides/stool.json. guides/list.json says which there are.
const guides = await (await fetch('guides/list.json')).json();
const query = new URLSearchParams(location.search);
const name = guides.some((g) => g.file === query.get('guide')) ? query.get('guide') : guides[0].file;
const guide = await (await fetch(`guides/${name}.json`)).json();
const $ = (id) => document.getElementById(id);
const vec = (a) => new THREE.Vector3(...a);
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const ease = (n) => n * n * (3 - 2 * n);
const progress = (t, start, end) => ease(clamp01((t - start) / (end - start)));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- scene ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(10, 1, 50, 5000);
const controls = new OrbitControls(camera, canvas);
const addLights = (to) => {
  to.add(new THREE.HemisphereLight(0xffffff, 0xc4ccd2, 2.6));
  const sun = new THREE.DirectionalLight(0xffffff, 0.9);
  sun.position.set(-0.4, 1, 0.8);
  to.add(sun);
};
addLights(scene);

const tones = { wood: 0xffffff, grey: 0xc3c7ca, metal: 0xaeb6bd, moving: 0xffd84d };
const wood = Object.fromEntries(Object.entries(tones).map(([k, color]) => [k,
  new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })]));
const ink = new LineMaterial({ color: 0x161616, linewidth: 2 });
const inkFill = new THREE.MeshBasicMaterial({ color: 0x161616, side: THREE.DoubleSide });

const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xd3d9dd }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// stage lifts the whole unit so it rests on the floor; turner tips it onto its end, upside down and so on.
const stage = new THREE.Group(), turner = new THREE.Group(), unit = new THREE.Group();
scene.add(stage.add(turner.add(unit)));

// ---------- wooden parts, straight from the JSON ----------
const axes = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const turnBy = (about, degrees) => new THREE.Quaternion()
  .setFromAxisAngle(axes[about] ?? vec(about).normalize(), THREE.MathUtils.degToRad(degrees));

// Outlines to draw. Curves are drawn plain, and the join inside a board made of two pieces (its seam) is left out.
// A ridge is a line along the crest of a curve, so rounded edges still show up.
function outlines(geometry, { smooth, seam, ridge = [], along = 'y', span, cut }) {
  const edges = new THREE.EdgesGeometry(geometry, smooth || cut ? 30 : 1), p = edges.attributes.position, keep = [];
  for (let i = 0; i < p.count; i += 2) {
    if (seam && [i, i + 1].every((j) => Math.abs(p.getComponent(j, 'xyz'.indexOf(seam[0])) - seam[1]) < 1e-3)) continue;
    keep.push(p.getX(i), p.getY(i), p.getZ(i), p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
  }
  for (const [a, b] of ridge) for (const t of span) keep.push(...{ x: [t, a, b], y: [a, t, b], z: [a, b, t] }[along]);
  return new LineSegments2(new LineSegmentsGeometry().setPositions(keep), ink);
}

function pieceGeometry(piece) {
  if (piece.outline) {
    const { outline, along = 'y', span: [start, end] } = piece, { x, y, z } = axes;
    const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
    for (const { at, radius } of piece.cut ?? []) shape.holes.push(new THREE.Path().absarc(...at, radius, 0, Math.PI * 2, true));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: end - start, bevelEnabled: false, curveSegments: 20 });
    if (along === 'x') return geometry.applyMatrix4(new THREE.Matrix4().makeBasis(y, z, x)).translate(start, 0, 0);
    if (along === 'z') return geometry.translate(0, 0, start);
    return geometry.applyMatrix4(new THREE.Matrix4().makeBasis(x, z, y.clone().negate())).translate(0, end, 0);
  }
  const from = vec(piece.from), to = vec(piece.to);
  const size = to.clone().sub(from), mid = from.add(to).multiplyScalar(0.5);
  return new THREE.BoxGeometry(...size).translate(...mid);
}

// skew: [["z", "x", -0.2, 45]] adds -0.2 * (x - 45) to z, so a piece can lean or slope. They happen in order.
// It belongs to the piece, so it moves with it and is mirrored with it.
function skewMatrix(skew, offset = [0, 0, 0], mirrorY) {
  const all = new THREE.Matrix4(), index = (axis) => 'xyz'.indexOf(axis);
  for (const [to, by, amount, from] of skew) {
    const m = new THREE.Matrix4();
    m.elements[index(to) + 4 * index(by)] = amount;
    m.elements[index(to) + 12] = -amount * from;
    all.premultiply(m);
  }
  const move = new THREE.Matrix4().makeTranslation(...offset);
  if (mirrorY) move.premultiply(new THREE.Matrix4().makeScale(1, -1, 1)).premultiply(new THREE.Matrix4().makeTranslation(0, mirrorY, 0));
  return all.premultiply(move).multiply(move.clone().invert());
}

// For a part that is the mirror image of another.
function mirror(geometry, mirrorY) {
  geometry.scale(1, -1, 1).translate(0, mirrorY, 0);
  const flat = geometry.index ? geometry.toNonIndexed() : geometry, p = flat.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(p, i + 1), b = new THREE.Vector3().fromBufferAttribute(p, i + 2);
    p.setXYZ(i + 1, ...b);
    p.setXYZ(i + 2, ...a);
  }
  flat.computeVertexNormals();
  return flat;
}

function holeDisc(hole, a, b, face) {
  const disc = new THREE.Mesh(new THREE.CircleGeometry(hole.radius ?? 0.55, 24), inkFill);
  if (hole.facing === 'x') { disc.rotation.y = Math.PI / 2; disc.position.set(face, a, b); }
  if (hole.facing === 'y') { disc.rotation.x = Math.PI / 2; disc.position.set(a, face, b); }
  if (hole.facing === 'z') disc.position.set(a, b, face);
  return disc;
}

const parts = {};
for (const item of guide.parts) {
  const source = item.group ? guide.groups[item.group] : item;
  const inner = new THREE.Group(), box = new THREE.Box3();
  for (const piece of source.pieces) {
    for (let i = 0; i < (piece.repeat ?? 1); i++) {
      let geometry = pieceGeometry(piece);
      if (i) geometry.translate(...piece.step.map((n) => n * i));
      if (item.offset) geometry.translate(...item.offset);
      if (item.mirrorY) geometry = mirror(geometry, item.mirrorY);
      geometry.computeBoundingBox();
      const drawn = [new THREE.Mesh(geometry, wood[piece.tone ?? 'wood']), outlines(geometry, piece)];
      if (piece.skew) for (const o of drawn) {
        o.matrixAutoUpdate = false;
        o.matrix.copy(skewMatrix(piece.skew, item.offset, item.mirrorY));
      }
      box.union(geometry.boundingBox.clone().applyMatrix4(drawn[0].matrix));
      inner.add(...drawn);
    }
  }
  // A hole marked cut is already a real opening in its piece.
  for (const hole of source.holes ?? []) if (!hole.cut) for (const [a, b] of hole.at) for (const face of hole.faces) {
    const disc = holeDisc(hole, a, b, face);
    if (item.offset) disc.position.add(vec(item.offset));
    if (item.mirrorY) disc.position.y = item.mirrorY - disc.position.y;
    inner.add(disc);
  }
  const pivot = box.getCenter(new THREE.Vector3());
  inner.position.copy(pivot).negate();
  const group = new THREE.Group();
  group.add(inner);
  unit.add(group);
  const corners = Array.from({ length: 8 }, (_, i) =>
    new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  parts[item.id] = { group, inner, pivot, corners };
}
// The whole unit turns about its middle.
new THREE.Box3().setFromPoints(Object.values(parts).flatMap((p) => p.corners)).getCenter(unit.position).negate();

// ---------- fittings ----------
// Each is drawn pointing down (-y), with its origin at the "spot" given in the JSON.
const cylinder = (r, top, bottom, sides = 28, rBottom = r) =>
  new THREE.CylinderGeometry(r, rBottom, top - bottom, sides).translate(0, (top + bottom) / 2, 0);
const slab = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// A shank from y = 0, then a thread between two depths, then a tip.
function threaded(shank, r, from, to, tip = to) {
  const thread = [];
  for (let y = from; y > to; y -= 0.14) thread.push([r, y], [r * 0.8, y - 0.07]);
  const profile = [[0, tip], ...thread.reverse(), [shank, from], [shank, 0]];
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 24);
}
const hexSocket = (top) => cylinder(0.27, top + 0.02, top - 0.05, 6);
const cross = (top, size) => [slab(size, 0.05, size * 0.25, 0, top), slab(size * 0.25, 0.05, size, 0, top)];

// Part of a ring round y, open towards -z, between two angles.
function curvedPlate(inner, outer, from, to, top, bottom) {
  const shape = new THREE.Shape(), front = Math.PI / 2;
  shape.absarc(0, 0, outer, front + from, front + to, false);
  shape.absarc(0, 0, inner, front + to, front + from, true);
  return new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false, curveSegments: 12 }).rotateX(Math.PI / 2).translate(0, top, 0);
}

const shapes = {
  dowel: ({ length = 4 }) => ({ body: [cylinder(0.42, length / 2, -length / 2, 14)], dark: [] }),
  // Origin: underside of the head.
  longScrew: () => ({ body: [threaded(0.27, 0.34, -3.7, -6.8, -7.2), cylinder(0.75, 0.25, 0)], dark: [hexSocket(0.25)] }),
  capBolt: ({ length = 9 }) => ({ body: [threaded(0.27, 0.32, 2.6 - length, -length), cylinder(0.5, 1, 0)], dark: [hexSocket(1)] }),
  crossBolt: ({ length = 1.2 }) => ({ body: [threaded(0.24, 0.3, -0.05, -length), cylinder(0.55, 0.22, 0)], dark: cross(0.22, 0.55) }),
  shortBolt: () => ({ body: [threaded(0.3, 0.32, -0.05, -0.9), cylinder(0.75, 0.25, 0)], dark: [hexSocket(0.25)] }),
  sleeve: () => ({ body: [cylinder(0.45, 0, -1.5), cylinder(0.75, 0.2, 0)], dark: [hexSocket(0.2)] }),
  shortScrew: () => ({ body: [threaded(0.15, 0.2, -0.05, -1.2, -1.5), cylinder(0.42, 0.25, 0)], dark: cross(0.25, 0.45) }),
  // Origin: top of the head, which ends up level with the wood.
  woodScrew: () => ({ body: [threaded(0.33, 0.38, -1.7, -4.7, -5), cylinder(0.5, 0.03, -0.35, 28, 0.33)], dark: [hexSocket(0.03)] }),
  flatScrew: () => ({ body: [threaded(0.27, 0.32, -0.4, -3), cylinder(0.6, 0.03, -0.4, 28, 0.27)], dark: [hexSocket(0.03)] }),
  // Origin: the threaded hole that runs across it.
  nut: () => ({
    body: [cylinder(0.55, 1.4, -0.6)],
    dark: [slab(1, 0.06, 0.16, 0, 1.4), new THREE.CylinderGeometry(0.33, 0.33, 1.12, 20).rotateZ(Math.PI / 2)]
  }),
  // Origin: the surface of the worktop.
  camBolt: () => ({
    body: [threaded(0.2, 0.34, -0.05, -1), cylinder(0.4, 0.15, 0), cylinder(0.27, 2.3, 0.15), cylinder(0.36, 2.45, 2.3), cylinder(0.18, 3, 2.45), cylinder(0.33, 3.4, 3)],
    dark: cross(3.4, 0.4)
  }),
  // Origin: its face. The arrow points along -x once it is locked, and +x (at the bolt) as it goes in.
  camLock: () => ({
    body: [cylinder(0.75, 0.03, -1.2)],
    dark: [...cross(0.03, 0.6), new THREE.CylinderGeometry(0.17, 0.17, 0.05, 3).rotateY(-Math.PI / 2).translate(-0.52, 0.03, 0)]
  }),
  // Origin: the middle of the round opening it sits in, whose size is `radius`. The open end goes in first.
  curvedWasher: ({ radius = 2 }) => ({
    body: [[-0.85, 0.85, 0, -0.85], [-0.85, -0.2, -0.85, -2], [0.2, 0.85, -0.85, -2]].map((part) => curvedPlate(radius - 0.38, radius - 0.02, ...part)),
    dark: []
  }),
  // Origin: the inside corner, as for bracket. Narrower, with a slot in the foot.
  slotBracket: () => ({
    body: [slab(2.6, 0.2, 3, 0, 0.1, -1.5), slab(2.6, 4, 0.2, 0, 2, -0.1)],
    dark: [cylinder(0.25, 0.22, 0.18).translate(0, 0, -1.6), slab(0.55, 1.8, 0.24, 0, 2.5, -0.1)]
  }),
  // Origin: the inside corner. One half lies against the upright, the other is the foot.
  bracket: () => ({
    body: [slab(4, 0.3, 4.5, 0, 0.15, -2.25), slab(4, 4.5, 0.3, 0, 2.25, -0.15)],
    dark: [cylinder(0.25, 0.32, 0.28).translate(0, 0, -2.4), cylinder(0.25, 0.02, -0.02).rotateX(Math.PI / 2).translate(0, 2.4, -0.31)]
  })
};

const fittings = Object.fromEntries(guide.fittings.map((f) => {
  const look = (extra) => new THREE.MeshLambertMaterial({ color: f.colour, transparent: true, side: THREE.DoubleSide, ...extra });
  return [f.id, { ...f, solid: look({}),
    // The part you could not really see, inside the wood: the manual uses dashed lines, this uses a faint tint.
    hidden: look({ opacity: 0.4, depthFunc: THREE.GreaterDepth, depthWrite: false }) }];
}));
const darkSolid = new THREE.MeshBasicMaterial({ color: 0x161616, transparent: true });
const darkHidden = new THREE.MeshBasicMaterial({ color: 0x161616, transparent: true, opacity: 0.55, depthFunc: THREE.GreaterDepth, depthWrite: false });

function makeFitting(id) {
  const group = new THREE.Group(), ghosts = new THREE.Group();
  const { body, dark } = shapes[fittings[id].shape](fittings[id]);
  const add = (geometry, solid, hidden, order) => {
    const mesh = new THREE.Mesh(geometry, solid), ghost = new THREE.Mesh(geometry, hidden);
    mesh.renderOrder = order + 1;
    ghost.renderOrder = order / 2;
    group.add(mesh);
    ghosts.add(ghost);
  };
  body.forEach((g) => add(g, fittings[id].solid, fittings[id].hidden, 1));
  dark.forEach((g) => add(g, darkSolid, darkHidden, 2));
  group.add(ghosts);
  return { group, ghosts };
}

function makeMarker(number, colour) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fillStyle = colour; g.fill();
  g.lineWidth = 8; g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = '#fff'; g.font = '800 78px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(number, 64, 69);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, sizeAttenuation: false }));
  sprite.renderOrder = 10;
  sprite.center.set(0.5, -0.25); // sit just above the fitting, whatever the zoom
  return sprite;
}

function aim(object, into, roll = 0) {
  const down = new THREE.Vector3(0, -1, 0);
  // Straight up needs its own rule, or three.js picks an axis for us and cam lock arrows end up backwards.
  if (into[1] > 0.99) object.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  else object.quaternion.setFromUnitVectors(down, vec(into));
  object.rotateY(THREE.MathUtils.degToRad(roll));
}

const placed = []; // every fitting, with the step that puts it in
guide.steps.forEach((step, stepIndex) => {
  const count = {};
  for (const fit of step.fit ?? []) for (const spot of fit.spots) {
    const outer = new THREE.Group();
    outer.position.copy(vec(spot));
    aim(outer, fit.into, fit.roll);
    const { group: body, ghosts } = makeFitting(fit.fitting);
    body.userData.fitting = fit.fitting;
    count[fit.fitting] = (count[fit.fitting] ?? 0) + 1;
    const marker = makeMarker(count[fit.fitting], fittings[fit.fitting].colour);
    outer.add(body, marker);
    parts[fit.on].inner.add(outer);
    placed.push({ stepIndex, fit, outer, body, ghosts, marker });
  }
  step.count = count;
});

// ---------- one moment in time ----------
let stepIndex = 0, t = 0, playing = false, chosen = null, viewName = 'whole', dirty = true;
const step = () => guide.steps[stepIndex];
const isMoving = (move) => move?.path.length > 1;

function along(path, time) {
  const next = path.findIndex((k) => k.t > time);
  if (next <= 0) return next === 0 ? path[0] : path.at(-1);
  const a = path[next - 1], b = path[next], n = progress(time, a.t, b.t);
  return {
    shift: vec(a.shift).lerp(vec(b.shift), n).toArray(),
    turn: THREE.MathUtils.lerp(a.turn ?? 0, b.turn ?? 0, n)
  };
}

function pose(time) {
  const s = step(), corner = new THREE.Vector3();

  turner.quaternion.identity();
  for (const [about, degrees] of guide.stands[s.stand].turns) turner.quaternion.premultiply(turnBy(about, degrees));
  // A tip ends at the step's stand, so before that, undo the part of the turn still to come.
  if (s.tip) turner.quaternion.premultiply(turnBy(s.tip.about, -s.tip.degrees * (1 - progress(time, s.tip.start, s.tip.end))));
  stage.position.y = 0;

  for (const [id, part] of Object.entries(parts)) {
    const move = s.moves?.find((m) => m.part === id);
    const { shift, turn = 0 } = move ? along(move.path, time) : { shift: [0, 0, 0] };
    // Boards still to be added wait out of sight until the unit has been tipped over.
    part.group.visible = s.show.includes(id) && !(s.tip && isMoving(move) && time < s.tip.end);
    part.group.position.copy(part.pivot).add(vec(shift));
    part.group.quaternion.copy(turnBy(move?.about ?? 'x', turn));
    for (const o of part.inner.children) {
      if (o.material === wood.wood || o.material === wood.moving) o.material = isMoving(move) ? wood.moving : wood.wood;
    }
  }

  // Rest whatever is not being carried on the floor.
  scene.updateMatrixWorld(true);
  let lowest = Infinity;
  for (const id of s.show) {
    if (isMoving(s.moves?.find((m) => m.part === id)) && s.show.length > 1) continue;
    for (const c of parts[id].corners) lowest = Math.min(lowest, corner.copy(c).applyMatrix4(parts[id].inner.matrixWorld).y);
  }
  stage.position.y = -lowest;

  for (const { stepIndex: from, fit, outer, body, ghosts, marker } of placed) {
    const now = from === stepIndex;
    // New fittings wait out of sight until the unit has been tipped over.
    outer.visible = now ? !s.tip || time >= s.tip.end : from < stepIndex;
    const n = now ? progress(time, fit.start, fit.end) : 1;
    body.position.y = (1 - n) * fit.distance;
    body.rotation.y = -n * (fit.spins ?? 0) * Math.PI * 2;
    if (fit.turn) body.rotation.y = now ? THREE.MathUtils.degToRad(fit.turnFrom) * (1 - progress(time, ...fit.turn)) : 0;
    ghosts.visible = now || Boolean(s.watch?.includes(guide.steps[from].number));
    marker.position.y = body.position.y + 0.5;
    // Number the fitting someone asked about, or failing that, whichever is going in at the moment.
    marker.visible = now && (chosen ? chosen === fit.fitting : time > fit.start - 0.12 && time < fit.end);
  }
  scene.updateMatrixWorld(true);
}

function show() {
  pose(t);
  const current = step().actions.findLastIndex((a) => t >= a.from);
  [...$('actions').children].forEach((li, i) => i === current ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current'));
  $('scrub').value = Math.round(t * 1000);
  dirty = true;
}

// ---------- camera ----------
// Everywhere anything goes during the step, so nothing leaves the picture part way through.
function sweep() {
  const points = [];
  for (let i = 0; i <= 12; i++) {
    pose(i / 12);
    for (const id of step().show) if (parts[id].group.visible) for (const c of parts[id].corners) points.push(c.clone().applyMatrix4(parts[id].inner.matrixWorld));
    for (const p of placed) if (p.stepIndex === stepIndex && p.outer.visible) points.push(p.body.getWorldPosition(new THREE.Vector3()));
  }
  return points;
}

function layFloor(points) {
  const box = new THREE.Box3().setFromPoints(points), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  floor.scale.set(size.x + 40, size.z + 40, 1);
  floor.position.set(mid.x, -0.3, mid.z);
}

function frameView() {
  const s = step(), close = viewName === 'close';
  const { yaw, pitch } = (close && s.closeView) || s.view;
  const a = THREE.MathUtils.degToRad(yaw), e = THREE.MathUtils.degToRad(pitch);
  const back = new THREE.Vector3(-Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  const up = back.clone().cross(right);
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.88;
  const target = new THREE.Vector3();
  let distance = 1200;

  const points = sweep();
  layFloor(points);
  if (close) {
    pose(1);
    target.copy(vec(s.close)).applyMatrix4(unit.matrixWorld);
    distance = (s.closeSize ?? 34) / 2 / (tan * Math.min(1, camera.aspect));
  } else {
    new THREE.Box3().setFromPoints(points).getCenter(target);
    // Perspective makes this circular, so go round a few times until it settles.
    for (let i = 0; i < 8; i++) {
      const xs = [], ys = [];
      for (const p of points) {
        const q = p.clone().sub(target), depth = distance - q.dot(back);
        xs.push(q.dot(right) / depth);
        ys.push(q.dot(up) / depth);
      }
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      target.addScaledVector(right, (x0 + x1) / 2 * distance).addScaledVector(up, (y0 + y1) / 2 * distance);
      distance *= Math.max((x1 - x0) / 2 / (tan * camera.aspect), (y1 - y0) / 2 / tan);
    }
  }
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(back, distance);
  controls.update();
  show();
}

function resize() {
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const size = (40 / h) * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  for (const { marker } of placed) marker.scale.setScalar(size);
  frameView();
}

// ---------- controls ----------
function setPlaying(on) {
  playing = on;
  $('play').textContent = on ? 'Pause' : t >= 1 ? 'Replay' : 'Play';
}

function setView(name) {
  viewName = name;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === name));
  // Up close there is nothing to see until the unit has finished being tipped over.
  if (name === 'close' && step().tip) t = Math.max(t, step().tip.end);
  frameView();
}

function button(text, onclick) {
  return Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick });
}

function showStep(index, { fitting = null, play = !calm } = {}) {
  stepIndex = index;
  chosen = fitting;
  const s = step(), last = guide.steps.length - 1;
  history.replaceState(null, '', `#${s.number}`);
  $('back').disabled = index === 0;
  $('next').disabled = index === last;
  $('jump').value = index;
  $('number').textContent = s.number;
  $('title').textContent = s.title;
  $('actions').replaceChildren(...s.actions.map((a) => Object.assign(document.createElement('li'), { textContent: a.text })));
  $('check').textContent = `Check: ${s.check}`;
  document.querySelectorAll('[data-fitting]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.fitting === fitting);
    const here = s.count[b.dataset.fitting];
    b.querySelector('.here').textContent = here ? `${here} here` : '';
    b.querySelector('.here').hidden = !here;
  });
  answer(fitting);
  // When someone asks about one fitting, start just before it moves.
  const fit = s.fit?.find((f) => f.fitting === fitting);
  t = fit ? Math.max(0, fit.start - 0.08) : 0;
  setView('whole');
  setPlaying(play);
}

function answer(id) {
  if (!id) {
    $('note').textContent = 'Tap the one in your hand.';
    $('uses').replaceChildren();
    return;
  }
  const f = fittings[id];
  const uses = guide.steps.flatMap((s, i) => s.count[id] ? [{ s, i, n: s.count[id] }] : []);
  $('note').textContent = uses.length > 1
    ? `${f.name}: ${f.inBox} in the box, used in ${uses.length} steps.`
    : `${f.name}: ${f.inBox} in the box, all used in step ${uses[0].s.number}.`;
  $('uses').replaceChildren(...uses.map(({ s, i, n }) => {
    const b = button(`Step ${s.number}: ${n}`, () => showStep(i, { fitting: id }));
    b.setAttribute('aria-pressed', i === stepIndex);
    return b;
  }));
}

// Stay on this step if it uses the fitting, otherwise go to the first one that does.
function chooseFitting(id) {
  const first = guide.steps.findIndex((s) => s.count[id]);
  showStep(step().count[id] ? stepIndex : first, { fitting: id });
}

function thumbnails() {
  const small = new THREE.Scene();
  addLights(small);
  const eye = new THREE.OrthographicCamera(-3.7, 3.7, 3.7, -3.7, 0.1, 100);
  eye.position.set(12, 14, 20);
  eye.lookAt(0, 0, 0);
  renderer.setPixelRatio(1);
  renderer.setSize(240, 240, false);
  return Object.fromEntries(guide.fittings.map(({ id }) => {
    const { group, ghosts } = makeFitting(id);
    ghosts.visible = false;
    group.rotation.y = Math.PI; // so the bracket shows its holes
    const box = new THREE.Box3().setFromObject(group), size = box.getSize(new THREE.Vector3());
    // Small things are drawn bigger than life next to the long screw, but still smaller than it.
    const scale = Math.min(Math.sqrt(7.4 / Math.max(...size)) * 0.98, 7.2 / size.length());
    group.scale.setScalar(scale);
    group.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale);
    small.add(group);
    renderer.render(small, eye);
    small.remove(group);
    return [id, canvas.toDataURL()];
  }));
}

document.title = `${guide.title}, step by step`;
$('guides').replaceChildren(...guides.map((g) => {
  const a = Object.assign(document.createElement('a'), { href: `?guide=${g.file}`, textContent: g.title });
  if (g.file === name) a.setAttribute('aria-current', 'page');
  return a;
}));
$('source').textContent = guide.manual
  ? `Worked out from the drawings in manual ${guide.manual}. Sizes are estimates. If this and the paper disagree, trust the paper.`
  : guide.about ?? '';
$('jump').append(...guide.steps.map((s, i) => new Option(`${s.number}. ${s.title}`, i)));
const pictures = thumbnails();
for (const f of guide.fittings) {
  const b = button('', () => chooseFitting(f.id));
  b.dataset.fitting = f.id;
  b.append(Object.assign(new Image(), { src: pictures[f.id], alt: '' }), f.name,
    Object.assign(document.createElement('span'), { textContent: f.id }),
    Object.assign(document.createElement('span'), { className: 'here' }));
  $('tray').append(b);
}

$('back').onclick = () => showStep(stepIndex - 1);
$('next').onclick = () => showStep(stepIndex + 1);
$('jump').onchange = (e) => showStep(Number(e.target.value));
$('play').onclick = () => { if (!playing && t >= 1) t = 0; setPlaying(!playing); };
$('scrub').oninput = (e) => { t = e.target.value / 1000; setPlaying(false); show(); };
document.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => setView(b.dataset.view); });
controls.addEventListener('change', () => { dirty = true; });

canvas.addEventListener('keydown', (e) => {
  const turn = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!turn) return;
  e.preventDefault();
  const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  s.theta += turn[0] * 0.12;
  s.phi += turn[1] * 0.12;
  s.makeSafe();
  camera.position.setFromSpherical(s).add(controls.target);
  controls.update();
});

// Tap a fitting in the drawing itself (a drag turns the view instead).
let down = null;
canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const box = canvas.getBoundingClientRect();
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2), camera);
  const hit = ray.intersectObjects(placed.filter((p) => p.stepIndex === stepIndex).map((p) => p.body))[0];
  if (hit) {
    let o = hit.object;
    while (!o.userData.fitting) o = o.parent;
    chooseFitting(o.userData.fitting);
  }
});

const fromAddress = () => Math.max(0, guide.steps.findIndex((s) => String(s.number) === location.hash.slice(1)));
addEventListener('hashchange', () => showStep(fromAddress()));
showStep(fromAddress());
new ResizeObserver(resize).observe(canvas);

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
  last = now;
  if (playing) {
    t = Math.min(1, t + seconds / step().seconds);
    show();
    if (t >= 1) setPlaying(false);
  }
  if (dirty) { dirty = false; renderer.render(scene, camera); }
});

// ?guide=stool&sheet shows every step at once, for checking a new guide.
if (query.has('sheet')) {
  renderer.setAnimationLoop(null);
  resize(); // or the pictures come out the size of the fitting thumbnails
  const sheet = document.createElement('div');
  sheet.className = 'sheet';
  for (const [i, s] of guide.steps.entries()) {
    showStep(i, { play: false });
    const middle = (fit) => (fit.start + fit.end) / 2;
    const moments = [['whole', s.tip ? (s.tip.start + s.tip.end) / 2 : 0.4], ['whole', 0.7], ['close', s.fit ? middle(s.fit[0]) : 0.8], ['whole', 1]];
    for (const [view, when] of moments) {
      setView(view);
      t = when;
      show();
      renderer.render(scene, camera);
      const figure = document.createElement('figure');
      figure.append(Object.assign(new Image(), { src: canvas.toDataURL(), alt: '' }),
        Object.assign(document.createElement('figcaption'), { textContent: `${s.number}. ${view}, at ${when.toFixed(2)}` }));
      sheet.append(figure);
    }
  }
  document.body.replaceChildren(sheet);
}

// For poking at from the console.
window.viewer = { THREE, guide, scene, camera, controls, parts, placed, renderer, pose, showStep,
  seek: (n) => { t = n; setPlaying(false); show(); renderer.render(scene, camera); } };
