import * as THREE from "three";
import { Batch } from "../gods/batch";
import { toon } from "../gods/toon";
import { rng, WALL } from "../army/missions";
import { PAD_R, SIDEWALK, STREET, streetsOf, type City, type Shop } from "./city";

/**
 * The city at dusk: streets and sidewalks, tall buildings with rows of
 * windows (a few still lit), shops you can walk into, parks, burnt-out cars,
 * street lamps, and the helipad. Everything that never moves is merged into
 * one `Batch`; only the shops are drawn on their own, so their roofs can lift
 * off while you are inside.
 */

export const SKY = 0x8a8f9a;
export const GROUND = 0x34363a;

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  blob: new THREE.IcosahedronGeometry(1, 1),
  disc: new THREE.CylinderGeometry(1, 1, 1, 32),
};

const ASPHALT = 0x34363a;
const PAVEMENT = 0x86847e;
const LINE = 0xd8c050;
const FACADES = [0x8a7a6a, 0x6a7078, 0x9a8a72, 0x5e626a, 0x7a5a4a];
const WINDOW = 0x262c34;
const LIT = 0xffd890;

export interface ShopView {
  shop: Shop;
  roof: THREE.Group;
  walls: THREE.Group;
}

export function buildCity(c: City): { root: THREE.Group; shops: ShopView[] } {
  const b = new Batch();
  const rnd = rng(c.level.seed ^ 0xc17e);
  const root = new THREE.Group();

  // The ground, and a wide skirt of it out to the horizon.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), toon(ASPHALT));
  ground.receiveShadow = true;
  root.add(ground);

  // Yellow lines down the middle of every street.
  const { xs, zs } = streetsOf(c.halfW, c.halfL);
  for (const x of xs) for (let z = -c.halfL + 2; z < c.halfL - 2; z += 6) b.add(G.box, LINE, { x, y: 0.02, z }, {}, { x: 0.25, y: 0.02, z: 3 });
  for (const z of zs) for (let x = -c.halfW + 2; x < c.halfW - 2; x += 6) b.add(G.box, LINE, { x, y: 0.02, z }, {}, { x: 3, y: 0.02, z: 0.25 });
  // Zebra crossings at every crossing of the middle avenue.
  for (const z of zs) for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) b.add(G.box, 0xe8e4da, { x: i * 1.3, y: 0.025, z: z + s * (STREET / 2 + 1.2) }, {}, { x: 0.7, y: 0.02, z: 2 });

  // A raised sidewalk round every block.
  for (const k of c.blocks) {
    b.add(G.box, PAVEMENT, { x: k.x, y: 0.08, z: k.z }, {}, { x: k.w, y: 0.16, z: k.d });
    if (k.kind === "park") b.add(G.box, 0x5a7a3e, { x: k.x, y: 0.17, z: k.z }, {}, { x: k.w - SIDEWALK * 2, y: 0.04, z: k.d - SIDEWALK * 2 });
    if (k.kind === "lot") {
      b.add(G.box, ASPHALT, { x: k.x, y: 0.17, z: k.z }, {}, { x: k.w - SIDEWALK * 2, y: 0.04, z: k.d - SIDEWALK * 2 });
      for (let i = -3; i <= 3; i++) b.add(G.box, 0xe8e4da, { x: k.x + i * 3.2, y: 0.2, z: k.z }, {}, { x: 0.12, y: 0.02, z: 5 });
    }
  }

  // The squares at both ends.
  b.add(G.box, 0x7a7872, { x: 0, y: 0.06, z: c.pad.z }, {}, { x: c.halfW * 2, y: 0.12, z: 30 });
  b.add(G.box, 0x7a7872, { x: 0, y: 0.06, z: c.start.z }, {}, { x: c.halfW * 2, y: 0.12, z: 14 });

  for (const k of c.buildings) building(b, k, rnd);
  for (const t of c.trees) {
    b.add(G.cyl, 0x5a4028, { x: t.x, y: 1.4, z: t.z }, {}, { x: 0.22, y: 2.8, z: 0.22 });
    b.add(G.blob, 0x3e6a32, { x: t.x, y: 3.6, z: t.z }, { y: rnd() * 3 }, { x: t.r * 1.6, y: t.r * 1.4, z: t.r * 1.6 });
  }
  for (const l of c.lamps) {
    b.add(G.cyl, 0x2a2c30, { x: l.x, y: 3, z: l.z }, {}, { x: 0.1, y: 6, z: 0.1 });
    b.add(G.box, 0x2a2c30, { x: l.x, y: 6, z: l.z }, {}, { x: 0.6, y: 0.18, z: 0.6 });
    b.add(G.box, LIT, { x: l.x, y: 5.88, z: l.z }, {}, { x: 0.45, y: 0.06, z: 0.45 });
  }
  for (const k of c.wrecks) wreck(b, k.x, k.z, k.yaw);
  for (const r of c.rects) {
    // The parking lots' low walls; everything else drawn above has its own shape.
    if (r.kind === "wall" && r.h === 1) b.add(G.box, 0x9a968c, { x: r.x, y: r.h / 2, z: r.z }, {}, { x: r.w, y: r.h, z: r.d });
  }

  // The helipad: a concrete ring with a yellow H, and lights round its edge.
  b.add(G.disc, 0x9a988e, { x: c.pad.x, y: 0.14, z: c.pad.z }, {}, { x: PAD_R + 1, y: 0.1, z: PAD_R + 1 });
  b.add(G.disc, 0xf2c230, { x: c.pad.x, y: 0.16, z: c.pad.z }, {}, { x: PAD_R, y: 0.1, z: PAD_R });
  b.add(G.disc, 0x9a988e, { x: c.pad.x, y: 0.18, z: c.pad.z }, {}, { x: PAD_R - 0.4, y: 0.1, z: PAD_R - 0.4 });
  for (const [x, w, d] of [[-1.4, 0.6, 4.4], [1.4, 0.6, 4.4], [0, 2.4, 0.6]] as const) b.add(G.box, 0xf2c230, { x: c.pad.x + x, y: 0.24, z: c.pad.z }, {}, { x: w, y: 0.02, z: d });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.add(G.cyl, 0x7aff8a, { x: c.pad.x + Math.sin(a) * (PAD_R + 0.6), y: 0.3, z: c.pad.z + Math.cos(a) * (PAD_R + 0.6) }, {}, { x: 0.15, y: 0.2, z: 0.15 });
  }

  // The city goes on past where you can walk: more buildings, fading into the haze.
  for (let i = 0; i < 90; i++) {
    const side = i % 4;
    const along = (rnd() * 2 - 1) * (side < 2 ? c.halfL + 40 : c.halfW + 40);
    const out = 10 + rnd() * 60;
    const x = side === 0 ? -c.halfW - out : side === 1 ? c.halfW + out : along;
    const z = side < 2 ? along : side === 2 ? -c.halfL - out : c.halfL + out;
    building(b, { x, z, w: 12 + rnd() * 14, d: 12 + rnd() * 14, h: 12 + rnd() * 40, look: Math.floor(rnd() * 4) }, rnd);
  }
  // A fence of crashed cars and barriers across both ends, so the edge reads as a barricade.
  for (const z of [-c.halfL - 1, c.halfL + 1]) for (let x = -c.halfW; x <= c.halfW; x += 3) b.add(G.box, x % 6 === 0 ? 0xd8382c : 0xe8e4da, { x, y: 0.5, z }, {}, { x: 2.8, y: 1, z: 0.5 });
  for (const x of [-c.halfW - 1, c.halfW + 1]) for (let z = -c.halfL; z <= c.halfL; z += 3) b.add(G.box, z % 6 === 0 ? 0xd8382c : 0xe8e4da, { x, y: 0.5, z }, {}, { x: 0.5, y: 1, z: 2.8 });

  root.add(b.build({ fog: true }));
  const shops = c.shops.map((s) => shopView(s, rnd));
  for (const s of shops) root.add(s.walls, s.roof);
  return { root, shops };
}

