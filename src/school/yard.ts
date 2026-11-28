/**
 * The playground, laid out in metres: +x east, +z south, the school along the
 * north edge with its doors facing the yard. Everything here is plain data and
 * arithmetic, so where things stand and what stops you are both tested without
 * a scene.
 */

export const YARD = { x0: -70, x1: 70, z0: -48, z1: 52 };

/** The school: one long block whose south face is the yard's north edge. */
export const SCHOOL = { x0: -34, x1: 34, z0: -66, z1: -48, height: 9 };
export const DOORS = { x: 0, z: SCHOOL.z1, half: 2.2 };

/** `h` is how tall it stands: a ball flying higher sails over it. */
export interface Circle {
  x: number;
  z: number;
  r: number;
  h?: number;
}
export interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  h?: number;
}

export const SANDPIT = { x: 36, z: 18, r: 5.5 };
export const SLIDE = { x: -22, z: 2, yaw: Math.PI / 2 };
export const CLIMBER = { x: -38, z: 20, w: 7, d: 5 };
export const SWINGS = { x: 18, z: -22, w: 9 };
export const ROUNDABOUT = { x: 0, z: 22, r: 2.4 };
export const SEESAW = { x: -10, z: 36 };
export const COURT = { x: 46, z: -24, w: 18, d: 14 };
export const GOALS = [
  { x: -14, z: 50 },
  { x: 14, z: 50 },
];
export const BENCHES = [
  { x: 28, z: 10, yaw: 0 },
  { x: -8, z: -36, yaw: 0 },
  { x: 8, z: -36, yaw: 0 },
  { x: -50, z: -10, yaw: Math.PI / 2 },
];
export const BINS = [
  { x: -30, z: -45 },
  { x: 30, z: -45 },
  { x: -62, z: 46 },
];
export const TREES: readonly Circle[] = [
  { x: -64, z: -40, r: 1.3 },
  { x: -64, z: -18, r: 1.1 },
  { x: -64, z: 6, r: 1.4 },
  { x: -64, z: 30, r: 1.2 },
  { x: -50, z: 47, r: 1.3 },
  { x: -32, z: 46, r: 1.1 },
  { x: 32, z: 46, r: 1.2 },
  { x: 52, z: 47, r: 1.4 },
  { x: 64, z: 30, r: 1.1 },
  { x: 64, z: 4, r: 1.3 },
  { x: 64, z: -40, r: 1.2 },
  { x: -46, z: -38, r: 1.0 },
];

/** Where the story's people stand. */
export const START = { x: 0, z: -40, yaw: 0 };
export const TEACHER = { x: -4, z: -45.5 };
export const SPADE_KID = { x: 28, z: 11.4 };
/** Lily's ball, kicked over to the far corner behind the trees. */
export const LOST_BALL = { x: -60, z: 44 };
export const BULLY_HOME = { x: -30, z: 12 };

/** The dodgeballs, scattered across the middle of the yard. */
export const BALL_SPOTS = [
  { x: -6, z: 8 },
  { x: 8, z: 6 },
  { x: -16, z: 18 },
  { x: 14, z: 30 },
  { x: -2, z: -6 },
  { x: 24, z: 0 },
  { x: -28, z: 30 },
  { x: 4, z: 40 },
];

/** Round things you bump into: trees, the roundabout, the slide's ladder and the swings' legs. */
export function circles(): Circle[] {
  return [
    ...TREES.map((t) => ({ ...t, h: 7 })),
    { x: ROUNDABOUT.x, z: ROUNDABOUT.z, r: ROUNDABOUT.r, h: 0.8 },
    ...BINS.map((b) => ({ ...b, r: 0.5, h: 1.1 })),
    { x: SLIDE.x - 1.6, z: SLIDE.z, r: 0.9, h: 2.6 },
    { x: SWINGS.x - SWINGS.w / 2, z: SWINGS.z, r: 0.35, h: 3 },
    { x: SWINGS.x + SWINGS.w / 2, z: SWINGS.z, r: 0.35, h: 3 },
    { x: COURT.x + COURT.w / 2 - 1, z: COURT.z, r: 0.35, h: 3.5 },
    ...GOALS.flatMap((g) => [
      { x: g.x - 3, z: g.z, r: 0.2, h: 2.2 },
      { x: g.x + 3, z: g.z, r: 0.2, h: 2.2 },
    ]),
  ];
}

