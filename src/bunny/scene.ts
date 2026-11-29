import * as THREE from "three";
import { Batch } from "../gods/batch";
import { toon } from "../gods/toon";
import { rng } from "../army/missions";
import { GATE_H, type Dungeon } from "./dungeon";
import { HALF, type Farm } from "./farm";

/**
 * A sunny farm: green grass, brown fields in rows, a white farmhouse, a red
 * barn, fences, hedges, a pond, burrow holes, and the dungeon under the barn,
 * which is drawn off to one side of the map where the camera goes when you
 * are caught. Everything that never moves is merged into one `Batch`; the
 * carrots are instanced, so a pulled one is a matrix squashed to nothing.
 */

export const SKY = 0x9fd4f4;
export const GRASS = 0x7ab84a;
/** Where the dungeon cell is built: far off the farm, out of sight under the fog. */
export const CELL = { x: 0, z: 400 };

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  blob: new THREE.IcosahedronGeometry(1, 1),
  cone: new THREE.ConeGeometry(1, 1, 12),
  prism: new THREE.CylinderGeometry(1, 1, 1, 3),
};

const SOIL = 0x8a5a34;
const ROW = 0x6e4426;
const WOOD = 0xb08a5a;
const HEDGE = 0x3e7a32;

export interface FarmView {
  root: THREE.Group;
  /** Squash the carrot at this index, once it has been pulled. */
  pull(i: number): void;
}

export function buildFarm(f: Farm): FarmView {
  const b = new Batch();
  const rnd = rng(0xfa53);
  const root = new THREE.Group();

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200).rotateX(-Math.PI / 2), toon(GRASS));
  ground.receiveShadow = true;
  root.add(ground);

  for (const k of f.fields) {
    b.add(G.box, SOIL, { x: k.x, y: 0.03, z: k.z }, {}, { x: k.w, y: 0.06, z: k.d });
    for (let z = k.z - k.d / 2 + 2; z <= k.z + k.d / 2 - 2; z += 2.4) b.add(G.box, ROW, { x: k.x, y: 0.08, z }, {}, { x: k.w - 2, y: 0.08, z: 0.7 });
  }
  for (const r of f.rects) {
    if (r.kind !== "wall") continue;
    if (r.h < 1.2) fenceRun(b, r.x, r.z, r.w, r.d);
    else {
      b.add(G.box, HEDGE, { x: r.x, y: r.h / 2, z: r.z }, {}, { x: r.w, y: r.h, z: r.d });
      const long = Math.max(r.w, r.d);
      for (let t = -long / 2 + 0.8; t < long / 2; t += 1.4) {
        const x = r.w > r.d ? r.x + t : r.x;
        const z = r.w > r.d ? r.z : r.z + t;
        b.add(G.blob, 0x4a8a3a, { x, y: r.h - 0.05, z }, { y: rnd() * 3 }, { x: 0.8, y: 0.45, z: 0.8 });
      }
    }
  }
  // A white picket fence all the way round.
  for (const s of [-1, 1]) {
    fenceRun(b, 0, s * HALF, HALF * 2, 0.2, 0xf4f1e8);
    fenceRun(b, s * HALF, 0, 0.2, HALF * 2, 0xf4f1e8);
  }

  farmhouse(b, f);
  barn(b, f);

  // The pond, with reeds.
  const p = f.pond;
  b.add(G.cyl, 0x8a7a5a, { x: p.x, y: 0.03, z: p.z }, {}, { x: p.w / 2 + 0.6, y: 0.05, z: p.d / 2 + 0.6 });
  b.add(G.cyl, 0x4a9ad0, { x: p.x, y: 0.06, z: p.z }, {}, { x: p.w / 2, y: 0.05, z: p.d / 2 });
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2;
    b.add(G.cyl, 0x5a8a3a, { x: p.x + Math.cos(a) * (p.w / 2), y: 0.5, z: p.z + Math.sin(a) * (p.d / 2) }, {}, { x: 0.04, y: 1, z: 0.04 });
  }

  for (const t of f.trees) {
    b.add(G.cyl, 0x6a4a2a, { x: t.x, y: 1.5, z: t.z }, {}, { x: 0.3, y: 3, z: 0.3 });
    b.add(G.blob, 0x4e8e3a, { x: t.x, y: 4, z: t.z }, { y: rnd() * 3 }, { x: t.r * 2.2, y: t.r * 1.9, z: t.r * 2.2 });
    b.add(G.blob, 0x5a9e44, { x: t.x + 0.4, y: 4.8, z: t.z - 0.3 }, { y: rnd() * 3 }, { x: t.r * 1.4, y: t.r * 1.2, z: t.r * 1.4 });
  }

  // The scarecrow in the west field, the farmer's spare hat on its head (until it is stolen).
  const sc = f.circles.find((c) => c.kind === "rock")!;
  b.add(G.cyl, WOOD, { x: sc.x, y: 1.1, z: sc.z }, {}, { x: 0.07, y: 2.2, z: 0.07 });
  b.add(G.box, WOOD, { x: sc.x, y: 1.6, z: sc.z }, {}, { x: 1.6, y: 0.08, z: 0.08 });
  b.add(G.box, 0x9a4a3a, { x: sc.x, y: 1.45, z: sc.z }, {}, { x: 0.55, y: 0.6, z: 0.3 });
  b.add(G.blob, 0xe8d8a0, { x: sc.x, y: 2.05, z: sc.z }, {}, { x: 0.22, y: 0.24, z: 0.22 });

  // A pumpkin patch beside the barn, round the prize one.
  const pk = f.things.pumpkin;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = 2.4 + rnd();
    b.add(G.blob, 0xe8781a, { x: pk.x + Math.cos(a) * r, y: 0.25, z: pk.z + Math.sin(a) * r }, { y: rnd() }, { x: 0.35, y: 0.28, z: 0.35 });
  }

  // Burrow holes: a dark hole in a ring of dug-up earth.
  for (const h of f.holes) hole(b, h.x, h.z, 0.9);
  // Home: a big burrow under a mound, with a little sign.
  const hm = f.home;
  b.add(G.blob, 0x6a8a3a, { x: hm.x, y: 0, z: hm.z + 3.2 }, {}, { x: 3, y: 1.4, z: 2 });
  hole(b, hm.x, hm.z, 1.3);
  b.add(G.cyl, WOOD, { x: hm.x + 2.4, y: 0.6, z: hm.z }, {}, { x: 0.06, y: 1.2, z: 0.06 });
  b.add(G.box, 0xf4e8c8, { x: hm.x + 2.4, y: 1.15, z: hm.z }, {}, { x: 1, y: 0.5, z: 0.08 });
  b.add(G.box, 0xf07a1a, { x: hm.x + 2.4, y: 1.15, z: hm.z - 0.05 }, { z: 0.6 }, { x: 0.5, y: 0.1, z: 0.04 });

  root.add(b.build({ fog: true }));

  // The carrots: two instanced meshes, the roots and their leaves.
  const roots = new THREE.InstancedMesh(new THREE.ConeGeometry(0.07, 0.2, 8).rotateX(Math.PI).translate(0, 0.12, 0), toon(0xf07a1a), f.carrots.length);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(0.14, 0.4, 6).translate(0, 0.38, 0), toon(0x4a9a3a), f.carrots.length);
  const m = new THREE.Matrix4();
  f.carrots.forEach((c, i) => {
    m.makeRotationY(i * 1.7).setPosition(c.x, 0, c.z);
    roots.setMatrixAt(i, m);
    leaves.setMatrixAt(i, m);
  });
  roots.castShadow = leaves.castShadow = true;
  root.add(roots, leaves);
  const gone = new THREE.Matrix4().makeScale(0, 0, 0);
  return {
    root,
    pull(i) {
      roots.setMatrixAt(i, gone);
      leaves.setMatrixAt(i, gone);
      roots.instanceMatrix.needsUpdate = true;
      leaves.instanceMatrix.needsUpdate = true;
    },
  };
}

