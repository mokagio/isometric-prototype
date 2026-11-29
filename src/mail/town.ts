import { rng, type Circle, type Rect } from "../army/missions";

/**
 * The two places the game is played: a street of houses with fenced gardens,
 * for delivering the mail, and a town of flat roofs to chase the mailman
 * across. Collision is Red vs Blue's circles and rects, so `pushOut` works on
 * both unchanged; a rect of kind "house" or "crate" can also be stood on.
 */

export interface Ladder {
  x: number;
  z: number;
  /** The roof it reaches. */
  top: number;
  /** Which way it faces, out from the wall it is on. */
  yaw: number;
}

export interface Place {
  halfW: number;
  halfL: number;
  circles: Circle[];
  rects: Rect[];
  ladders: Ladder[];
}

// ---------------------------------------------------------------------------
// The street

export const PLOT = 16;
export const STREET_HALF = 5;
export const GARDEN_D = 12;
export const HOUSE_D = 9;
export const GATE = 2.4;
export const FENCE_H = 1.1;

export interface House {
  /** Which side of the street: -1 north, 1 south. */
  side: -1 | 1;
  x: number;
  /** The garden, inside its fence. */
  garden: { x0: number; x1: number; z0: number; z1: number };
  gate: { x: number; z: number };
  mailbox: { x: number; z: number };
  kennel: { x: number; z: number };
  house: Rect;
  colour: number;
}

export interface Street extends Place {
  houses: House[];
  van: { x: number; z: number };
}

const HOUSE_COLOURS = [0xf4d8a8, 0xc8e0f0, 0xf0c8c8, 0xd8f0c8, 0xf4f1e8, 0xe8d0f0];

export function layoutStreet(houses: number, seed: number): Street {
  const perSide = Math.ceil(houses / 2);
  const len = perSide * PLOT + 24;
  const halfW = len / 2;
  const halfL = STREET_HALF + GARDEN_D + HOUSE_D + 4;
  const rnd = rng(seed);
  const rects: Rect[] = [];
  const circles: Circle[] = [];
  const list: House[] = [];
  for (let i = 0; i < perSide * 2; i++) {
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const x = -halfW + 18 + Math.floor(i / 2) * PLOT + PLOT / 2 - 4;
    const near = side * (STREET_HALF + 1.5);
    const far = side * (STREET_HALF + 1.5 + GARDEN_D);
    const garden = { x0: x - PLOT / 2 + 1, x1: x + PLOT / 2 - 1, z0: Math.min(near, far), z1: Math.max(near, far) };
    // The fence: three sides, and the street side with a gate in the middle.
    const w = garden.x1 - garden.x0;
    const piece = (w - GATE) / 2;
    for (const s of [-1, 1]) rects.push({ x: x + s * (GATE / 2 + piece / 2), z: near, w: piece, d: 0.2, h: FENCE_H, kind: "wall" });
    for (const gx of [garden.x0, garden.x1]) rects.push({ x: gx, z: (near + far) / 2, w: 0.2, d: GARDEN_D, h: FENCE_H, kind: "wall" });
    const house: Rect = { x, z: far + side * (HOUSE_D / 2), w: w - 2, d: HOUSE_D, h: 6, kind: "house" };
    rects.push(house);
    const mailbox = { x: x + 2.4, z: far - side * 1.4 };
    circles.push({ x: mailbox.x, z: mailbox.z, r: 0.25, h: 1.3, kind: "rock" });
    const kennel = { x: x - w / 2 + 2, z: far - side * 2 };
    rects.push({ x: kennel.x, z: kennel.z, w: 1.4, d: 1.4, h: 1.2, kind: "crate" });
    // A tree or a bush in some gardens, to hide behind.
    if (rnd() < 0.6) circles.push({ x: x + (rnd() - 0.5) * 6, z: (near + far) / 2 + (rnd() - 0.5) * 3, r: 0.8, h: 4, kind: "tree" });
    list.push({ side, x, garden, gate: { x, z: near }, mailbox, kennel, house, colour: HOUSE_COLOURS[i % HOUSE_COLOURS.length]! });
  }
  return { halfW, halfL, circles, rects, ladders: [], houses: list, van: { x: -halfW + 6, z: 0 } };
}

