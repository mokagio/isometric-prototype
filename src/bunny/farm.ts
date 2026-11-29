import { rng, type Circle, type Rect } from "../army/missions";

/**
 * The farm: one fixed place, the same every game, so a player learns its
 * hedges and holes. North is -z, where the farmhouse stands; the bunny's own
 * burrow is at the south edge. Collision is Red vs Blue's circles and rects,
 * so `pushOut` and `clearShot` work on it unchanged.
 */

export const HALF = 75;

export interface Field {
  x: number;
  z: number;
  w: number;
  d: number;
}

export type WeaponId = "pistol" | "bazooka";

export type ThingId = "golden" | "hat" | "pie" | "pumpkin" | "keys" | "sandwich";

export interface Thing {
  id: ThingId;
  name: string;
  icon: string;
  x: number;
  z: number;
  /** Carrying it, the bunny hops at this share of its speed. */
  heavy: number;
}

export interface Farm {
  halfW: number;
  halfL: number;
  circles: Circle[];
  rects: Rect[];
  fields: Field[];
  carrots: Array<{ x: number; z: number }>;
  holes: Array<{ x: number; z: number }>;
  home: { x: number; z: number };
  house: Rect;
  barn: Rect;
  pond: Rect;
  /** Where the farmer walks his rounds, in order. */
  patrol: Array<{ x: number; z: number }>;
  things: Record<ThingId, Thing>;
  /** Where the weapons lie until they are found. */
  weapons: Array<{ id: WeaponId; x: number; z: number }>;
  trees: Circle[];
}

/** What each level is for, in order; past the last they go round again, harder. */
export const MISSIONS: ThingId[] = ["golden", "hat", "pie", "keys", "pumpkin", "sandwich"];

const FENCE = 0.25;
const FENCE_H = 1;
const HEDGE_H = 1.5;
/** Each field's fence has a gap this wide in the middle of its north and south sides. */
export const GATE = 3;

export function layoutFarm(): Farm {
  const rects: Rect[] = [];
  const circles: Circle[] = [];
  const house: Rect = { x: 0, z: -52, w: 20, d: 14, h: 8, kind: "house" };
  const barn: Rect = { x: 46, z: -42, w: 18, d: 24, h: 11, kind: "house" };
  const pond: Rect = { x: -48, z: 46, w: 18, d: 12, h: 0.3, kind: "water" };
  rects.push(house, barn, pond);

  const fields: Field[] = [
    { x: 0, z: 2, w: 22, d: 20 },
    { x: -42, z: -10, w: 28, d: 24 },
    { x: 42, z: 8, w: 28, d: 22 },
    { x: -40, z: 22, w: 22, d: 12 },
    { x: 30, z: 42, w: 22, d: 14 },
  ];
  const carrots: Array<{ x: number; z: number }> = [];
  for (const f of fields) {
    fence(rects, f);
    for (let z = f.z - f.d / 2 + 2; z <= f.z + f.d / 2 - 2; z += 2.4) {
      for (let x = f.x - f.w / 2 + 1.5; x <= f.x + f.w / 2 - 1.5; x += 1.3) carrots.push({ x, z });
    }
  }

  // Hedges: cover to break the farmer's line of sight. Too tall for him to see a bunny over.
  for (const [x, z, w, d] of [
    [-16, 30, 18, 1.4],
    [12, 26, 1.4, 14],
    [-20, -32, 22, 1.4],
    [24, -18, 1.4, 16],
    [56, 30, 16, 1.4],
    [-62, 6, 1.4, 18],
  ] as const) rects.push({ x, z, w, d, h: HEDGE_H, kind: "wall" });

  const rnd = rng(0xb077);
  const trees: Circle[] = [];
  for (let i = 0; trees.length < 26 && i < 400; i++) {
    const x = (rnd() * 2 - 1) * (HALF - 4);
    const z = (rnd() * 2 - 1) * (HALF - 4);
    const t: Circle = { x, z, r: 1 + rnd() * 0.6, h: 7, kind: "tree" };
    if (rects.some((r) => Math.abs(x - r.x) < r.w / 2 + 5 && Math.abs(z - r.z) < r.d / 2 + 5)) continue;
    if (Math.hypot(x, z - (HALF - 6)) < 14 || trees.some((o) => Math.hypot(o.x - x, o.z - z) < 7)) continue;
    trees.push(t);
  }
  circles.push(...trees);
  const scarecrow = { x: -42, z: -10 };
  circles.push({ x: scarecrow.x, z: scarecrow.z, r: 0.4, h: 2.2, kind: "rock" });

  const things: Record<ThingId, Thing> = {
    golden: { id: "golden", name: "Golden Carrot", icon: "🥕", x: 0, z: 2, heavy: 1 },
    hat: { id: "hat", name: "Farmer's Hat", icon: "👒", x: scarecrow.x + 1.2, z: scarecrow.z, heavy: 1 },
    pie: { id: "pie", name: "Apple Pie", icon: "🥧", x: 4, z: house.z + house.d / 2 + 1, heavy: 0.9 },
    keys: { id: "keys", name: "Farmer's Keys", icon: "🔑", x: barn.x - barn.w / 2 - 1, z: barn.z + 4, heavy: 1 },
    pumpkin: { id: "pumpkin", name: "Prize Pumpkin", icon: "🎃", x: 62, z: -14, heavy: 0.6 },
    sandwich: { id: "sandwich", name: "Farmer's Lunch", icon: "🥪", x: -6, z: house.z + house.d / 2 + 1.5, heavy: 1 },
  };
  // Carrots under a special thing are not carrots.
  const kept = carrots.filter((c) => !Object.values(things).some((t) => Math.hypot(t.x - c.x, t.z - c.z) < 1.6));

  return {
    halfW: HALF,
    halfL: HALF,
    circles,
    rects,
    fields,
    carrots: kept,
    holes: [
      { x: -8, z: 60 },
      { x: 18, z: 34 },
      { x: -24, z: 8 },
      { x: 16, z: -12 },
      { x: -30, z: -40 },
      { x: 22, z: -60 },
      { x: 64, z: -2 },
      { x: -62, z: 30 },
    ],
    home: { x: 0, z: HALF - 6 },
    house,
    barn,
    pond,
    patrol: [
      { x: 0, z: -38 },
      { x: 30, z: -24 },
      { x: 60, z: -6 },
      { x: 42, z: 26 },
      { x: 12, z: 18 },
      { x: -20, z: 16 },
      { x: -56, z: 12 },
      { x: -40, z: -30 },
    ],
    things,
    trees,
    weapons: [
      { id: "pistol", x: -30, z: 50 },
      { id: "bazooka", x: 64, z: -64 },
    ],
  };
}

/** A post-and-rail fence round a field, with a gap in the middle of its north and south sides. */
function fence(rects: Rect[], f: Field): void {
  const side = (f.w - GATE) / 2;
  for (const z of [f.z - f.d / 2, f.z + f.d / 2]) {
    for (const s of [-1, 1]) rects.push({ x: f.x + s * (GATE / 2 + side / 2), z, w: side, d: FENCE, h: FENCE_H, kind: "wall" });
  }
  for (const x of [f.x - f.w / 2, f.x + f.w / 2]) rects.push({ x, z: f.z, w: FENCE, d: f.d, h: FENCE_H, kind: "wall" });
}
