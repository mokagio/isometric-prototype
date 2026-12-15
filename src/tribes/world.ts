/**
 * The land: endless, made of one-metre block columns, and a pure function of
 * its seed so nothing about the ground is ever stored. Columns are cells
 * (i, j) spanning x i..i+1 and z j..j+1; a column's height is the y of its top.
 * Where the ground dips under `WATER` there is sea or a lake.
 *
 * The world is cut into `REGION`-sized squares. Home is the one at the origin;
 * every other may hold a colour tribe's village, tougher the more rings of
 * regions out from home it is.
 */

export type Ground = "water" | "sand" | "grass" | "stone" | "snow";
export type Material = "wood" | "stone" | "food" | "iron" | "gold";
export const MATERIALS: readonly Material[] = ["wood", "stone", "food", "iron", "gold"];
export type NodeKind = "tree" | "rock" | "bush" | "iron" | "gold";

export const WATER = 4;
export const REGION = 112;
/** The flat ground round a village's hall, kept clear of trees and rocks. */
export const SITE_R = 18;
/** The flat, clear ground round your own hall at the origin. */
export const HOME_R = 9;
export const HOME_H = 7;

/** What each kind of node gives, and how many blows it takes before it's used up. */
export const NODES: Record<NodeKind, { gives: Material; hits: number }> = {
  tree: { gives: "wood", hits: 4 },
  rock: { gives: "stone", hits: 5 },
  bush: { gives: "food", hits: 3 },
  iron: { gives: "iron", hits: 4 },
  gold: { gives: "gold", hits: 3 },
};