/** A building: a block of its facade colour, a band of windows per floor on every side, and kit on the roof. */
function building(b: Batch, k: { x: number; z: number; w: number; d: number; h: number; look: number }, rnd: () => number): void {
  const wall = FACADES[k.look % FACADES.length]!;
  b.add(G.box, wall, { x: k.x, y: k.h / 2, z: k.z }, {}, { x: k.w, y: k.h, z: k.d });
  b.add(G.box, 0x4a4c50, { x: k.x, y: k.h + 0.2, z: k.z }, {}, { x: k.w + 0.3, y: 0.4, z: k.d + 0.3 });
  for (let y = 3; y < k.h - 1; y += 3.2) {
    const lit = rnd() < 0.08;
    const colour = lit ? LIT : WINDOW;
    b.add(G.box, colour, { x: k.x, y, z: k.z - k.d / 2 - 0.02 }, {}, { x: k.w - 1.2, y: 1.2, z: 0.06 });
    b.add(G.box, rnd() < 0.08 ? LIT : WINDOW, { x: k.x, y, z: k.z + k.d / 2 + 0.02 }, {}, { x: k.w - 1.2, y: 1.2, z: 0.06 });
    b.add(G.box, rnd() < 0.08 ? LIT : WINDOW, { x: k.x - k.w / 2 - 0.02, y, z: k.z }, {}, { x: 0.06, y: 1.2, z: k.d - 1.2 });
    b.add(G.box, rnd() < 0.08 ? LIT : WINDOW, { x: k.x + k.w / 2 + 0.02, y, z: k.z }, {}, { x: 0.06, y: 1.2, z: k.d - 1.2 });
  }
  // Air conditioners and a water tank on the roof.
  for (let i = 0; i < 2; i++) b.add(G.box, 0x9a9a96, { x: k.x + (rnd() - 0.5) * k.w * 0.6, y: k.h + 0.9, z: k.z + (rnd() - 0.5) * k.d * 0.6 }, {}, { x: 1.6, y: 1.1, z: 1.4 });
  if (rnd() < 0.4) b.add(G.cyl, 0x6a5040, { x: k.x + k.w * 0.2, y: k.h + 1.6, z: k.z - k.d * 0.2 }, {}, { x: 1.2, y: 2.4, z: 1.2 });
}

