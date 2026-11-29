import * as THREE from "three";
import { Batch } from "../gods/batch";
import { toon } from "../gods/toon";
import { rng } from "../army/missions";
import { BLOCK, DOOR, FENCE_H, GATE, PAVEMENT, ROAD, STREET_HALF, type Restaurant, type Street, type Town } from "./town";
import { lightAt, type Axis } from "./traffic";

/**
 * A sunny town for both games. Everything that never moves goes into one
 * merged `Batch`; the mailboxes, cars, dogs and people are drawn on their own.
 */

export const SKY = 0xa8dcf8;
export const GRASS = 0x7ec850;

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  blob: new THREE.IcosahedronGeometry(1, 1),
  prism: new THREE.CylinderGeometry(1, 1, 1, 3),
};

const ROAD_C = 0x5a5c62;
const PAVE = 0xc8c2b4;
const WOOD = 0xf4f1e8;

function ground(root: THREE.Group): void {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), toon(GRASS));
  g.receiveShadow = true;
  root.add(g);
}

function tree(b: Batch, x: number, z: number, r: number, rnd: () => number): void {
  b.add(G.cyl, 0x7a5232, { x, y: 1.4, z }, {}, { x: 0.25, y: 2.8, z: 0.25 });
  b.add(G.blob, 0x4e9a38, { x, y: 3.6, z }, { y: rnd() * 3 }, { x: r * 1.9, y: r * 1.7, z: r * 1.9 });
  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2;
    b.add(G.blob, i % 2 ? 0x6ab84a : 0x3e8a30, { x: x + Math.cos(a) * r * 0.9, y: 3.4 + rnd() * 1.2, z: z + Math.sin(a) * r * 0.9 }, { y: rnd() * 3 }, { x: r, y: r * 0.85, z: r });
  }
}

/** A window with a white frame round it and a sill under it, on a wall facing `facing` (+1 or -1 along z, or along x when `alongX` is false). */
function windowOn(b: Batch, x: number, y: number, z: number, w: number, h: number, alongZ: boolean, out: number, glass = 0x8ab8d8): void {
  const t = 0.06;
  const at = (dx: number, dy: number, push: number): { x: number; y: number; z: number } => (alongZ ? { x: x + dx, y: y + dy, z: z + out * push } : { x: x + out * push, y: y + dy, z: z + dx });
  const size = (sw: number, sh: number, sd: number): { x: number; y: number; z: number } => (alongZ ? { x: sw, y: sh, z: sd } : { x: sd, y: sh, z: sw });
  b.add(G.box, 0xf4f1e8, at(0, 0, 0.02), {}, size(w + 0.2, h + 0.2, t));
  b.add(G.box, glass, at(0, 0, 0.05), {}, size(w, h, t));
  b.add(G.box, 0xf4f1e8, at(0, 0, 0.07), {}, size(0.06, h, t));
  b.add(G.box, 0xe8e4da, at(0, -h / 2 - 0.12, 0.1), {}, size(w + 0.3, 0.08, 0.2));
}

/** A street lamp: a dark pole, an arm, and a lamp head. */
function lamp(b: Batch, x: number, z: number, armX: number, armZ: number): void {
  b.add(G.cyl, 0x3a3c40, { x, y: 2.8, z }, {}, { x: 0.08, y: 5.6, z: 0.08 });
  b.add(G.box, 0x3a3c40, { x: x + armX * 0.5, y: 5.55, z: z + armZ * 0.5 }, {}, { x: Math.abs(armX) + 0.08, y: 0.08, z: Math.abs(armZ) + 0.08 });
  b.add(G.box, 0x3a3c40, { x: x + armX, y: 5.45, z: z + armZ }, {}, { x: 0.5, y: 0.18, z: 0.3 });
  b.add(G.box, 0xfff4c0, { x: x + armX, y: 5.35, z: z + armZ }, {}, { x: 0.4, y: 0.04, z: 0.22 });
}

