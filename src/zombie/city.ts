import { DOOR, pushOut, rng, WALL, type Circle, type Rect } from "../army/missions";

/**
 * A level is one city: you start at its south end, the rescue helicopter
 * waits on a helipad at the north end, and the streets between are full of
 * the dead. Levels are a formula of how many came before, so the ladder never
 * runs out, and a city is a pure function of its seed, so nothing about it is
 * saved.
 *
 * North is -z, as in Red vs Blue: the hero starts facing yaw π.
 */

export interface Level {
  n: number;
  name: string;
  seed: number;
  width: number;
  length: number;
  /** Zombies standing about the streets when you arrive. */
  walkers: number;
  /** What share of the ones that come later are runners. */
  runners: number;
  brutes: number;
  /** Seconds between hordes, and how many in each. */
  hordeEvery: number;
  hordeSize: number;
}

export const CITY_WIDTH = 160;
export const CITY_LENGTH = 240;

const NAMES = ["Downtown", "Old Town", "Harbour District", "Uptown", "The Market", "Midtown", "The Docks", "City Hall"];

export function levelAt(n: number): Level {
  const round = Math.floor(n / NAMES.length);
  const name = NAMES[n % NAMES.length]!;
  return {
    n,
    name: round === 0 ? name : `${name} ${round + 1}`,
    seed: hash(`zombie:${n}`),
    width: CITY_WIDTH,
    length: CITY_LENGTH + Math.min(n, 8) * 40,
    walkers: Math.min(60, 28 + n * 6),
    runners: n < 1 ? 0 : Math.min(0.4, 0.1 + n * 0.05),
    brutes: n < 2 ? 0 : Math.min(4, 1 + Math.floor((n - 2) / 2)),
    hordeEvery: Math.max(12, 30 - n * 3),
    hordeSize: Math.min(10, 3 + n),
  };
}

// ---------------------------------------------------------------------------
// The streets

/** Streets run every `PITCH` metres both ways, `STREET` wide, with a block of the city between each pair. */
export const PITCH = 40;
export const STREET = 12;
/** A sidewalk round every block, inside its edge. */
export const SIDEWALK = 2.5;
/** The open square you start in, and the one the helipad stands in. */
export const START_DEPTH = 22;
export const PLAZA_DEPTH = 36;
/** Stand this close to the middle of the helipad to be lifted out. */
export const PAD_R = 6;

export type BlockKind = "tower" | "shop" | "park" | "lot";

export interface Block {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: BlockKind;
}

export interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Which of a handful of facades it wears. */
  look: number;
}

/** A shop you can walk into: thin walls, a doorway onto the street, shelves, and supplies on the floor. */
export interface Shop {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Which way the doorway faces: -1 for the west wall, 1 for the east. */
  door: -1 | 1;
  name: string;
}

export interface Wreck {
  x: number;
  z: number;
  yaw: number;
  /** Long way along, so a wreck across a street is a barricade and one along it is parked. */
  w: number;
  d: number;
}

export interface City {
  level: Level;
  /** The map is |x| ≤ halfW, |z| ≤ halfL. */
  halfW: number;
  halfL: number;
  circles: Circle[];
  rects: Rect[];
  blocks: Block[];
  buildings: Building[];
  shops: Shop[];
  wrecks: Wreck[];
  trees: Array<{ x: number; z: number; r: number }>;
  lamps: Array<{ x: number; z: number }>;
  /** The middle of every street crossing, which is where zombies wander between. */
  crossings: Array<{ x: number; z: number }>;
  /** Cars you can drive, parked by the curb. */
  cars: Array<{ x: number; z: number; yaw: number; paint: number }>;
  /** Supply crates: inside the shops, and in the parking lots. */
  crates: Array<{ x: number; z: number }>;
  start: { x: number; z: number; yaw: number };
  pad: { x: number; z: number };
  /** Where the zombies stand when you arrive. */
  walkers: Array<{ x: number; z: number }>;
}

const SHOP_NAMES = ["Mega Mart", "Corner Shop", "Pharmacy", "Sports", "Hardware", "Pizza", "Toys", "Books"];
const CAR_PAINT = [0xc8382c, 0x2f6fb5, 0xe8e4da, 0x2a2c30, 0xf2c230, 0x4e8e5a];

/** The x of every north-south street, and the z of every east-west one. */
export function streetsOf(halfW: number, halfL: number): { xs: number[]; zs: number[] } {
  const xs: number[] = [];
  for (let x = 0; x <= halfW - PITCH / 2; x += PITCH) {
    xs.push(x);
    if (x > 0) xs.unshift(-x);
  }
  const zs: number[] = [];
  const south = halfL - START_DEPTH;
  const north = -halfL + PLAZA_DEPTH;
  for (let z = south; z >= north; z -= PITCH) zs.push(z);
  return { xs, zs };
}

