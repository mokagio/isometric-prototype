import { pushOut, rng, type Circle, type Rect } from "../army/missions";

/**
 * The restaurant after closing: one fixed building, so a player learns where
 * to hide. North (-z) are the back rooms (the kitchen, the storeroom and the
 * toilets), then the service counter, the dining hall full of tables, and the
 * way out in the south wall. Collision is Red vs Blue's circles and rects;
 * the mascots find their way about on a one-metre grid worked out from them.
 */

/** How far the building reaches each way from its middle; the main hall stops at `MAIN_W`, and the play wing carries on east of it. */
export const HALF_W = 36;
export const MAIN_W = 20;
export const HALF_L = 14;
export const WALL_H = 3.2;
export const T = 0.3;
/** The soft-play area, and the ball pit in its corner. */
export const PLAY = { x0: 8, x1: 20, z0: 0, z1: 14 };
export const PIT = { x: 17, z: 11 };
/** The play wing through the dining hall's east end: a climbing tower, a big ball pit, a tube, a playhouse, a roundabout and a party table. */
export const WING = { x0: 20, x1: 36, z0: -6, z1: 14 };
export const TOWER = { x0: 24, x1: 28, z0: -3, z1: 1 };
export const BIG_PIT = { x0: 29, x1: 35, z0: 7, z1: 13 };
export const ROUNDABOUT = { x: 31.5, z: 2.5, r: 1.6 };

export type HideKind = "table" | "stall" | "cupboard" | "tunnel" | "ballpit" | "playhouse";

export interface HideSpot {
  kind: HideKind;
  /** Where you are while hidden. */
  x: number;
  z: number;
  /** Where you step in from, and back out to. */
  door: { x: number; z: number };
}

export type FoodKind = "burger" | "fries" | "nuggets" | "shake" | "hotdog" | "pizza";

export interface Restaurant {
  halfW: number;
  halfL: number;
  circles: Circle[];
  rects: Rect[];
  tables: Circle[];
  hides: HideSpot[];
  /** Every place food can be left out: on counters and tables. */
  foodSpots: Array<{ x: number; z: number; y: number }>;
  exit: Rect;
  start: { x: number; z: number; yaw: number };
  /** Where the mascots wait at the start, and walk between. */
  dens: Array<{ x: number; z: number }>;
  patrol: Array<{ x: number; z: number }>;
  lamps: Array<{ x: number; z: number }>;
}

const wall = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: Math.max(T, Math.abs(x1 - x0)), d: Math.max(T, Math.abs(z1 - z0)), h: WALL_H, kind: "wall" });