export function buildStreet(s: Street): THREE.Group {
  const root = new THREE.Group();
  ground(root);
  const b = new Batch();
  const rnd = rng(0x57e);
  const len = s.halfW * 2 + 40;
  b.add(G.box, ROAD_C, { x: 0, y: 0.02, z: 0 }, {}, { x: len, y: 0.04, z: STREET_HALF * 2 - 3 });
  for (const side of [-1, 1]) b.add(G.box, PAVE, { x: 0, y: 0.06, z: side * (STREET_HALF - 0.75) }, {}, { x: len, y: 0.12, z: 1.5 });
  for (let x = -s.halfW; x < s.halfW; x += 5) b.add(G.box, 0xf4f1e8, { x, y: 0.05, z: 0 }, {}, { x: 2.4, y: 0.02, z: 0.2 });
  for (const side of [-1, 1]) {
    b.add(G.box, 0x9a968c, { x: 0, y: 0.08, z: side * (STREET_HALF - 1.55) }, {}, { x: len, y: 0.16, z: 0.2 });
    for (let x = -s.halfW + 4; x < s.halfW; x += 16) {
      lamp(b, x + (side > 0 ? 8 : 0), side * (STREET_HALF - 0.2), 0, -side * 1.1);
      b.add(G.box, 0x3a3a3c, { x: x + 3, y: 0.045, z: side * (STREET_HALF - 1.9) }, {}, { x: 0.8, y: 0.02, z: 0.5 });
    }
  }
  for (let i = 0; i < 10; i++) b.add(G.box, 0x4e5056, { x: (rnd() * 2 - 1) * s.halfW, y: 0.043, z: (rnd() * 2 - 1) * 2.5 }, { y: rnd() }, { x: 1 + rnd() * 2, y: 0.01, z: 0.6 + rnd() });
  for (const h of s.houses) {
    const g = h.garden;
    const w = g.x1 - g.x0;
    const near = h.side * (STREET_HALF + 1.5);
    // Picket fence with its gate open, and a path from the gate to the door.
    const piece = (w - GATE) / 2;
    for (const k of [-1, 1]) picket(b, h.x + k * (GATE / 2 + piece / 2), near, piece, true);
    for (const gx of [g.x0, g.x1]) picket(b, gx, (g.z0 + g.z1) / 2, g.z1 - g.z0, false);
    for (let k = 0; k < 6; k++) b.add(G.box, k % 2 ? 0x86d058 : 0x74c048, { x: g.x0 + (w / 6) * (k + 0.5), y: 0.015, z: (g.z0 + g.z1) / 2 }, {}, { x: w / 6, y: 0.02, z: g.z1 - g.z0 });
    b.add(G.box, PAVE, { x: h.x, y: 0.03, z: (g.z0 + g.z1) / 2 }, {}, { x: 1.6, y: 0.04, z: g.z1 - g.z0 });
    b.add(G.box, 0xd8c8a0, { x: h.x, y: 0.03, z: near - h.side * 1.5 }, {}, { x: 1.6, y: 0.04, z: 3 });
    // The house: walls, a pitched roof, a door and windows facing the street.
    const r = h.house;
    b.add(G.box, h.colour, { x: r.x, y: r.h / 2, z: r.z }, {}, { x: r.w, y: r.h, z: r.d });
    b.add(G.prism, 0xb8483a, { x: r.x, y: r.h + 1.6, z: r.z }, { z: Math.PI / 2, x: Math.PI / 2 }, { x: r.d / 2 + 0.8, y: r.w + 0.6, z: 2 });
    const face = r.z - h.side * (r.d / 2 + 0.02);
    b.add(G.box, 0x6a3a22, { x: r.x, y: 1.2, z: face }, {}, { x: 1.4, y: 2.4, z: 0.06 });
    for (const wx of [-r.w / 3, r.w / 3]) for (const y of [1.6, 4.2]) windowOn(b, r.x + wx, y, face, 1.5, 1.2, true, -h.side);
    windowOn(b, r.x, 4.2, face, 1, 1, true, -h.side);
    b.add(G.box, 0xb8b0a0, { x: r.x, y: 0.1, z: face - h.side * 0.4 }, {}, { x: 2, y: 0.2, z: 0.8 });
    b.add(G.box, 0xfff4c0, { x: r.x + 1, y: 2.6, z: face - h.side * 0.08 }, {}, { x: 0.18, y: 0.25, z: 0.12 });
    b.add(G.box, 0x8a3a2a, { x: r.x + r.w / 4, y: r.h + 2.6, z: r.z + h.side * 1 }, {}, { x: 0.8, y: 2, z: 0.8 });
    b.add(G.box, 0x5a5a5e, { x: r.x + r.w / 4, y: r.h + 3.65, z: r.z + h.side * 1 }, {}, { x: 0.95, y: 0.12, z: 0.95 });
    b.add(G.box, 0xe8e4da, { x: r.x, y: r.h - 0.05, z: face - h.side * 0.75 }, {}, { x: r.w + 0.6, y: 0.12, z: 0.12 });
    // The kennel.
    const k = h.kennel;
    b.add(G.box, 0xb8342a, { x: k.x, y: 0.55, z: k.z }, {}, { x: 1.4, y: 1.1, z: 1.4 });
    b.add(G.prism, 0x6a3a22, { x: k.x, y: 1.3, z: k.z }, { z: Math.PI / 2, x: Math.PI / 2 }, { x: 0.9, y: 1.5, z: 0.5 });
    b.add(G.box, 0x1a1410, { x: k.x, y: 0.4, z: k.z - h.side * 0.71 }, {}, { x: 0.6, y: 0.7, z: 0.02 });
    // Flowers along the fence.
    for (let i = 0; i < 5; i++) b.add(G.blob, [0xf05a8a, 0xf2c230, 0xffffff, 0xb070e0][i % 4]!, { x: g.x0 + 1 + rnd() * (w - 2), y: 0.25, z: g.z0 + 0.6 + rnd() * 0.6 }, {}, { x: 0.25, y: 0.2, z: 0.25 });
  }
  for (const c of s.circles) if (c.kind === "tree") tree(b, c.x, c.z, c.r, rnd);
  // The post van.
  const v = s.van;
  b.add(G.box, 0xd8382c, { x: v.x, y: 1.3, z: v.z - 3.9 }, {}, { x: 5, y: 2.2, z: 2.2 });
  b.add(G.box, 0xf2c230, { x: v.x, y: 1.3, z: v.z - 2.78 }, {}, { x: 4.6, y: 0.4, z: 0.04 });
  b.add(G.box, 0x9ac8e8, { x: v.x + 2.51, y: 1.7, z: v.z - 3.9 }, {}, { x: 0.04, y: 0.8, z: 1.8 });
  for (const wx of [-1.6, 1.6]) for (const wz of [-1, 1]) b.add(G.cyl, 0x1a1a1c, { x: v.x + wx, y: 0.4, z: v.z - 3.9 + wz }, { x: Math.PI / 2 }, { x: 0.4, y: 0.25, z: 0.4 });
  root.add(b.build({ fog: true }));
  return root;
}