export function layoutCity(level: Level): City {
  const rnd = rng(level.seed);
  const halfW = level.width / 2;
  const halfL = level.length / 2;
  const circles: Circle[] = [];
  const rects: Rect[] = [];
  const blocks: Block[] = [];
  const buildings: Building[] = [];
  const shops: Shop[] = [];
  const wrecks: Wreck[] = [];
  const trees: City["trees"] = [];
  const lamps: City["lamps"] = [];
  const cars: City["cars"] = [];
  const crates: City["crates"] = [];
  const { xs, zs } = streetsOf(halfW, halfL);

  const crossings: City["crossings"] = [];
  for (const x of xs) for (const z of zs) crossings.push({ x, z });

  // A block between every pair of streets, and along the outside edges out to the city's limit.
  const edgesX = [-halfW, ...xs, halfW];
  for (let i = 0; i + 1 < edgesX.length; i++) {
    const x0 = edgesX[i]! + (i === 0 ? 0 : STREET / 2);
    const x1 = edgesX[i + 1]! - (i + 1 === edgesX.length - 1 ? 0 : STREET / 2);
    if (x1 - x0 < 10) continue;
    for (let j = 0; j + 1 < zs.length; j++) {
      const z0 = zs[j + 1]! + STREET / 2;
      const z1 = zs[j]! - STREET / 2;
      const roll = rnd();
      const kind: BlockKind = roll < 0.55 ? "tower" : roll < 0.75 ? "shop" : roll < 0.9 ? "park" : "lot";
      blocks.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, kind });
    }
  }

  for (const b of blocks) {
    const iw = b.w - SIDEWALK * 2;
    const id = b.d - SIDEWALK * 2;
    if (b.kind === "tower") {
      // One tall building filling the block, or two side by side.
      if (rnd() < 0.5) addBuilding(b.x, b.z, iw, id);
      else {
        const split = 0.4 + rnd() * 0.2;
        const dA = id * split - 1;
        const dB = id * (1 - split) - 1;
        addBuilding(b.x, b.z - id / 2 + dA / 2, iw, dA);
        addBuilding(b.x, b.z + id / 2 - dB / 2, iw, dB);
      }
    } else if (b.kind === "shop") {
      // A shop on the side of the block facing the middle avenue, and something lower behind it.
      const door: -1 | 1 = b.x > 0 ? -1 : 1;
      const w = Math.min(14, iw * 0.55);
      const d = Math.min(12, id - 2);
      const x = b.x + door * (iw / 2 - w / 2);
      addShop(x, b.z, w, d, door);
      const rest = iw - w - 1.5;
      if (rest > 4) addBuilding(b.x - door * (iw / 2 - rest / 2), b.z, rest, id, 6 + rnd() * 6);
    } else if (b.kind === "park") {
      for (let i = 0; i < 6; i++) {
        const x = b.x + (rnd() * 2 - 1) * (iw / 2 - 2);
        const z = b.z + (rnd() * 2 - 1) * (id / 2 - 2);
        if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4)) continue;
        const r = 0.9 + rnd() * 0.5;
        trees.push({ x, z, r });
        circles.push({ x, z, r: r * 0.5, h: 6, kind: "tree" });
      }
    } else {
      // A parking lot: a couple of cars that still run, a supply crate, and a low wall round three sides.
      for (const s of [-1, 1]) cars.push({ x: b.x + s * 4, z: b.z, yaw: Math.PI, paint: CAR_PAINT[Math.floor(rnd() * CAR_PAINT.length)]! });
      crates.push({ x: b.x, z: b.z - id / 2 + 2 });
      rects.push({ x: b.x, z: b.z - id / 2, w: iw, d: 0.4, h: 1, kind: "wall" });
    }
  }

  // Street lamps on the corners of every block.
  for (const b of blocks) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = b.x + sx * (b.w / 2 - 0.8);
        const z = b.z + sz * (b.d / 2 - 0.8);
        if (Math.abs(x) > halfW - 1) continue;
        lamps.push({ x, z });
        circles.push({ x, z, r: 0.2, h: 6, kind: "rock" });
      }
    }
  }

  // Crashed cars all over the streets: some parked along the curb, some slewed across, so a car has to find a way round.
  const pad = { x: 0, z: -halfL + PLAZA_DEPTH / 2 };
  const start = { x: 0, z: halfL - 8, yaw: Math.PI };
  const nearEnds = (x: number, z: number): boolean => Math.hypot(x - start.x, z - start.z) < 16 || Math.hypot(x - pad.x, z - pad.z) < PAD_R + 6;
  for (let i = 0; i < Math.round((level.length / 40) * 9); i++) {
    const alongZ = rnd() < 0.5;
    const street = alongZ ? xs[Math.floor(rnd() * xs.length)]! : zs[Math.floor(rnd() * zs.length)]!;
    const t = (rnd() * 2 - 1) * (alongZ ? halfL - 10 : halfW - 6);
    const across = rnd() < 0.35;
    const off = (rnd() < 0.5 ? -1 : 1) * (across ? rnd() * 2 : STREET / 2 - 1.4);
    const x = alongZ ? street + off : t;
    const z = alongZ ? t : street + off;
    if (nearEnds(x, z) || Math.abs(x) > halfW - 2 || Math.abs(z) > halfL - 2) continue;
    const yaw = (alongZ ? 0 : Math.PI / 2) + (across ? Math.PI / 2 + (rnd() - 0.5) * 0.6 : (rnd() - 0.5) * 0.2);
    if (wrecks.some((w) => Math.hypot(w.x - x, w.z - z) < 6)) continue;
    wrecks.push({ x, z, yaw, w: 1.9, d: 4.2 });
    // A box round it, whichever way it lies.
    const c = Math.abs(Math.cos(yaw));
    const s = Math.abs(Math.sin(yaw));
    rects.push({ x, z, w: 1.9 * c + 4.2 * s, d: 1.9 * s + 4.2 * c, h: 1.5, kind: "crate" });
  }

  // A few cars that still run, parked by the curb of the avenue near the start, and more along the way.
  for (const z of zs) {
    if (rnd() < 0.45 || Math.abs(z - start.z) < 30) continue;
    const x = (rnd() < 0.5 ? -1 : 1) * (STREET / 2 - 1.4) + xs[Math.floor(rnd() * xs.length)]!;
    const zz = z + 10 + rnd() * 10;
    if (blocked(x, zz, 3)) continue;
    cars.push({ x, z: zz, yaw: Math.PI, paint: CAR_PAINT[Math.floor(rnd() * CAR_PAINT.length)]! });
  }
  cars.push({ x: 5, z: start.z - 4, yaw: Math.PI, paint: 0x2f6fb5 });

  // The zombies already in the streets: never close to where you start.
  const walkers: City["walkers"] = [];
  for (let tries = 0; walkers.length < level.walkers && tries < level.walkers * 30; tries++) {
    const p = onStreet(rnd, xs, zs, halfW, halfL);
    if (Math.hypot(p.x - start.x, p.z - start.z) < 45 || blocked(p.x, p.z, 0.6)) continue;
    walkers.push(p);
  }

  function addBuilding(x: number, z: number, w: number, d: number, h = 10 + rnd() * 22): void {
    if (w < 3 || d < 3) return;
    buildings.push({ x, z, w, d, h, look: Math.floor(rnd() * 4) });
    rects.push({ x, z, w, d, h, kind: "house" });
  }

  function addShop(x: number, z: number, w: number, d: number, door: -1 | 1): void {
    const h = 4.5;
    shops.push({ x, z, w, d, h, door, name: SHOP_NAMES[Math.floor(rnd() * SHOP_NAMES.length)]! });
    const t = WALL;
    rects.push({ x, z: z - d / 2 + t / 2, w, d: t, h, kind: "wall" });
    rects.push({ x, z: z + d / 2 - t / 2, w, d: t, h, kind: "wall" });
    rects.push({ x: x - door * (w / 2 - t / 2), z, w: t, d, h, kind: "wall" });
    // The shop front is mostly window, with a wide doorway in the middle.
    const gap = DOOR * 1.5;
    const piece = (d - gap) / 2;
    for (const s of [-1, 1]) rects.push({ x: x + door * (w / 2 - t / 2), z: z + s * (gap / 2 + piece / 2), w: t, d: piece, h, kind: "wall" });
    // Shelves down the back, and supplies on the floor between them.
    rects.push({ x: x - door * (w / 2 - 1.2), z, w: 0.8, d: d - 3, h: 1.8, kind: "crate" });
    crates.push({ x: x + door * 0.5, z: z + (rnd() < 0.5 ? -1 : 1) * (d / 4) });
    if (rnd() < 0.5) crates.push({ x: x - door * (w / 4), z: z - d / 4 });
  }

  function blocked(x: number, z: number, r: number): boolean {
    const p = pushOut({ halfW, halfL, circles, rects }, x, z, r);
    return Math.hypot(p.x - x, p.z - z) > 0.01;
  }

  return { level, halfW, halfL, circles, rects, blocks, buildings, shops, wrecks, trees, lamps, crossings, cars, crates, start, pad, walkers };
}

/** A random spot somewhere along a street. */
export function onStreet(rnd: () => number, xs: number[], zs: number[], halfW: number, halfL: number): { x: number; z: number } {
  if (rnd() < 0.5) return { x: xs[Math.floor(rnd() * xs.length)]! + (rnd() * 2 - 1) * (STREET / 2 - 1), z: (rnd() * 2 - 1) * (halfL - 4) };
  return { x: (rnd() * 2 - 1) * (halfW - 4), z: zs[Math.floor(rnd() * zs.length)]! + (rnd() * 2 - 1) * (STREET / 2 - 1) };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