export function layoutRestaurant(): Restaurant {
  const rects: Rect[] = [];
  const back = -6;
  // The outside walls the building's edge does not give: the main hall's west and east walls, the east one open into the play wing, and the wing's north wall.
  rects.push(wall(-MAIN_W, -14, -MAIN_W, 14), wall(MAIN_W, -14, MAIN_W, 0), wall(WING.x0, WING.z0, WING.x1, WING.z0));
  // The wall between the back rooms and the front, with a doorway into each.
  rects.push(wall(-20, back, -9, back), wall(-6.5, back, -1.2, back), wall(1.2, back, 10.8, back), wall(13.2, back, 20, back));
  // The storeroom's side walls, and the toilets' two stalls.
  rects.push(wall(-4, -14, -4, back), wall(4, -14, 4, back));
  rects.push(wall(8, -14, 8, -10), wall(16, -14, 16, -10));
  // Kitchen counters along the back wall, and the grill in the middle.
  rects.push({ x: -12, z: -13.2, w: 15, d: 1.2, h: 1, kind: "crate" }, { x: -12, z: -9.5, w: 4, d: 1.4, h: 1, kind: "crate" });
  // Storeroom shelves.
  rects.push({ x: -3.2, z: -10, w: 1, d: 6, h: 2.2, kind: "crate" }, { x: 3.2, z: -10, w: 1, d: 6, h: 2.2, kind: "crate" });
  // The service counter, with a flap at its east end to walk through.
  rects.push({ x: -11.5, z: -3, w: 17, d: 1, h: 1.1, kind: "crate" });
  // The way out: shut until enough food is stolen.
  const exit: Rect = { x: 0, z: HALF_L - 0.15, w: 3, d: T, h: WALL_H, kind: "wall" };
  rects.push(exit);

  const tables: Circle[] = [];
  for (const x of [-14, -7]) for (const z of [2, 7, 11]) tables.push({ x, z, r: 1, h: 0.8, kind: "rock" });
  for (const z of [2, 7]) tables.push({ x: 0, z, r: 1, h: 0.8, kind: "rock" });

  // The soft-play area in the dining hall's east end, behind nets you can see through but not walk through.
  const { x0, x1, z0, z1 } = PLAY;
  rects.push({ x: (x0 + 13) / 2, z: z0, w: 13 - x0, d: 0.1, h: 2.4, kind: "rail" }, { x: (15.5 + x1) / 2, z: z0, w: x1 - 15.5, d: 0.1, h: 2.4, kind: "rail" });
  rects.push({ x: x0, z: (z0 + 4.5) / 2, w: 0.1, d: 4.5 - z0, h: 2.4, kind: "rail" }, { x: x0, z: (7 + z1) / 2, w: 0.1, d: z1 - 7, h: 2.4, kind: "rail" });
  // The ball pit's padded edge, and the slide's ladder and chute.
  rects.push({ x: 17, z: PIT.z - 2.1, w: 4.2, d: 0.3, h: 0.6, kind: "rail" }, { x: 17, z: PIT.z + 2.1, w: 4.2, d: 0.3, h: 0.6, kind: "rail" }, { x: 19.1, z: PIT.z, w: 0.3, d: 4.2, h: 0.6, kind: "rail" });
  rects.push({ x: 16.8, z: 3.2, w: 2.6, d: 0.9, h: 1.6, kind: "crate" });
  const circles: Circle[] = [...tables];
  // The climbing frame's four posts; the tunnel runs underneath it.
  for (const px of [10, 13.6]) for (const pz of [2, 5.4]) circles.push({ x: px, z: pz, r: 0.18, h: 2.4, kind: "rock" });

  // The play wing.
  for (const px of [TOWER.x0, TOWER.x1]) for (const pz of [TOWER.z0, TOWER.z1]) circles.push({ x: px, z: pz, r: 0.2, h: 3.1, kind: "rock" });
  const bp = BIG_PIT;
  rects.push(
    { x: (bp.x0 + bp.x1) / 2, z: bp.z0, w: bp.x1 - bp.x0, d: 0.3, h: 0.6, kind: "rail" },
    { x: (bp.x0 + bp.x1) / 2, z: bp.z1, w: bp.x1 - bp.x0, d: 0.3, h: 0.6, kind: "rail" },
    { x: bp.x0, z: (bp.z0 + bp.z1) / 2, w: 0.3, d: bp.z1 - bp.z0, h: 0.6, kind: "rail" },
    { x: bp.x1, z: (bp.z0 + bp.z1) / 2, w: 0.3, d: bp.z1 - bp.z0, h: 0.6, kind: "rail" },
  );
  // The long crawl tube along the wing's north wall, the playhouse, the roundabout, and the party table.
  rects.push({ x: 32.5, z: -3.6, w: 5, d: 1.2, h: 1.1, kind: "rail" });
  rects.push({ x: 23.5, z: 11, w: 3, d: 2.6, h: 2, kind: "crate" });
  circles.push({ x: ROUNDABOUT.x, z: ROUNDABOUT.z, r: ROUNDABOUT.r, h: 0.5, kind: "rock" });
  rects.push({ x: 25.5, z: 5.5, w: 3.2, d: 1.2, h: 0.75, kind: "crate" });

  const hides: HideSpot[] = [
    ...tables.filter((_, i) => i % 2 === 0).map((t) => ({ kind: "table" as const, x: t.x, z: t.z, door: { x: t.x, z: t.z - 1.7 } })),
    { kind: "stall", x: 6, z: -12.5, door: { x: 6, z: -8.8 } },
    { kind: "stall", x: 18, z: -12.5, door: { x: 18, z: -8.8 } },
    { kind: "cupboard", x: 0, z: -13, door: { x: 0, z: -11 } },
    { kind: "tunnel", x: 11.8, z: 3.7, door: { x: 11.8, z: 7 } },
    { kind: "tunnel", x: 11, z: 11.5, door: { x: 11, z: 9.4 } },
    { kind: "ballpit", x: PIT.x, z: PIT.z, door: { x: PIT.x - 2.6, z: PIT.z } },
    { kind: "ballpit", x: (bp.x0 + bp.x1) / 2, z: (bp.z0 + bp.z1) / 2, door: { x: bp.x0 - 0.9, z: (bp.z0 + bp.z1) / 2 } },
    { kind: "tunnel", x: 32.5, z: -3.6, door: { x: 32.5, z: -1.6 } },
    { kind: "tunnel", x: 26, z: -1, door: { x: 26, z: 2.4 } },
    { kind: "playhouse", x: 23.5, z: 11, door: { x: 23.5, z: 9 } },
  ];

  const foodSpots: Restaurant["foodSpots"] = [];
  for (let x = -18; x <= -6; x += 3) foodSpots.push({ x, z: -12.1, y: 1 });
  foodSpots.push({ x: -13, z: -8.6, y: 1 }, { x: -11, z: -8.6, y: 1 });
  for (let x = -18; x <= -6; x += 4) foodSpots.push({ x, z: -2.3, y: 1.1 });
  for (const t of tables) foodSpots.push({ x: t.x + 0.3, z: t.z + 0.2, y: 0.8 });
  foodSpots.push({ x: -2.6, z: -9.5, y: 1.6 }, { x: 2.6, z: -11, y: 1.6 });
  // The birthday party nobody cleared up.
  foodSpots.push({ x: 24.6, z: 5.5, y: 0.75 }, { x: 26.4, z: 5.5, y: 0.75 });

  return {
    halfW: HALF_W,
    halfL: HALF_L,
    circles,
    rects,
    tables,
    hides,
    foodSpots,
    exit,
    start: { x: 0, z: 12, yaw: Math.PI },
    dens: [
      { x: -12, z: -11 },
      { x: 12, z: -8 },
      { x: 0, z: -8 },
      { x: 32, z: 5.4 },
    ],
    patrol: [
      { x: -12, z: -7.5 },
      { x: -7.8, z: -4.6 },
      { x: -15, z: 4.5 },
      { x: -10, z: 13 },
      { x: 3.5, z: 9 },
      { x: 17.5, z: 6.2 },
      { x: 11.5, z: 8.5 },
      { x: 12, z: -4.5 },
      { x: 12, z: -9 },
      { x: 0, z: -4.5 },
      { x: 0, z: -9 },
      { x: 22, z: -3.5 },
      { x: 26, z: 3.2 },
      { x: 34, z: 0.5 },
      { x: 31, z: 5.4 },
      { x: 27, z: 13 },
    ],
    lamps: [...[-14, -7, 0, 7, 14].flatMap((x) => [{ x, z: -10 }, { x, z: 4.5 }]), { x: 24, z: -2 }, { x: 32, z: -2 }, { x: 24, z: 8 }, { x: 32, z: 9 }, { x: 28, z: 3 }],
  };
}