function picket(b: Batch, x: number, z: number, len: number, alongX: boolean): void {
  for (let t = -len / 2; t <= len / 2 + 0.01; t += 0.5) b.add(G.box, WOOD, { x: alongX ? x + t : x, y: FENCE_H / 2, z: alongX ? z : z + t }, {}, { x: 0.1, y: FENCE_H, z: 0.1 });
  b.add(G.box, WOOD, { x, y: FENCE_H * 0.65, z }, {}, { x: alongX ? len : 0.06, y: 0.1, z: alongX ? 0.06 : len });
}

export function buildTown(t: Town): THREE.Group {
  const root = new THREE.Group();
  ground(root);
  const b = new Batch();
  const rnd = rng(0x70a);
  const span = t.halfW * 2;
  const roads = [...new Set(t.crossings.map((c) => c.x))];
  for (const r of roads) {
    b.add(G.box, ROAD_C, { x: r, y: 0.02, z: 0 }, {}, { x: ROAD, y: 0.04, z: span });
    b.add(G.box, ROAD_C, { x: 0, y: 0.021, z: r }, {}, { x: span, y: 0.04, z: ROAD });
    for (let k = -t.halfW; k < t.halfW; k += 5) {
      b.add(G.box, 0xf4f1e8, { x: r, y: 0.05, z: k }, {}, { x: 0.2, y: 0.02, z: 2.4 });
      b.add(G.box, 0xf4f1e8, { x: k, y: 0.05, z: r }, {}, { x: 2.4, y: 0.02, z: 0.2 });
    }
  }
  for (const bd of t.buildings) {
    const r = bd.rect;
    b.add(G.box, bd.colour, { x: r.x, y: r.h / 2, z: r.z }, {}, { x: r.w, y: r.h, z: r.d });
    // A flat roof with a low lip, a vent, and windows round every floor.
    b.add(G.box, 0x9a9690, { x: r.x, y: r.h + 0.01, z: r.z }, {}, { x: r.w - 0.3, y: 0.02, z: r.d - 0.3 });
    b.add(G.box, 0xb8b4aa, { x: r.x + r.w * 0.25, y: r.h + 0.35, z: r.z - r.d * 0.2 }, {}, { x: 1.2, y: 0.7, z: 1 });
    const block = t.blocks.reduce((a, k) => (Math.hypot(k.x - r.x, k.z - r.z) < Math.hypot(a.x - r.x, a.z - r.z) ? k : a));
    const outX = Math.sign(r.x - block.x);
    const outZ = Math.sign(r.z - block.z);
    const across = Math.max(1, Math.floor((r.w - 1) / 2.4));
    for (const s of [-1, 1]) {
      for (let y = 4.2; y < r.h - 0.8; y += 2.6) {
        for (let i = 0; i < across; i++) {
          const off = -r.w / 2 + (r.w / across) * (i + 0.5);
          windowOn(b, r.x + off, y, r.z + s * (r.d / 2), 1.2, 1.3, true, s);
          windowOn(b, r.x + s * (r.w / 2), y, r.z + off, 1.2, 1.3, false, s);
        }
      }
    }
    // A shop at street level on the sides facing the roads: a big window, a door and a striped awning.
    for (const [alongZ, out] of [[true, outZ], [false, outX]] as const) {
      const fx = alongZ ? r.x : r.x + out * (r.w / 2);
      const fz = alongZ ? r.z + out * (r.d / 2) : r.z;
      windowOn(b, fx + (alongZ ? -1.5 : 0), 1.4, fz + (alongZ ? 0 : -1.5), r.w * 0.45, 1.8, alongZ, out, 0x6a98b8);
      const door = alongZ ? { x: fx + r.w * 0.3, y: 1.1, z: fz + out * 0.04 } : { x: fx + out * 0.04, y: 1.1, z: fz + r.d * 0.3 };
      b.add(G.box, 0x5a3a24, door, {}, alongZ ? { x: 1.1, y: 2.2, z: 0.08 } : { x: 0.08, y: 2.2, z: 1.1 });
      for (let k = 0; k < 6; k++) {
        const along = -r.w * 0.4 + (r.w * 0.8 / 6) * (k + 0.5);
        b.add(G.box, k % 2 ? 0xf4f1e8 : bd.colour === 0xe8e4da ? 0x2f6fb5 : 0xd8382c, alongZ ? { x: fx + along, y: 2.75, z: fz + out * 0.55 } : { x: fx + out * 0.55, y: 2.75, z: fz + along }, alongZ ? { x: out * 0.35 } : { z: -out * 0.35 }, alongZ ? { x: r.w * 0.8 / 6, y: 0.06, z: 1.1 } : { x: 1.1, y: 0.06, z: r.d * 0.8 / 6 });
      }
    }
    // A parapet round the roof, and now and then a water tank or a dish.
    for (const s of [-1, 1]) {
      b.add(G.box, 0xb8b4aa, { x: r.x, y: r.h + 0.15, z: r.z + s * (r.d / 2 - 0.1) }, {}, { x: r.w, y: 0.3, z: 0.2 });
      b.add(G.box, 0xb8b4aa, { x: r.x + s * (r.w / 2 - 0.1), y: r.h + 0.15, z: r.z }, {}, { x: 0.2, y: 0.3, z: r.d });
    }
    if (rnd() < 0.3) {
      b.add(G.cyl, 0x8a6a48, { x: r.x - r.w * 0.25, y: r.h + 1.6, z: r.z + r.d * 0.2 }, {}, { x: 0.9, y: 1.6, z: 0.9 });
      for (const sx of [-0.6, 0.6]) b.add(G.box, 0x5a5a5e, { x: r.x - r.w * 0.25 + sx, y: r.h + 0.4, z: r.z + r.d * 0.2 }, {}, { x: 0.1, y: 0.8, z: 0.1 });
    } else if (rnd() < 0.4) b.add(G.blob, 0xe8e4da, { x: r.x - r.w * 0.3, y: r.h + 0.6, z: r.z - r.d * 0.3 }, { x: -0.8 }, { x: 0.45, y: 0.12, z: 0.45 });
  }
  for (const l of t.ladders) {
    for (const s of [-0.35, 0.35]) b.add(G.box, 0xd8a030, { x: l.x + s, y: l.top / 2, z: l.z }, {}, { x: 0.08, y: l.top + 0.8, z: 0.08 });
    for (let y = 0.4; y < l.top + 0.6; y += 0.45) b.add(G.box, 0xd8a030, { x: l.x, y, z: l.z }, {}, { x: 0.7, y: 0.06, z: 0.06 });
  }
  for (const br of t.bridges) {
    b.add(G.box, 0xa07a4a, { x: br.x, y: br.h - 0.08, z: br.z }, {}, { x: br.w, y: 0.16, z: br.d });
    const alongX = br.w > br.d;
    for (const s of [-1, 1]) b.add(G.box, 0x7a5a3a, { x: br.x + (alongX ? 0 : s * 0.75), y: br.h + 0.5, z: br.z + (alongX ? s * 0.75 : 0) }, {}, { x: alongX ? br.w : 0.06, y: 0.06, z: alongX ? 0.06 : br.d });
  }
  for (const p of t.parks) b.add(G.box, 0x6ab840, { x: p.x, y: 0.03, z: p.z }, {}, { x: BLOCK - PAVEMENT * 2, y: 0.04, z: BLOCK - PAVEMENT * 2 });
  // A raised pavement round every block, with a kerb.
  for (const k of t.blocks) {
    for (const s of [-1, 1]) {
      b.add(G.box, PAVE, { x: k.x, y: 0.08, z: k.z + s * (BLOCK / 2 - PAVEMENT / 2) }, {}, { x: BLOCK, y: 0.16, z: PAVEMENT });
      b.add(G.box, PAVE, { x: k.x + s * (BLOCK / 2 - PAVEMENT / 2), y: 0.08, z: k.z }, {}, { x: PAVEMENT, y: 0.16, z: BLOCK });
    }
    // A street lamp on each corner.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = k.x + sx * (BLOCK / 2 - 0.4);
      const z = k.z + sz * (BLOCK / 2 - 0.4);
      b.add(G.cyl, 0x3a3c40, { x, y: 2.5, z }, {}, { x: 0.08, y: 5, z: 0.08 });
      b.add(G.box, 0xfff4c0, { x, y: 5, z }, {}, { x: 0.4, y: 0.15, z: 0.4 });
    }
  }
  // Zebra crossings on every side of every crossing.
  for (const x of roads) for (const z of roads) {
    for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) {
      b.add(G.box, 0xf4f1e8, { x: x + i * 1.3, y: 0.05, z: z + s * (ROAD / 2 + 0.2) }, {}, { x: 0.6, y: 0.02, z: 1.4 });
      b.add(G.box, 0xf4f1e8, { x: x + s * (ROAD / 2 + 0.2), y: 0.05, z: z + i * 1.3 }, {}, { x: 1.4, y: 0.02, z: 0.6 });
    }
  }
  for (const c of t.circles) if (c.kind === "tree") tree(b, c.x, c.z, c.r, rnd);
  root.add(b.build({ fog: true }));
  return root;
}