/** A number in [0, 1) that depends only on its inputs. */
export function hash(seed: number, x: number, z: number, salt = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 2246822519) ^ Math.imul(salt, 3266489917);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Value noise in [0, 1), smooth across a lattice `scale` metres apart. */
export function noise(seed: number, x: number, z: number, scale: number, salt = 0): number {
  const fx = x / scale;
  const fz = z / scale;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = smooth(fx - x0);
  const tz = smooth(fz - z0);
  const a = hash(seed, x0, z0, salt);
  const b = hash(seed, x0 + 1, z0, salt);
  const c = hash(seed, x0, z0 + 1, salt);
  const d = hash(seed, x0 + 1, z0 + 1, salt);
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

/** The ground's height before homes and villages flatten it. */
export function rawHeight(seed: number, i: number, j: number): number {
  const x = i + 0.5;
  const z = j + 0.5;
  const land = noise(seed, x, z, 90, 1) * 0.55 + noise(seed, x, z, 36, 2) * 0.3 + noise(seed, x, z, 12, 3) * 0.15;
  const hills = Math.max(0, noise(seed, x, z, 140, 4) - 0.55) * 30;
  return Math.floor(land * 14 + hills);
}

export function regionOf(x: number, z: number): { rx: number; rz: number } {
  return { rx: Math.floor(x / REGION), rz: Math.floor(z / REGION) };
}

/** How many rings of regions out from home: 0 is home itself. */
export function ringOf(rx: number, rz: number): number {
  return Math.max(Math.abs(rx), Math.abs(rz));
}

export const TRIBE_COLOURS = [
  { name: "Red", colour: 0xd8382c },
  { name: "Green", colour: 0x3f9a3a },
  { name: "Yellow", colour: 0xf2c230 },
  { name: "Purple", colour: 0x8a4ab8 },
  { name: "Orange", colour: 0xf08a24 },
] as const;
/** Your own tribe's colour. */
export const YOU = { name: "Blue", colour: 0x2f6fb5 };

export interface Site {
  /** "rx,rz": the region it stands in, and its id. */
  id: string;
  rx: number;
  rz: number;
  ring: number;
  /** The middle of its hall. */
  x: number;
  z: number;
  /** The height its ground is flattened to. */
  h: number;
  name: string;
  colour: number;
}

/** The village in a region, if there is one. Every ring has some; one region of the first ring always does, so there is someone near to fight. */
export function siteAt(seed: number, rx: number, rz: number): Site | null {
  const ring = ringOf(rx, rz);
  if (ring === 0) return null;
  const roll = hash(seed, rx, rz, 11);
  const ringOne = [
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
    [0, -1],
    [1, -1],
  ];
  const sure = ringOne[Math.floor(hash(seed, 0, 0, 12) * 8)]!;
  if (roll > 0.55 && !(sure[0] === rx && sure[1] === rz)) return null;
  const x = Math.floor(rx * REGION + REGION / 2 + (hash(seed, rx, rz, 13) - 0.5) * 32) + 0.5;
  const z = Math.floor(rz * REGION + REGION / 2 + (hash(seed, rx, rz, 14) - 0.5) * 32) + 0.5;
  const tribe = TRIBE_COLOURS[Math.floor(hash(seed, rx, rz, 15) * TRIBE_COLOURS.length)]!;
  return { id: `${rx},${rz}`, rx, rz, ring, x, z, h: Math.max(WATER + 2, rawHeight(seed, Math.floor(x), Math.floor(z))), name: tribe.name, colour: tribe.colour };
}

/** The village whose flattened ground a point is on or near, if any. */
export function siteNear(seed: number, x: number, z: number, r: number): Site | null {
  const { rx, rz } = regionOf(x, z);
  const s = siteAt(seed, rx, rz);
  return s && Math.hypot(x - s.x, z - s.z) < r ? s : null;
}

/** Lerp `h` toward `flat` within `r0` of (cx, cz), fading out by `r1`. */
function flatten(h: number, flat: number, x: number, z: number, cx: number, cz: number, r0: number, r1: number): number {
  const d = Math.hypot(x - cx, z - cz);
  if (d >= r1) return h;
  const t = d <= r0 ? 1 : 1 - smooth((d - r0) / (r1 - r0));
  return Math.round(h + (flat - h) * t);
}

/** The ground's height: the land, flattened round home and every village. */
export function heightAt(seed: number, i: number, j: number): number {
  const x = i + 0.5;
  const z = j + 0.5;
  let h = rawHeight(seed, i, j);
  h = flatten(h, HOME_H, x, z, 0, 0, HOME_R + 4, HOME_R + 16);
  const s = siteNear(seed, x, z, SITE_R + 14);
  if (s) h = flatten(h, s.h, x, z, s.x, s.z, SITE_R, SITE_R + 12);
  return h;
}

export function groundAt(h: number): Ground {
  if (h < WATER) return "water";
  if (h === WATER) return "sand";
  if (h >= 17) return "snow";
  if (h >= 13) return "stone";
  return "grass";
}

/** What a column would grow, before neighbours are compared: a kind and how strongly it claims the spot. */
function candidate(seed: number, i: number, j: number): { kind: NodeKind; claim: number } | null {
  const x = i + 0.5;
  const z = j + 0.5;
  const d = Math.hypot(x, z);
  if (d < HOME_R + 2) return null;
  if (siteNear(seed, x, z, SITE_R + 2)) return null;
  const h = heightAt(seed, i, j);
  const g = groundAt(h);
  if (g === "water" || g === "sand") return null;
  const r = hash(seed, i, j, 21);
  const claim = hash(seed, i, j, 22);
  const forest = noise(seed, x, z, 40, 23);
  // Near home there is always some of everything within a short walk.
  const near = d < 44 ? 1 : 0;
  let p = 0;
  const pick = (kind: NodeKind, chance: number): NodeKind | null => {
    p += chance;
    return r < p ? kind : null;
  };
  const kind =
    g === "grass"
      ? (pick("tree", Math.max(forest > 0.5 ? (forest - 0.5) * 0.5 : 0.01, near * 0.05)) ??
        pick("rock", 0.012 + near * 0.008) ??
        pick("bush", 0.01 + near * 0.008) ??
        pick("iron", 0.003 + near * 0.004) ??
        pick("gold", 0.0012 + near * 0.0015))
      : g === "stone"
        ? (pick("rock", 0.07) ?? pick("iron", 0.03) ?? pick("gold", 0.01) ?? pick("tree", 0.02))
        : (pick("rock", 0.03) ?? pick("gold", 0.012));
  return kind ? { kind, claim } : null;
}

/**
 * What grows or lies on a column, if anything. A spot keeps its node only by
 * out-claiming every neighbour that would have grown one too, so no two touch
 * and there is always a way between them.
 */
export function nodeAt(seed: number, i: number, j: number): NodeKind | null {
  const c = candidate(seed, i, j);
  if (!c) return null;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const n = candidate(seed, i + di, j + dj);
      if (n && n.claim > c.claim) return null;
    }
  }
  return c.kind;
}

/**
 * A memo over one seed's land, since the same columns are asked about over and
 * over by the walkers and the mesher. It forgets everything once it grows too
 * big, which costs a few recomputed columns and nothing else.
 */
export class Land {
  private heights = new Map<number, number>();
  private nodes = new Map<number, NodeKind | null>();
  constructor(readonly seed: number) {}

  private key(i: number, j: number): number {
    return (i + 32768) * 65536 + (j + 32768);
  }

  height(i: number, j: number): number {
    const k = this.key(i, j);
    let h = this.heights.get(k);
    if (h === undefined) {
      if (this.heights.size > 400_000) this.heights.clear();
      h = heightAt(this.seed, i, j);
      this.heights.set(k, h);
    }
    return h;
  }

  node(i: number, j: number): NodeKind | null {
    const k = this.key(i, j);
    let n = this.nodes.get(k);
    if (n === undefined) {
      if (this.nodes.size > 400_000) this.nodes.clear();
      n = nodeAt(this.seed, i, j);
      this.nodes.set(k, n);
    }
    return n;
  }
}