// ---------------------------------------------------------------------------
// The town

export const BLOCK = 26;
export const ROAD = 10;
/** The pavement round every block, between the road and the buildings. */
export const PAVEMENT = 1.6;
/** Each way's lane sits this far from the middle of the road; parked cars are further out, by the kerb. */
export const LANE = 1.9;
export const PARKED = 4.1;
export const PITCH = BLOCK + ROAD;
/** The gap between two buildings on one block: a jump. */
export const ROOF_GAP = 2.5;

export interface Building {
  rect: Rect;
  colour: number;
}

export type Food = "burger" | "chicken";

/** A place to eat, walked into through its door; the mailman has his lunch at one of its tables. */
export interface Restaurant {
  kind: Food;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Just outside the door, on the road. */
  door: { x: number; z: number };
  /** The table he sits at. */
  seat: { x: number; z: number };
}

export const RESTAURANT_H = 4.5;
/** Burger Barns and Chicken Shacks, in the order the blocks get them. */
export const FOOD_PLACES: Food[] = ["burger", "burger", "chicken", "burger", "chicken"];

export interface Town extends Place {
  buildings: Building[];
  restaurants: Restaurant[];
  /** Planks across a road from roof to roof. */
  bridges: Rect[];
  parks: Array<{ x: number; z: number }>;
  crossings: Array<{ x: number; z: number }>;
  /** The middle of every road, the same along x and z, and of every block. */
  roads: number[];
  blocks: Array<{ x: number; z: number }>;
  cars: Array<{ x: number; z: number; yaw: number; paint: number }>;
  start: { x: number; z: number; yaw: number };
}

const TOWN_COLOURS = [0xf2b880, 0x9ac8e0, 0xf0a0a0, 0xa8d8a0, 0xf4e0a0, 0xc8b0e0, 0xe8e4da];
const PAINT = [0xd8382c, 0x2f6fb5, 0xf2c230, 0x4e8e5a, 0xe8e4da, 0xe07a2a];
export const BLOCKS = 4;
/** A restaurant's doorway. */
export const DOOR = 2.6;