function fenceRun(b: Batch, x: number, z: number, w: number, d: number, colour = WOOD): void {
  const along = w > d;
  const len = along ? w : d;
  for (let t = -len / 2; t <= len / 2 + 0.01; t += 2) b.add(G.box, colour, { x: along ? x + t : x, y: 0.55, z: along ? z : z + t }, {}, { x: 0.14, y: 1.1, z: 0.14 });
  for (const y of [0.45, 0.85]) b.add(G.box, colour, { x, y, z }, {}, { x: along ? len : 0.08, y: 0.1, z: along ? 0.08 : len });
}

function hole(b: Batch, x: number, z: number, r: number): void {
  b.add(G.blob, 0x7a5232, { x, y: 0, z }, {}, { x: r * 1.5, y: 0.3, z: r * 1.5 });
  b.add(G.cyl, 0x1a120c, { x, y: 0.12, z }, {}, { x: r, y: 0.2, z: r });
}

function farmhouse(b: Batch, f: Farm): void {
  const h = f.house;
  const wall = 0xf4f1e8;
  b.add(G.box, wall, { x: h.x, y: h.h / 2, z: h.z }, {}, { x: h.w, y: h.h, z: h.d });
  // A pitched red roof, its ridge running east to west.
  b.add(G.prism, 0xb83a2c, { x: h.x, y: h.h + 2, z: h.z }, { z: Math.PI / 2, x: Math.PI / 2 }, { x: h.d / 2 + 1.4, y: h.w + 1, z: 2.6 });
  b.add(G.box, 0xa83228, { x: h.x + h.w / 3, y: h.h + 3, z: h.z - 2 }, {}, { x: 1, y: 3, z: 1 });
  const front = h.z + h.d / 2;
  // Porch, door, and windows with green shutters.
  b.add(G.box, WOOD, { x: h.x, y: 0.2, z: front + 1.4 }, {}, { x: h.w - 2, y: 0.4, z: 2.8 });
  for (const s of [-1, 1]) b.add(G.cyl, wall, { x: h.x + s * (h.w / 2 - 1.5), y: 1.8, z: front + 2.5 }, {}, { x: 0.15, y: 3.6, z: 0.15 });
  b.add(G.box, 0xb83a2c, { x: h.x, y: 3.7, z: front + 1.4 }, {}, { x: h.w - 1.4, y: 0.2, z: 3.2 });
  b.add(G.box, 0x6a3a22, { x: h.x, y: 1.3, z: front + 0.03 }, {}, { x: 1.6, y: 2.6, z: 0.06 });
  for (const x of [-7, -3.5, 3.5, 7]) {
    for (const y of [2, 5.6]) {
      b.add(G.box, 0x9ac8e8, { x: h.x + x, y, z: front + 0.03 }, {}, { x: 1.4, y: 1.4, z: 0.06 });
      for (const s of [-1, 1]) b.add(G.box, 0x3e7a4a, { x: h.x + x + s * 1, y, z: front + 0.04 }, {}, { x: 0.5, y: 1.5, z: 0.06 });
    }
  }
  // The windowsill the pie cools on, and the table the lunch is on.
  b.add(G.box, WOOD, { x: f.things.pie.x, y: 0.45, z: f.things.pie.z }, {}, { x: 1.4, y: 0.9, z: 0.9 });
  b.add(G.box, WOOD, { x: f.things.sandwich.x, y: 0.45, z: f.things.sandwich.z }, {}, { x: 1.2, y: 0.9, z: 0.9 });
}

