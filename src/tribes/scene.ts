import * as THREE from "three";
import { toon } from "../gods/toon";
import { BUILDINGS, footprint, type Building, type BuildingKind } from "./buildings";
import { liveNode, sideOf, siteById, type Game, type UnitKind } from "./game";
import { groundAt, hash, WATER, YOU, type NodeKind } from "./world";

/**
 * Everything drawn is blocks. The land is meshed a chunk at a time — only the
 * faces that can be seen — with the trees, rocks and bushes standing on it
 * baked into the same mesh, so a used-up tree is a chunk to remesh. Buildings
 * and people are blocks too, in their tribe's colour.
 */
export const CHUNK = 16;
export const VIEW = 6;
export const SKY = 0x9fd4f4;

const GROUND = { grass: 0x6abf45, sand: 0xe8d898, stone: 0x9a9aa2, snow: 0xf4f8fa, water: 0xd8c888 } as const;
const DIRT = 0x8a5a32;
const ROCK = 0x8a8a92;

/** Three lists that become one vertex-coloured mesh: every face a pair of triangles. */
class Blocks {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  private c = new THREE.Color();

  private face(a: number[], b: number[], c: number[], d: number[], n: number[], colour: number, shade: number): void {
    this.c.setHex(colour).multiplyScalar(shade);
    for (const p of [a, b, c, a, c, d]) {
      this.pos.push(p[0]!, p[1]!, p[2]!);
      this.nor.push(n[0]!, n[1]!, n[2]!);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  /** The top of a column, facing up. */
  top(x: number, y: number, z: number, colour: number, shade = 1, w = 1, d = 1): void {
    this.face([x, y, z], [x, y, z + d], [x + w, y, z + d], [x + w, y, z], [0, 1, 0], colour, shade);
  }

  /** One side of a block, facing along (nx, nz). */
  side(x: number, y0: number, y1: number, z: number, nx: number, nz: number, colour: number, shade = 1): void {
    if (nx === 1) this.face([x + 1, y0, z], [x + 1, y1, z], [x + 1, y1, z + 1], [x + 1, y0, z + 1], [1, 0, 0], colour, shade * 0.86);
    if (nx === -1) this.face([x, y0, z + 1], [x, y1, z + 1], [x, y1, z], [x, y0, z], [-1, 0, 0], colour, shade * 0.86);
    if (nz === 1) this.face([x + 1, y0, z + 1], [x + 1, y1, z + 1], [x, y1, z + 1], [x, y0, z + 1], [0, 0, 1], colour, shade * 0.93);
    if (nz === -1) this.face([x, y0, z], [x, y1, z], [x + 1, y1, z], [x + 1, y0, z], [0, 0, -1], colour, shade * 0.93);
  }

  /** A whole box, every face. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, colour: number, shade = 1): void {
    const w = x1 - x0;
    const d = z1 - z0;
    this.top(x0, y1, z0, colour, shade, w, d);
    this.face([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], colour, shade * 0.6);
    this.face([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], colour, shade * 0.86);
    this.face([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0], colour, shade * 0.86);
    this.face([x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [0, 0, 1], colour, shade * 0.93);
    this.face([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], colour, shade * 0.93);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

const blockMat = toon(0xffffff, { rim: 0.12 });
blockMat.vertexColors = true;
const waterMat = new THREE.MeshLambertMaterial({ color: 0x3a8ad8, transparent: true, opacity: 0.72 });

/** A tree, a rock, a berry bush or an ore boulder, standing on a column. */
function nodeBlocks(b: Blocks, kind: NodeKind, i: number, y: number, j: number, seed: number): void {
  const r = hash(seed, i, j, 41);
  switch (kind) {
    case "tree": {
      const tall = 3 + Math.floor(r * 2);
      b.box(i + 0.3, y, j + 0.3, i + 0.7, y + tall, j + 0.7, 0x7a5030);
      const leaf = r > 0.7 ? 0x2f8a3a : r > 0.35 ? 0x3f9a3a : 0x4aa83e;
      b.box(i - 0.9, y + tall - 1, j - 0.9, i + 1.9, y + tall + 1, j + 1.9, leaf);
      b.box(i - 0.3, y + tall + 1, j - 0.3, i + 1.3, y + tall + 1.8, j + 1.3, leaf, 1.08);
      break;
    }
    case "rock":
      b.box(i + 0.05, y, j + 0.1, i + 0.95, y + 0.8, j + 0.9, ROCK);
      b.box(i + 0.25, y + 0.8, j + 0.25, i + 0.75, y + 1.2, j + 0.7, ROCK, 1.08);
      break;
    case "iron":
    case "gold": {
      b.box(i + 0.05, y, j + 0.05, i + 0.95, y + 0.9, j + 0.95, 0x6a6a72);
      const fleck = kind === "gold" ? 0xf2c230 : 0xc07a4a;
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3 + r * 6;
        const fx = i + 0.5 + Math.cos(a) * 0.46;
        const fz = j + 0.5 + Math.sin(a) * 0.46;
        b.box(fx - 0.1, y + 0.25 + (k % 3) * 0.2, fz - 0.1, fx + 0.1, y + 0.4 + (k % 3) * 0.2, fz + 0.1, fleck, 1.15);
      }
      b.box(i + 0.3, y + 0.9, j + 0.3, i + 0.7, y + 1.1, j + 0.7, fleck, 1.1);
      break;
    }
    case "bush":
      b.box(i + 0.1, y, j + 0.1, i + 0.9, y + 0.8, j + 0.9, 0x3a8a34);
      for (let k = 0; k < 6; k++) {
        const a = k * 1.1 + r * 6;
        const fx = i + 0.5 + Math.cos(a) * 0.42;
        const fz = j + 0.5 + Math.sin(a) * 0.42;
        b.box(fx - 0.08, y + 0.3 + (k % 2) * 0.3, fz - 0.08, fx + 0.08, y + 0.46 + (k % 2) * 0.3, fz + 0.08, 0xd82a3a, 1.1);
      }
      break;
  }
}

/** One chunk of land: its columns, their visible sides, what grows on them, and the water over any that dip under the sea. */
export function chunkMesh(g: Game, ci: number, cj: number): THREE.Group {
  const b = new Blocks();
  const w = new Blocks();
  const land = g.land;
  for (let j = cj * CHUNK; j < (cj + 1) * CHUNK; j++) {
    for (let i = ci * CHUNK; i < (ci + 1) * CHUNK; i++) {
      const h = land.height(i, j);
      const ground = groundAt(h);
      const tint = 0.94 + hash(g.seed, i, j, 40) * 0.1;
      b.top(i, h, j, GROUND[ground], tint);
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nh = land.height(i + di, j + dj);
        for (let y = nh; y < h; y++) {
          const colour = y === h - 1 && ground === "grass" ? 0x5aa83a : y === h - 1 && ground !== "stone" ? GROUND[ground] : y < h - 3 || ground === "stone" ? ROCK : DIRT;
          b.side(i, y, y + 1, j, di, dj, colour, tint);
        }
      }
      if (h < WATER) w.top(i, WATER - 0.2, j, 0x3a8ad8);
      const n = liveNode(g, i, j);
      if (n) nodeBlocks(b, n, i, h, j, g.seed);
    }
  }
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(b.geometry(), blockMat);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  group.add(mesh);
  if (w.pos.length) group.add(new THREE.Mesh(w.geometry(), waterMat));
  return group;
}

// ---------------------------------------------------------------------------
// Buildings

const PLANK = 0xc8955a;
const STONE = 0xb0aaa0;
const DARK = 0x4a3020;
const ROOF_SHADE = 0.85;

/** A stepped roof over a w-by-d footprint, from height y. */
function roof(b: Blocks, x0: number, z0: number, w: number, d: number, y: number, colour: number): void {
  let inset = -0.25;
  for (let k = 0; inset * 2 < Math.min(w, d) - 0.5; k++) {
    b.box(x0 + inset, y + k * 0.5, z0 + inset, x0 + w - inset, y + (k + 1) * 0.5, z0 + d - inset, colour, k % 2 ? 1 : ROOF_SHADE);
    inset += 0.5;
  }
}

function flag(b: Blocks, x: number, y: number, z: number, colour: number): void {
  b.box(x - 0.06, y, z - 0.06, x + 0.06, y + 3, z + 0.06, 0xe8e8e8);
  b.box(x + 0.06, y + 2, z - 0.04, x + 1.2, y + 2.8, z + 0.04, colour);
}

/** A building, in the colour of whoever rules it. */
function buildingBlocks(b: Blocks, bd: Building, y: number, lo: number, colour: number): void {
  const def = BUILDINGS[bd.kind];
  const x0 = bd.i;
  const z0 = bd.j;
  const w = def.w;
  const d = def.d;
  const c = colour;
  const stone = STONE;
  const plank = PLANK;
  // A stone footing down to the lowest ground under it.
  if (lo < y) b.box(x0, lo, z0, x0 + w, y, z0 + d, ROCK);
  const door = (x: number, z: number): void => b.box(x - 0.45, y, z - 0.05, x + 0.45, y + 1.6, z + 0.08, DARK);
  switch (bd.kind as BuildingKind) {
    case "hall":
      b.box(x0, y, z0, x0 + w, y + 0.5, z0 + d, stone);
      b.box(x0 + 0.3, y + 0.5, z0 + 0.3, x0 + w - 0.3, y + 3.5, z0 + d - 0.3, plank);
      for (const [px, pz] of [
        [x0 + 0.3, z0 + 0.3],
        [x0 + w - 0.8, z0 + 0.3],
        [x0 + 0.3, z0 + d - 0.8],
        [x0 + w - 0.8, z0 + d - 0.8],
      ] as const)
        b.box(px, y + 0.5, pz, px + 0.5, y + 3.6, pz + 0.5, 0x7a5030);
      roof(b, x0 + 0.3, z0 + 0.3, w - 0.6, d - 0.6, y + 3.5, c);
      door(x0 + w / 2, z0 + d - 0.25);
      b.box(x0 + w / 2 - 1.2, y + 2.4, z0 + d - 0.3, x0 + w / 2 + 1.2, y + 3.2, z0 + d - 0.18, c);
      flag(b, x0 + w / 2, y + 5.5, z0 + d / 2, c);
      break;
    case "house":
      b.box(x0 + 0.2, y, z0 + 0.2, x0 + w - 0.2, y + 2.2, z0 + d - 0.2, plank);
      roof(b, x0 + 0.2, z0 + 0.2, w - 0.4, d - 0.4, y + 2.2, c);
      door(x0 + w / 2, z0 + d - 0.25);
      b.box(x0 + 0.15, y + 1.1, z0 + 0.8, x0 + 0.25, y + 1.7, z0 + 1.5, 0xbfe4f8);
      b.box(x0 + w - 0.8, y + 2.6, z0 + 0.6, x0 + w - 0.4, y + 3.8, z0 + 1, stone);
      break;
    case "farm":
      b.box(x0, y, z0, x0 + w, y + 0.12, z0 + d, 0x6a4428);
      for (let k = 0; k < w; k++) {
        for (let m = 0; m < d * 2; m++) b.box(x0 + k + 0.3, y + 0.12, z0 + m * 0.5 + 0.1, x0 + k + 0.7, y + 0.5 + ((k + m) % 3) * 0.08, z0 + m * 0.5 + 0.4, 0xe0c040);
      }
      for (const [px, pz] of [
        [x0, z0],
        [x0 + w - 0.2, z0],
        [x0, z0 + d - 0.2],
        [x0 + w - 0.2, z0 + d - 0.2],
      ] as const)
        b.box(px, y, pz, px + 0.2, y + 0.9, pz + 0.2, plank);
      b.box(x0, y + 0.6, z0, x0 + w, y + 0.7, z0 + 0.1, plank);
      b.box(x0, y + 0.6, z0 + d - 0.1, x0 + w, y + 0.7, z0 + d, plank);
      break;
    case "barracks":
      b.box(x0 + 0.1, y, z0 + 0.1, x0 + w - 0.1, y + 2.6, z0 + d - 0.1, stone);
      b.box(x0, y + 2.6, z0, x0 + w, y + 3, z0 + d, c);
      for (let k = 0; k < w; k += 1) b.box(x0 + k, y + 3, z0, x0 + k + 0.5, y + 3.5, z0 + 0.5, stone);
      door(x0 + w / 2, z0 + d - 0.15);
      b.box(x0 + 0.6, y + 1.2, z0 + d - 0.12, x0 + 1.2, y + 2.4, z0 + d - 0.05, c);
      b.box(x0 + w - 1.2, y + 1.2, z0 + d - 0.12, x0 + w - 0.6, y + 2.4, z0 + d - 0.05, c);
      flag(b, x0 + w / 2, y + 3, z0 + d / 2, c);
      break;
    case "tower":
      b.box(x0 + 0.1, y, z0 + 0.1, x0 + w - 0.1, y + 5, z0 + d - 0.1, stone);
      b.box(x0 - 0.15, y + 5, z0 - 0.15, x0 + w + 0.15, y + 5.4, z0 + d + 0.15, stone, 1.05);
      for (const [px, pz] of [
        [x0 - 0.15, z0 - 0.15],
        [x0 + w - 0.35, z0 - 0.15],
        [x0 - 0.15, z0 + d - 0.35],
        [x0 + w - 0.35, z0 + d - 0.35],
      ] as const)
        b.box(px, y + 5.4, pz, px + 0.5, y + 6, pz + 0.5, stone, 1.05);
      b.box(x0 + 0.5, y + 2.5, z0 + d - 0.1, x0 + 1.5, y + 3.3, z0 + d - 0.02, c);
      flag(b, x0 + w / 2, y + 5.4, z0 + d / 2, c);
      break;
    case "wall":
      b.box(x0, y, z0, x0 + 1, y + 2, z0 + 1, stone);
      b.box(x0 + 0.1, y + 2, z0 + 0.1, x0 + 0.45, y + 2.4, z0 + 0.9, stone, 1.06);
      b.box(x0 + 0.55, y + 2, z0 + 0.1, x0 + 0.9, y + 2.4, z0 + 0.9, stone, 1.06);
      break;
    case "forge":
      b.box(x0 + 0.2, y, z0 + 0.2, x0 + w - 0.2, y + 2.2, z0 + d - 0.2, stone);
      b.box(x0, y + 2.2, z0, x0 + w, y + 2.6, z0 + d, c);
      b.box(x0 + 0.4, y + 2.6, z0 + 0.4, x0 + 1.2, y + 4.4, z0 + 1.2, 0x6a6a72);
      b.box(x0 + 1, y, z0 + d - 0.3, x0 + 2, y + 1.2, z0 + d - 0.15, 0xff7a2a, 1.3);
      b.box(x0 + w - 1, y, z0 + d + 0.2, x0 + w - 0.4, y + 0.7, z0 + d + 0.6, 0x3a3a42);
      break;
    case "castle": {
      b.box(x0 + 0.5, y, z0 + 0.5, x0 + w - 0.5, y + 3.5, z0 + d - 0.5, stone);
      for (let k = 0.5; k < w - 0.5; k += 1) {
        b.box(x0 + k, y + 3.5, z0 + 0.5, x0 + k + 0.5, y + 4, z0 + 1, stone, 1.05);
        b.box(x0 + k, y + 3.5, z0 + d - 1, x0 + k + 0.5, y + 4, z0 + d - 0.5, stone, 1.05);
      }
      for (const [px, pz] of [
        [x0, z0],
        [x0 + w - 1.6, z0],
        [x0, z0 + d - 1.6],
        [x0 + w - 1.6, z0 + d - 1.6],
      ] as const) {
        b.box(px, y, pz, px + 1.6, y + 5.5, pz + 1.6, stone, 1.02);
        roof(b, px, pz, 1.6, 1.6, y + 5.5, c);
      }
      b.box(x0 + 2, y + 3.5, z0 + 2, x0 + w - 2, y + 6.5, z0 + d - 2, stone, 0.95);
      roof(b, x0 + 2, z0 + 2, w - 4, d - 4, y + 6.5, c);
      b.box(x0 + w / 2 - 0.8, y, z0 + d - 0.55, x0 + w / 2 + 0.8, y + 2.2, z0 + d - 0.4, DARK);
      flag(b, x0 + w / 2, y + 7.5, z0 + d / 2, c);
      break;
    }
    case "statue":
      b.box(x0 + 0.2, y, z0 + 0.2, x0 + w - 0.2, y + 0.8, z0 + d - 0.2, stone);
      b.box(x0 + 0.6, y + 0.8, z0 + 0.8, x0 + 0.95, y + 1.8, z0 + 1.2, 0xf2c230, 1.1);
      b.box(x0 + 1.05, y + 0.8, z0 + 0.8, x0 + 1.4, y + 1.8, z0 + 1.2, 0xf2c230, 1.1);
      b.box(x0 + 0.5, y + 1.8, z0 + 0.7, x0 + 1.5, y + 3, z0 + 1.3, 0xf2c230, 1.15);
      b.box(x0 + 0.7, y + 3, z0 + 0.75, x0 + 1.3, y + 3.6, z0 + 1.25, 0xf2c230, 1.2);
      b.box(x0 + 1.5, y + 2.2, z0 + 0.85, x0 + 1.75, y + 3.8, z0 + 1.15, 0xf2c230, 1.1);
      break;
  }
}

/** Where a building's floor sits, and the lowest ground under it. */
export function footing(g: Game, bd: { kind: BuildingKind; i: number; j: number }): { y: number; lo: number } {
  const f = footprint(bd);
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = f.j0; j <= f.j1; j++) {
    for (let i = f.i0; i <= f.i1; i++) {
      const h = g.land.height(i, j);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  }
  return { y: hi, lo };
}

/** A side's colour: blue for you, a tribe's own colour for theirs. */
export function sideColour(g: Game, side: string): number {
  return side === "you" ? YOU.colour : (siteById(g, side)?.colour ?? 0x888888);
}

/** Every building there is, as one mesh: redrawn whenever one comes or goes. */
export function buildingsMesh(g: Game): THREE.Mesh {
  const b = new Blocks();
  for (const bd of g.buildings) {
    const { y, lo } = footing(g, bd);
    buildingBlocks(b, bd, y, lo, sideColour(g, sideOf(g, bd)));
  }
  const mesh = new THREE.Mesh(b.geometry(), blockMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A see-through block where a building would go: green if it can, red if not. */
export function ghostMesh(kind: BuildingKind): THREE.Mesh {
  const def = BUILDINGS[kind];
  const h = kind === "farm" ? 0.4 : kind === "tower" ? 6 : kind === "castle" ? 7 : kind === "wall" ? 2.4 : 3.5;
  const m = new THREE.Mesh(new THREE.BoxGeometry(def.w, h, def.d).translate(def.w / 2, h / 2, def.d / 2), new THREE.MeshBasicMaterial({ color: 0x5ad85a, transparent: true, opacity: 0.4, depthWrite: false }));
  return m;
}

// ---------------------------------------------------------------------------
// People: a blocky body that swings its arms and legs.

export interface Person {
  root: THREE.Group;
  body: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  mats: THREE.MeshToonMaterial[];
  walk: number;
}

const SKINS = [0xf0c8a0, 0xd8a070, 0xa8704a, 0x6a4028];

function part(parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export function person(kind: UnitKind | "hero", colour: number, n: number): Person {
  const mats: THREE.MeshToonMaterial[] = [];
  const mat = (c: number): THREE.MeshToonMaterial => {
    const m = toon(c);
    mats.push(m);
    return m;
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const shirt = mat(colour);
  const skin = mat(SKINS[n % SKINS.length]!);
  const trousers = mat(kind === "villager" ? 0x6a4a2a : 0x3a3a42);
  const metal = mat(0xc8ccd4);
  part(body, shirt, 0.5, 0.6, 0.3, 0, 1.0, 0);
  const head = part(body, skin, 0.42, 0.42, 0.42, 0, 1.52, 0);
  part(head, mat(0x1c1c22), 0.07, 0.07, 0.02, -0.1, 0.03, 0.215);
  part(head, mat(0x1c1c22), 0.07, 0.07, 0.02, 0.1, 0.03, 0.215);
  const hair = [0x2a1c12, 0x6a4a2a, 0xd8b060, 0xa0502a][n % 4]!;
  if (kind === "knight") {
    part(head, metal, 0.46, 0.22, 0.46, 0, 0.14, 0);
    part(head, mat(colour), 0.08, 0.2, 0.3, 0, 0.32, 0);
  } else if (kind === "hero") {
    part(head, mat(hair), 0.44, 0.12, 0.44, 0, 0.2, 0);
    const gold = mat(0xf2c230);
    part(head, gold, 0.46, 0.1, 0.46, 0, 0.3, 0);
    for (const [x, z] of [
      [-0.18, 0.18],
      [0.18, 0.18],
      [0, 0.18],
      [-0.18, -0.18],
      [0.18, -0.18],
    ] as const)
      part(head, gold, 0.08, 0.12, 0.08, x, 0.41, z);
  } else if (kind === "villager") {
    part(head, mat(0xd8b060), 0.6, 0.06, 0.6, 0, 0.22, 0);
    part(head, mat(0xd8b060), 0.32, 0.14, 0.32, 0, 0.3, 0);
  } else part(head, mat(hair), 0.44, 0.12, 0.44, 0, 0.2, 0);

  const limb = (x: number, y: number, m: THREE.Material, w: number, h: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    part(g, m, w, h, w, 0, -h / 2, 0);
    body.add(g);
    return g;
  };
  const armL = limb(-0.33, 1.28, shirt, 0.16, 0.55);
  const armR = limb(0.33, 1.28, shirt, 0.16, 0.55);
  const legL = limb(-0.13, 0.7, trousers, 0.2, 0.7);
  const legR = limb(0.13, 0.7, trousers, 0.2, 0.7);
  // What's in the right hand.
  const wood = mat(0x8a5a32);
  if (kind === "villager") {
    part(armR, wood, 0.06, 0.06, 0.7, 0, -0.55, 0.25);
    part(armR, metal, 0.06, 0.25, 0.12, 0, -0.55, 0.55);
  } else if (kind === "archer") {
    part(armL, wood, 0.05, 0.9, 0.05, 0, -0.55, 0.1);
    part(armL, mat(0xf4f0e0), 0.02, 0.86, 0.02, 0, -0.55, 0.02);
  } else {
    part(armR, metal, 0.06, 0.06, 0.75, 0, -0.55, 0.38);
    part(armR, wood, 0.18, 0.06, 0.06, 0, -0.55, 0.02);
  }
  if (kind === "knight" || kind === "sword") part(armL, mat(colour), 0.06, 0.5, 0.42, -0.08, -0.45, 0.1);
  if (kind === "knight") part(body, metal, 0.54, 0.34, 0.34, 0, 1.12, 0);
  if (kind === "hero") part(body, mat(0xd8382c), 0.5, 0.75, 0.05, 0, 0.95, -0.18);
  const scale = kind === "hero" ? 1.05 : kind === "knight" ? 1.05 : 0.95;
  root.scale.setScalar(scale);
  return { root, body, armL, armR, legL, legR, mats, walk: 0 };
}

/** Swing the legs as they walk, and the arm as they strike. */
export function pose(p: Person, dt: number, moving: boolean, swing: number, speed = 5): void {
  p.walk += dt * (moving ? speed * 2.2 : 0);
  const s = moving ? Math.sin(p.walk) * 0.7 : 0;
  p.legL.rotation.x = s;
  p.legR.rotation.x = -s;
  p.armL.rotation.x = -s * 0.6;
  p.armR.rotation.x = swing > 0 ? -2.2 + (0.35 - swing) * 8 : s * 0.6;
  p.body.position.y = moving ? Math.abs(Math.cos(p.walk)) * 0.06 : 0;
}

export function flashPerson(p: Person, on: boolean): void {
  for (const m of p.mats) m.emissive.setHex(on ? 0x802010 : 0x000000);
}

export const ARROW_GEO = new THREE.BoxGeometry(0.05, 0.05, 0.7);