/** Square things: the school (doors shut or open), the climbing frame, the slide's run, the benches. */
export function boxes(doorsOpen: boolean): Box[] {
  const out: Box[] = [
    { x0: SCHOOL.x0, z0: SCHOOL.z0, x1: DOORS.x - DOORS.half, z1: SCHOOL.z1, h: SCHOOL.height },
    { x0: DOORS.x + DOORS.half, z0: SCHOOL.z0, x1: SCHOOL.x1, z1: SCHOOL.z1, h: SCHOOL.height },
    { x0: CLIMBER.x - CLIMBER.w / 2, z0: CLIMBER.z - CLIMBER.d / 2, x1: CLIMBER.x + CLIMBER.w / 2, z1: CLIMBER.z + CLIMBER.d / 2, h: 2.6 },
    { x0: SLIDE.x - 1, z0: SLIDE.z - 0.6, x1: SLIDE.x + 3.6, z1: SLIDE.z + 0.6, h: 1.6 },
    { x0: SEESAW.x - 2.6, z0: SEESAW.z - 0.25, x1: SEESAW.x + 2.6, z1: SEESAW.z + 0.25, h: 0.7 },
    ...BENCHES.map((b) => {
      const across = Math.abs(Math.sin(b.yaw)) > 0.5;
      return across
        ? { x0: b.x - 0.4, z0: b.z - 1.1, x1: b.x + 0.4, z1: b.z + 1.1, h: 0.9 }
        : { x0: b.x - 1.1, z0: b.z - 0.4, x1: b.x + 1.1, z1: b.z + 0.4, h: 0.9 };
    }),
  ];
  // Shut, the doorway is wall; open, a step inside is all you get until the inside is built.
  out.push(doorsOpen ? { x0: DOORS.x - DOORS.half, z0: SCHOOL.z0, x1: DOORS.x + DOORS.half, z1: SCHOOL.z1 - 1.5 } : { x0: DOORS.x - DOORS.half, z0: SCHOOL.z0, x1: DOORS.x + DOORS.half, z1: SCHOOL.z1 });
  return out;
}

export interface Yard {
  circles: Circle[];
  boxes: Box[];
}

export function layoutYard(doorsOpen = false): Yard {
  return { circles: circles(), boxes: boxes(doorsOpen) };
}

/** Push a body of radius `r` out of everything solid and back inside the fence. */
export function pushOut(yard: Yard, x: number, z: number, r: number): { x: number; z: number } {
  let px = Math.min(YARD.x1 - r, Math.max(YARD.x0 + r, x));
  // The fence and the school's front wall; only the doorway lets a body further north, and the boxes say how far.
  const doorway = Math.abs(px - DOORS.x) < DOORS.half - r;
  let pz = Math.min(YARD.z1 - r, Math.max(doorway ? SCHOOL.z0 : YARD.z0 + r, z));
  for (const c of yard.circles) {
    const dx = px - c.x;
    const dz = pz - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + r;
    if (d < min) {
      if (d < 1e-6) {
        px = c.x + min;
      } else {
        px = c.x + (dx / d) * min;
        pz = c.z + (dz / d) * min;
      }
    }
  }
  for (const b of yard.boxes) {
    const cx = Math.min(b.x1, Math.max(b.x0, px));
    const cz = Math.min(b.z1, Math.max(b.z0, pz));
    const dx = px - cx;
    const dz = pz - cz;
    const d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-6) {
      px = cx + (dx / d) * r;
      pz = cz + (dz / d) * r;
    } else {
      // Inside the box: out by the nearest face.
      const out = [
        { d: px - b.x0, x: b.x0 - r, z: pz },
        { d: b.x1 - px, x: b.x1 + r, z: pz },
        { d: pz - b.z0, x: px, z: b.z0 - r },
        { d: b.z1 - pz, x: px, z: b.z1 + r },
      ].sort((a, b2) => a.d - b2.d)[0]!;
      px = out.x;
      pz = out.z;
    }
  }
  return { x: px, z: pz };
}

/** Whether a point at height `y` is inside something solid, for a ball in flight: it bounces off what it hits and sails over what it clears. */
export function solidAt(yard: Yard, x: number, z: number, r = 0.15, y = 0): boolean {
  // No ball ever leaves the yard, however high it goes.
  if (x < YARD.x0 + r || x > YARD.x1 - r || z > YARD.z1 - r || z < YARD.z0 + r) return true;
  if (yard.circles.some((c) => y < (c.h ?? 99) && Math.hypot(x - c.x, z - c.z) < c.r + r)) return true;
  return yard.boxes.some((b) => y < (b.h ?? 99) && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
}

export function inSandpit(x: number, z: number, reach = 0): boolean {
  return Math.hypot(x - SANDPIT.x, z - SANDPIT.z) < SANDPIT.r + reach;
}