export interface RestaurantView {
  r: Restaurant;
  walls: THREE.Group;
  roof: THREE.Group;
}

/** The Burger Barns and Chicken Shacks: walls with a doorway, tables and a counter inside, and a big sign on the roof that lifts off with it. */
export function buildRestaurants(t: Town): RestaurantView[] {
  return t.restaurants.map((r) => {
    const burger = r.kind === "burger";
    const wb = new Batch();
    const wall = burger ? 0xd8382c : 0xf4f1e8;
    const trim = burger ? 0xf2c230 : 0xc8281e;
    const north = r.z - r.d / 2;
    const piece = (r.w - DOOR) / 2;
    for (const s of [-1, 1]) wb.add(G.box, wall, { x: r.x + s * (DOOR / 2 + piece / 2), y: r.h / 2, z: north + 0.2 }, {}, { x: piece, y: r.h, z: 0.4 });
    wb.add(G.box, wall, { x: r.x, y: r.h / 2, z: r.z + r.d / 2 - 0.2 }, {}, { x: r.w, y: r.h, z: 0.4 });
    for (const s of [-1, 1]) wb.add(G.box, wall, { x: r.x + s * (r.w / 2 - 0.2), y: r.h / 2, z: r.z }, {}, { x: 0.4, y: r.h, z: r.d });
    // Stripes for the chicken shack, a yellow band for the burger barn, and big windows either side of the door.
    for (let i = 0; i < (burger ? 1 : 6); i++) wb.add(G.box, trim, { x: r.x - r.w / 2 + (burger ? r.w / 2 : 0.6 + i * (r.w - 1.2) / 5), y: burger ? r.h - 0.5 : r.h / 2, z: north - 0.02 }, {}, { x: burger ? r.w : 0.5, y: burger ? 0.6 : r.h, z: 0.04 });
    for (const s of [-1, 1]) wb.add(G.box, 0x9ad0f0, { x: r.x + s * (DOOR / 2 + piece / 2), y: 1.8, z: north - 0.03 }, {}, { x: piece - 1, y: 1.6, z: 0.04 });
    // Inside: a tiled floor, a counter at the back, and tables.
    wb.add(G.box, 0xf4ead8, { x: r.x, y: 0.03, z: r.z }, {}, { x: r.w - 0.8, y: 0.04, z: r.d - 0.8 });
    wb.add(G.box, trim, { x: r.x, y: 0.55, z: r.z + r.d / 2 - 1.6 }, {}, { x: r.w - 3, y: 1.1, z: 0.8 });
    for (const tx of [-3, 0, 3]) {
      wb.add(G.cyl, 0xe8e4da, { x: r.x + tx, y: 0.75, z: r.z }, {}, { x: 0.7, y: 0.06, z: 0.7 });
      wb.add(G.cyl, 0x7a7a7a, { x: r.x + tx, y: 0.38, z: r.z }, {}, { x: 0.06, y: 0.75, z: 0.06 });
    }
    const walls = wb.build({ fog: true });
    const rb = new Batch();
    rb.add(G.box, burger ? 0x8a2a1e : 0x5a5a5e, { x: r.x, y: r.h + 0.15, z: r.z }, {}, { x: r.w + 0.4, y: 0.3, z: r.d + 0.4 });
    if (burger) {
      // A big burger on the roof: bun, lettuce, patty, bun.
      const y = r.h + 1.6;
      rb.add(G.cyl, 0xe0a050, { x: r.x, y: y - 0.7, z: r.z }, {}, { x: 1.6, y: 0.4, z: 1.6 });
      rb.add(G.cyl, 0x6ab840, { x: r.x, y: y - 0.4, z: r.z }, {}, { x: 1.75, y: 0.15, z: 1.75 });
      rb.add(G.cyl, 0x6a3a1a, { x: r.x, y: y - 0.2, z: r.z }, {}, { x: 1.65, y: 0.35, z: 1.65 });
      rb.add(G.blob, 0xe0a050, { x: r.x, y: y + 0.1, z: r.z }, {}, { x: 1.6, y: 0.8, z: 1.6 });
    } else {
      // A giant drumstick.
      const y = r.h + 1.4;
      rb.add(G.blob, 0xc8782a, { x: r.x, y, z: r.z }, { z: 0.6 }, { x: 1.4, y: 1, z: 1 });
      rb.add(G.cyl, 0xf4ead8, { x: r.x + 1.2, y: y - 0.7, z: r.z }, { z: 0.6 }, { x: 0.18, y: 1.2, z: 0.18 });
      rb.add(G.blob, 0xf4ead8, { x: r.x + 1.6, y: y - 1.2, z: r.z }, {}, { x: 0.3, y: 0.3, z: 0.3 });
    }
    const roof = rb.build({ fog: true });
    return { r, walls, roof };
  });
}

