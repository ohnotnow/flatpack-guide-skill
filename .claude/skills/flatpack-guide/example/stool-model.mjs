// A made-up stool, described roughly, as you would after looking through its manual.
// x: up from the floor. y: from the first side to the second. z: back to front, with 0 down the middle.

// The drawings only give proportions, so one size stays put while the others are found.
export const fixed = ['height'];
export const start = {
  height: 42, width: 32, depthHalf: 15, sideThick: 2.2,
  archFoot: 9, archTop: 5, archHeight: 9,
  railUp: 22, railTall: 10, railThick: 2.2,
  seatThick: 2.5, seatOver: 3, seatHalf: 16.5
};

// Labels from the product page, and what each one means here.
export const published = {
  Height: (s) => s.height + s.seatThick,
  Width: (s) => s.width + 2 * s.seatOver,
  Depth: (s) => 2 * s.seatHalf
};

export const stands = { upright: [['z', 90]], onEnd: [] };

export const everything = ['firstSide', 'secondSide', 'rail', 'seat'];
export const views = {
  step3: { page: 1, box: [60, 60, 560, 760], stand: 'onEnd', shows: ['firstSide', 'secondSide', 'rail'] },
  step4: { page: 1, box: [600, 60, 1140, 760], stand: 'upright', shows: ['firstSide', 'secondSide', 'rail'] },
  step5: { page: 2, box: [300, 60, 1000, 860], stand: 'upright', shows: everything }
};

// A side, seen from the end: a rectangle with an arch between two feet.
export function side(s) {
  const curve = Array.from({ length: 9 }, (_, i) => i / 8 * Math.PI / 2)
    .map((a) => [s.archHeight * Math.sin(a), s.archFoot - (s.archFoot - s.archTop) * (1 - Math.cos(a))]);
  return [[0, s.depthHalf], [s.height, s.depthHalf], [s.height, -s.depthHalf], [0, -s.depthHalf],
    ...curve.map(([x, z]) => [x, -z]), ...curve.reverse()];
}

export function boards(s, shows) {
  const inner = [s.sideThick, s.width - s.sideThick], half = s.railThick / 2;
  const all = {
    firstSide: { outline: side(s), span: [0, s.sideThick], smooth: true },
    secondSide: { outline: side(s), span: [inner[1], s.width], smooth: true },
    rail: { from: [s.railUp, inner[0], -half], to: [s.railUp + s.railTall, inner[1], half] },
    seat: { from: [s.height, -s.seatOver, -s.seatHalf], to: [s.height + s.seatThick, s.width + s.seatOver, s.seatHalf] }
  };
  return shows.map((name) => all[name]);
}