function barn(b: Batch, f: Farm): void {
  const k = f.barn;
  const red = 0xb8342a;
  const trim = 0xf4f1e8;
  b.add(G.box, red, { x: k.x, y: k.h * 0.35, z: k.z }, {}, { x: k.w, y: k.h * 0.7, z: k.d });
  b.add(G.prism, 0x5a4a44, { x: k.x, y: k.h * 0.7 + 2.2, z: k.z }, { x: Math.PI / 2 }, { x: k.w / 2 + 1.6, y: k.d + 1, z: 3.2 });
  // Big doors on the west side, white crosses on them.
  const wx = k.x - k.w / 2 - 0.04;
  b.add(G.box, 0x9a2a22, { x: wx, y: 2.6, z: k.z }, {}, { x: 0.08, y: 5.2, z: 7 });
  for (const s of [-1, 1]) b.add(G.box, trim, { x: wx - 0.02, y: 2.6, z: k.z + s * 1.75 }, { x: s * 0.62 }, { x: 0.05, y: 6, z: 0.25 });
  b.add(G.box, trim, { x: wx - 0.02, y: 5.2, z: k.z }, {}, { x: 0.06, y: 0.25, z: 7.2 });
  // A hook by the door for the keys.
  b.add(G.box, WOOD, { x: f.things.keys.x, y: 0.4, z: f.things.keys.z }, {}, { x: 0.8, y: 0.8, z: 0.8 });
}

export interface DungeonView {
  root: THREE.Group;
  /** Each room's gate, which slides up into the ceiling when it opens; null where there is none. */
  gates: Array<THREE.Group | null>;
  /** Each room's lever handle or key. */
  items: Array<THREE.Group | null>;
  rats: THREE.Group[][];
}