/** The lamps at one crossing: red, amber and green for each way through it. */
export interface LightView {
  crossing: number;
  lamps: Record<Axis, THREE.Mesh[]>;
}

const LAMP_ON = [0xff3a2a, 0xffb020, 0x3aff5a].map((c) => new THREE.MeshBasicMaterial({ color: c }));
const LAMP_OFF = [0x4a1a16, 0x4a3a12, 0x123a18].map((c) => new THREE.MeshBasicMaterial({ color: c }));

/** A traffic light on a corner of every crossing, one head facing each road. */
export function buildLights(t: Town): { root: THREE.Group; views: LightView[] } {
  const root = new THREE.Group();
  const pole = toon(0x2a2c30);
  const views: LightView[] = [];
  t.roads.forEach((x, ix) => {
    t.roads.forEach((z, iz) => {
      const crossing = ix * t.roads.length + iz;
      const px = x + ROAD / 2 + 0.6;
      const pz = z + ROAD / 2 + 0.6;
      const p = new THREE.Mesh(G.cyl, pole);
      p.scale.set(0.1, 3.6, 0.1);
      p.position.set(px, 1.8, pz);
      root.add(p);
      const lamps = { ns: [] as THREE.Mesh[], ew: [] as THREE.Mesh[] };
      for (const axis of ["ns", "ew"] as const) {
        const head = new THREE.Group();
        head.position.set(px, 3.2, pz);
        head.rotation.y = axis === "ns" ? 0 : Math.PI / 2;
        const box = new THREE.Mesh(G.box, pole);
        box.scale.set(0.35, 1, 0.3);
        head.add(box);
        for (let i = 0; i < 3; i++) {
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), LAMP_OFF[i]!);
          lamp.position.set(0, 0.3 - i * 0.3, 0.16);
          head.add(lamp);
          lamps[axis].push(lamp);
        }
        root.add(head);
      }
      views.push({ crossing, lamps });
    });
  });
  return { root, views };
}

/** Light each lamp that should be lit. */
export function showLights(views: LightView[], clock: number): void {
  for (const v of views) {
    for (const axis of ["ns", "ew"] as const) {
      const light = lightAt(clock, v.crossing, axis);
      const on = light === "red" ? 0 : light === "amber" ? 1 : 2;
      v.lamps[axis].forEach((m, i) => (m.material = i === on ? LAMP_ON[i]! : LAMP_OFF[i]!));
    }
  }
}