// ---------------------------------------------------------------------------
// Finding the way

export const CELL = 1;
const COLS = HALF_W * 2;
const ROWS = HALF_L * 2;

export function cellOf(x: number, z: number): number {
  const c = Math.max(0, Math.min(COLS - 1, Math.floor(x + HALF_W)));
  const r = Math.max(0, Math.min(ROWS - 1, Math.floor(z + HALF_L)));
  return r * COLS + c;
}

export function centreOf(cell: number): { x: number; z: number } {
  return { x: (cell % COLS) - HALF_W + 0.5, z: Math.floor(cell / COLS) - HALF_L + 0.5 };
}

/** Which cells a mascot can stand in. */
export function openCells(r: Restaurant, radius = 0.45): boolean[] {
  const open: boolean[] = [];
  for (let i = 0; i < COLS * ROWS; i++) {
    const p = centreOf(i);
    const q = pushOut(r, p.x, p.z, radius);
    open.push(Math.hypot(q.x - p.x, q.z - p.z) < 0.3);
  }
  return open;
}

/** Steps from every open cell to `to`, breadth first; -1 where there is no way. */
export function distances(open: boolean[], to: number): Int16Array {
  const d = new Int16Array(COLS * ROWS).fill(-1);
  if (!open[to]) {
    // The goal is on a counter's edge or the like: start from its nearest open neighbour.
    const p = centreOf(to);
    let best = -1;
    let bestD = Infinity;
    open.forEach((o, i) => {
      if (!o) return;
      const c = centreOf(i);
      const dd = Math.hypot(c.x - p.x, c.z - p.z);
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    });
    to = best;
  }
  const q = [to];
  d[to] = 0;
  for (let k = 0; k < q.length; k++) {
    const i = q[k]!;
    const c = i % COLS;
    const r = Math.floor(i / COLS);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      const n = nr * COLS + nc;
      if (!open[n] || d[n]! >= 0) continue;
      d[n] = d[i]! + 1;
      q.push(n);
    }
  }
  return d;
}

/** The next cell's middle on the way downhill to wherever `d` was worked out for. */
export function nextStep(d: Int16Array, x: number, z: number): { x: number; z: number } | null {
  const i = cellOf(x, z);
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  let best = -1;
  let bestD = d[i]! >= 0 ? d[i]! : Infinity;
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const nc = c + dc;
    const nr = r + dr;
    if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
    const n = nr * COLS + nc;
    // Diagonals only where both sides are open, so nobody cuts a corner through a wall.
    if (dc && dr && (d[r * COLS + nc]! < 0 || d[nr * COLS + c]! < 0)) continue;
    if (d[n]! >= 0 && d[n]! < bestD) {
      bestD = d[n]!;
      best = n;
    }
  }
  return best < 0 ? null : centreOf(best);
}

/** The food left out on a level: different spots each level, the same every time that level is played. */
export function foodFor(r: Restaurant, n: number, count: number): Array<{ x: number; z: number; y: number; kind: FoodKind }> {
  const rnd = rng(0xf00d + n * 31);
  const kinds: FoodKind[] = ["burger", "fries", "nuggets", "shake", "hotdog", "pizza"];
  return [...r.foodSpots]
    .sort(() => rnd() - 0.5)
    .slice(0, count)
    .map((s, i) => ({ ...s, kind: kinds[(i + n) % kinds.length]! }));
}