export function layoutTown(seed: number): Town {
  const rnd = rng(seed);
  const half = (BLOCKS * PITCH + ROAD) / 2;
  const rects: Rect[] = [];
  const circles: Circle[] = [];
  const ladders: Ladder[] = [];
  const buildings: Building[] = [];
  const parks: Array<{ x: number; z: number }> = [];
  const size = (BLOCK - ROOF_GAP - PAVEMENT * 2) / 2;
  const centre = (i: number): number => -half + ROAD + BLOCK / 2 + i * PITCH;
  // Each block is four buildings round a jump-wide gap, or a park.
  const heightOf = new Map<string, number>();
  /** Each block's north-east building, which may become a restaurant. */
  const corners: Building[] = [];
  for (let bi = 0; bi < BLOCKS; bi++) {
    for (let bj = 0; bj < BLOCKS; bj++) {
      const cx = centre(bi);
      const cz = centre(bj);
      if ((bi === 1 && bj === 2) || (bi === 2 && bj === 0)) {
        parks.push({ x: cx, z: cz });
        for (let k = 0; k < 6; k++) circles.push({ x: cx + (rnd() - 0.5) * (BLOCK - 6), z: cz + (rnd() - 0.5) * (BLOCK - 6), r: 1, h: 5, kind: "tree" });
        continue;
      }
      const base = 5 + Math.floor(rnd() * 3);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          // Neighbouring roofs are within one jump's height of each other.
          const h = base + (rnd() < 0.5 ? 0 : 0.6);
          const rect: Rect = { x: cx + sx * (ROOF_GAP / 2 + size / 2), z: cz + sz * (ROOF_GAP / 2 + size / 2), w: size, d: size, h, kind: "house" };
          rects.push(rect);
          buildings.push({ rect, colour: TOWN_COLOURS[Math.floor(rnd() * TOWN_COLOURS.length)]! });
          heightOf.set(`${bi},${bj},${sx},${sz}`, h);
          if (sx === 1 && sz === -1) corners.push(buildings[buildings.length - 1]!);
        }
      }
      // A ladder up the south face of the block's south-west building.
      const b = buildings[buildings.length - 3]!.rect;
      ladders.push({ x: b.x, z: b.z + b.d / 2 + 0.3, top: b.h, yaw: 0 });
    }
  }
  // Some blocks' north-east building is a restaurant instead: one storey, walls with a door onto the road north of it.
  const restaurants: Restaurant[] = [];
  const picks = [...corners].sort(() => rnd() - 0.5).slice(0, FOOD_PLACES.length);
  picks.forEach((b, i) => {
    const r = b.rect;
    buildings.splice(buildings.indexOf(b), 1);
    rects.splice(rects.indexOf(r), 1);
    const t = 0.4;
    const h = RESTAURANT_H;
    const piece = (r.w - DOOR) / 2;
    const north = r.z - r.d / 2;
    for (const s of [-1, 1]) rects.push({ x: r.x + s * (DOOR / 2 + piece / 2), z: north + t / 2, w: piece, d: t, h, kind: "wall" });
    rects.push({ x: r.x, z: r.z + r.d / 2 - t / 2, w: r.w, d: t, h, kind: "wall" });
    for (const s of [-1, 1]) rects.push({ x: r.x + s * (r.w / 2 - t / 2), z: r.z, w: t, d: r.d, h, kind: "wall" });
    restaurants.push({ kind: FOOD_PLACES[i]!, x: r.x, z: r.z, w: r.w, d: r.d, h, door: { x: r.x, z: north - 2 }, seat: { x: r.x + (rnd() - 0.5) * 3, z: r.z + 1.5 } });
  });

  // Planks from roof to roof across some roads, where the two roofs are level.
  const bridges: Rect[] = [];
  const ACROSS = ROAD + PAVEMENT * 2;
  for (const a of buildings) {
    for (const b of buildings) {
      const ra = a.rect;
      const rb = b.rect;
      if (Math.abs(ra.h - rb.h) > 0.01) continue;
      if (Math.abs(ra.z - rb.z) < 0.01 && rb.x - ra.x > size + ACROSS - 1 && rb.x - ra.x < size + ACROSS + 1 && rnd() < 0.5) {
        bridges.push({ x: (ra.x + rb.x) / 2, z: ra.z, w: ACROSS + 1, d: 1.6, h: ra.h, kind: "crate", low: ra.h - 0.4 });
      }
      if (Math.abs(ra.x - rb.x) < 0.01 && rb.z - ra.z > size + ACROSS - 1 && rb.z - ra.z < size + ACROSS + 1 && rnd() < 0.5) {
        bridges.push({ x: ra.x, z: (ra.z + rb.z) / 2, w: 1.6, d: ACROSS + 1, h: ra.h, kind: "crate", low: ra.h - 0.4 });
      }
    }
  }
  rects.push(...bridges);

  const crossings: Array<{ x: number; z: number }> = [];
  const roads: number[] = [];
  for (let i = 0; i <= BLOCKS; i++) roads.push(-half + ROAD / 2 + i * PITCH);
  for (const x of roads) for (const z of roads) crossings.push({ x, z });
  const cars: Town["cars"] = [];
  for (let i = 0; i < 10; i++) {
    const along = roads[Math.floor(rnd() * roads.length)]!;
    const t = -half + ROAD + rnd() * (half * 2 - ROAD * 2);
    const ns = rnd() < 0.5;
    const off = PARKED;
    cars.push(ns ? { x: along + off, z: t, yaw: 0, paint: PAINT[i % PAINT.length]! } : { x: t, z: along + off, yaw: Math.PI / 2, paint: PAINT[i % PAINT.length]! });
  }
  const blocks: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < BLOCKS; i++) for (let j = 0; j < BLOCKS; j++) blocks.push({ x: centre(i), z: centre(j) });
  return { halfW: half, halfL: half, circles, rects, ladders, buildings, restaurants, bridges, roads, blocks, parks, crossings, cars, start: { x: roads[2]!, z: half - 3, yaw: Math.PI } };
}