/** The dungeon: stone rooms in a row, each with its gate, lever or key and rats, a torch on every wall, and the way-out hole glowing at the end. */
export function buildDungeon(d: Dungeon): DungeonView {
  const b = new Batch();
  const rnd = rng(0xd06e);
  const stone = 0x6a6660;
  const len = d.halfW * 2;
  b.add(G.box, 0x4a4642, { x: 0, y: -0.03, z: 0 }, {}, { x: len + 1, y: 0.1, z: d.halfL * 2 + 1 });
  for (const s of [-1, 1]) {
    b.add(G.box, stone, { x: 0, y: 1.5, z: s * (d.halfL + 0.25) }, {}, { x: len + 1, y: 3, z: 0.5 });
    b.add(G.box, stone, { x: s * (d.halfW + 0.25), y: 1.5, z: 0 }, {}, { x: 0.5, y: 3, z: d.halfL * 2 + 1 });
  }
  for (const r of d.rects) if (r.h >= 3) b.add(G.box, stone, { x: r.x, y: 1.5, z: r.z }, {}, { x: r.w, y: 3, z: r.d });
  for (const c of d.circles) b.add(G.box, 0x8a6a3a, { x: c.x, y: 0.5, z: c.z }, { y: rnd() }, { x: c.r * 1.6, y: 1, z: c.r * 1.6 });
  // Lighter stones in the walls, straw on the floor, and a torch in every room.
  for (let i = 0; i < d.rooms.length * 10; i++) {
    const x = (rnd() * 2 - 1) * d.halfW;
    const s = rnd() < 0.5 ? -1 : 1;
    b.add(G.box, 0x7a7670, { x, y: 0.3 + rnd() * 2.4, z: s * (d.halfL - 0.02) }, {}, { x: 0.9, y: 0.45, z: 0.05 });
    b.add(G.box, 0xd8c070, { x: (rnd() * 2 - 1) * d.halfW, y: 0.02, z: (rnd() * 2 - 1) * (d.halfL - 1) }, { y: rnd() * 3 }, { x: 0.8, y: 0.03, z: 0.06 });
  }
  for (const r of d.rooms) {
    b.add(G.box, WOOD, { x: r.x, y: 2, z: -d.halfL + 0.15 }, {}, { x: 0.15, y: 0.5, z: 0.3 });
    b.add(G.cone, 0xffa030, { x: r.x, y: 2.45, z: -d.halfL + 0.25 }, {}, { x: 0.15, y: 0.4, z: 0.15 });
  }
  // The way-out hole, ringed with light.
  hole(b, d.exit.x, d.exit.z, 1.1);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    b.add(G.cyl, 0x9aff8a, { x: d.exit.x + Math.sin(a) * 1.9, y: 0.15, z: d.exit.z + Math.cos(a) * 1.9 }, {}, { x: 0.12, y: 0.3, z: 0.12 });
  }
  const root = new THREE.Group();
  root.add(b.build());

  const iron = toon(0x2a2a2e);
  const gates = d.rooms.map((r) => {
    if (!r.gate) return null;
    const g = new THREE.Group();
    g.position.set(r.gate.x, 0, r.gate.z);
    for (let z = -r.gate.d / 2 + 0.2; z <= r.gate.d / 2; z += 0.35) g.add(mesh(G.cyl, iron, [0.05, GATE_H, 0.05], [0, GATE_H / 2, z]));
    for (const y of [0.3, GATE_H - 0.2]) g.add(mesh(G.box, iron, [0.08, 0.1, r.gate.d], [0, y, 0]));
    root.add(g);
    return g;
  });
  const items = d.rooms.map((r) => {
    if (!r.item) return null;
    const g = new THREE.Group();
    g.position.set(r.item.x, 0, r.item.z);
    if (r.opener === "lever") {
      root.add(mesh(G.box, toon(0x5a5a5e), [0.6, 0.8, 0.4], [r.item.x, 0.4, r.item.z]));
      const handle = new THREE.Group();
      handle.position.y = 0.8;
      handle.add(mesh(G.cyl, toon(0x8a6a3a), [0.05, 0.8, 0.05], [0, 0.4, 0]));
      handle.add(mesh(G.blob, toon(0xd8382c), [0.12, 0.12, 0.12], [0, 0.8, 0]));
      handle.rotation.x = 0.6;
      g.position.y = 0;
      g.add(handle);
    } else {
      const gold = toon(0xf2c230);
      g.add(mesh(new THREE.TorusGeometry(0.18, 0.05, 6, 14), gold, [1, 1, 1], [0, 0.7, 0]));
      g.add(mesh(G.box, gold, [0.06, 0.06, 0.5], [0, 0.7, 0.4]));
      g.add(mesh(G.box, gold, [0.06, 0.16, 0.06], [0, 0.62, 0.6]));
    }
    root.add(g);
    return g;
  });
  const grey = toon(0x7a7470);
  const pink = toon(0xe8a0a0);
  const rats = d.rooms.map((r) =>
    r.rats.map(() => {
      const g = new THREE.Group();
      g.add(mesh(G.blob, grey, [0.2, 0.15, 0.3], [0, 0.15, 0]));
      g.add(mesh(G.blob, grey, [0.12, 0.11, 0.14], [0, 0.2, 0.3]));
      for (const s of [-1, 1]) g.add(mesh(G.blob, pink, [0.06, 0.06, 0.02], [s * 0.08, 0.32, 0.26]));
      g.add(mesh(G.cyl, pink, [0.02, 0.5, 0.02], [0, 0.12, -0.5], [Math.PI / 2 - 0.2, 0, 0]));
      root.add(g);
      return g;
    }),
  );
  root.position.set(CELL.x, 0, CELL.z);
  return { root, gates, items, rats };
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, scale: [number, number, number], at: [number, number, number], rot: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(...scale);
  m.position.set(...at);
  m.rotation.set(...rot);
  m.castShadow = true;
  return m;
}