/** A burnt-out car: charred body and cabin, sitting on its rims. */
function wreck(b: Batch, x: number, z: number, yaw: number): void {
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const at = (lx: number, y: number, lz: number): { x: number; y: number; z: number } => ({ x: x + lx * c + lz * s, y, z: z - lx * s + lz * c });
  b.add(G.box, 0x3a2e28, at(0, 0.6, 0), { y: yaw }, { x: 1.9, y: 0.7, z: 4.2 });
  b.add(G.box, 0x2a2422, at(0, 1.2, -0.25), { y: yaw, z: 0.05 }, { x: 1.7, y: 0.55, z: 2.1 });
  b.add(G.box, 0x5a3a24, at(0, 0.98, 1.4), { y: yaw }, { x: 1.7, y: 0.06, z: 1.1 });
  for (const lx of [-0.9, 0.9]) for (const lz of [-1.35, 1.35]) b.add(G.cyl, 0x1a1a1c, at(lx, 0.3, lz), { y: yaw, z: Math.PI / 2 }, { x: 0.3, y: 0.2, z: 0.3 });
}

/** A shop, on its own: walls, a big front window, a sign over the door, shelves inside, and a roof that lifts while you are in. */
function shopView(s: Shop, rnd: () => number): ShopView {
  const wb = new Batch();
  const colour = [0xd8c8a8, 0xc8d0d8, 0xe0c0b0][Math.floor(rnd() * 3)]!;
  const t = WALL;
  const at = (x: number, z: number, w: number, d: number, h: number, y = h / 2, col = colour): void => wb.add(G.box, col, { x: s.x + x, y, z: s.z + z }, {}, { x: w, y: h, z: d });
  at(0, -s.d / 2 + t / 2, s.w, t, s.h);
  at(0, s.d / 2 - t / 2, s.w, t, s.h);
  at(-s.door * (s.w / 2 - t / 2), 0, t, s.d, s.h);
  const gap = 2.4 * 1.5;
  const piece = (s.d - gap) / 2;
  for (const k of [-1, 1]) {
    at(s.door * (s.w / 2 - t / 2), k * (gap / 2 + piece / 2), t, piece, s.h);
    // The front window, cracked dark glass.
    at(s.door * (s.w / 2 + 0.01), k * (gap / 2 + piece / 2), 0.06, piece - 0.8, 2, 1.8, 0x3a4a5a);
  }
  at(s.door * (s.w / 2 - t / 2), 0, t, gap, s.h - 3, 3 + (s.h - 3) / 2);
  // The sign over the door, in the shop's own colour.
  at(s.door * (s.w / 2 + 0.15), 0, 0.2, gap + 2, 0.9, s.h - 0.6, [0xd8382c, 0x2f6fb5, 0x3f8a2e, 0xf2c230][Math.floor(rnd() * 4)]!);
  // A tiled floor, the shelves down the back, and an overturned one.
  at(0, 0, s.w - t * 2, s.d - t * 2, 0.04, 0.2, 0xb8b0a0);
  at(-s.door * (s.w / 2 - 1.2), 0, 0.8, s.d - 3, 1.8, 0.9, 0x6a4e2a);
  at(0, -s.d / 4 + 0.6, s.w * 0.4, 0.5, 0.4, 0.22, 0x6a4e2a);
  const walls = wb.build({ fog: true });
  const rb = new Batch();
  rb.add(G.box, 0x5a5a5e, { x: s.x, y: s.h + 0.15, z: s.z }, {}, { x: s.w + 0.3, y: 0.3, z: s.d + 0.3 });
  const roof = rb.build({ fog: true });
  return { shop: s, roof, walls };
}

export function insideShop(s: Shop, x: number, z: number): boolean {
  return Math.abs(x - s.x) < s.w / 2 && Math.abs(z - s.z) < s.d / 2;
}
