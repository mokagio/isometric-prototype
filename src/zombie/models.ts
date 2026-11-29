import * as THREE from "three";
import { buildFigure, type Build, type Figure } from "../gods/figure";
import { toon } from "../gods/toon";
import type { ZombieKind } from "./zombies";
import { ZOMBIES } from "./zombies";

/**
 * Everything here is built from primitives in code, as the other 3D games
 * are, so there is no art to vendor. A zombie is the gods' doll in the
 * clothes it died in; a car is a few boxes on four wheels.
 */

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  sphere: new THREE.SphereGeometry(1, 14, 10),
};

function part(geo: THREE.BufferGeometry, mat: THREE.Material, scale: [number, number, number], at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(...scale);
  m.position.set(...at);
  m.rotation.set(...rot);
  m.castShadow = true;
  return m;
}

const ROTTEN = [0x8aa878, 0x9ab08a, 0x7a9a7a, 0xa0a87a];
const SHIRTS = [0x6a5a4a, 0x4a5a6a, 0x7a3a3a, 0x5a6a4a, 0x8a8478, 0x3a3a48];
const JEANS = [0x3a4a6a, 0x4a4238, 0x2e3440, 0x5a5048];

/** A zombie: grey-green, in torn everyday clothes, with eyes that glow red. A brute is the same, only far bigger. */
export function zombieFigure(kind: ZombieKind, seed: number): Figure {
  const build: Build = {
    body: "flesh",
    skin: ROTTEN[seed % ROTTEN.length]!,
    hair: seed % 3 === 0 ? null : [0x2a2420, 0x4a3a2a, 0x6a6458][seed % 3]!,
    hairStyle: seed % 3 === 0 ? "bald" : seed % 2 ? "short" : "long",
    beard: null,
    band: null,
    tunic: kind === "runner" ? 0x9a2a22 : SHIRTS[seed % SHIRTS.length]!,
    sandals: 0x2a2420,
    eyes: 0xff3a2a,
    eyeGlow: true,
    bulk: kind === "brute" ? 1.4 : 0.95,
    shield: null,
    weapon: "sword",
    blade: 0x000000,
    cape: null,
    uniform: { legs: JEANS[seed % JEANS.length]!, long: seed % 4 !== 0, socks: 0x6a6458, shirt: SHIRTS[(seed + 2) % SHIRTS.length]!, tie: null },
  };
  const fig = buildFigure(build);
  for (const c of fig.sword.children) c.visible = false;
  fig.slash.scale.setScalar(0);
  fig.root.scale.setScalar(ZOMBIES[kind].size);
  return fig;
}

/** Hold a zombie's arms out in front, the way they reach for you, swaying a little. */
export function reachOut(fig: Figure, t: number, lunge: number): void {
  const sway = Math.sin(t * 2.2) * 0.12;
  fig.armL.rotation.set(-1.45 - lunge * 0.4 + sway, 0, 0.12);
  fig.armR.rotation.set(-1.45 - lunge * 0.4 - sway, 0, -0.12);
  fig.elbowL.rotation.x = -0.1;
  fig.elbowR.rotation.x = -0.1;
  fig.head.rotation.z = Math.sin(t * 1.3) * 0.18;
}

export interface CarModel {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  mats: THREE.MeshToonMaterial[];
}

/** A family car: a body, a glass cabin, lights at both ends, and wheels that turn. */
export function carModel(paint: number): CarModel {
  const root = new THREE.Group();
  const mats: THREE.MeshToonMaterial[] = [];
  const mat = (c: number): THREE.MeshToonMaterial => {
    const m = toon(c);
    mats.push(m);
    return m;
  };
  const body = mat(paint);
  const dark = mat(0x1e2026);
  const glass = mat(0x7a9ab8);
  const tyre = mat(0x1a1a1c);
  root.add(part(G.box, body, [1.9, 0.7, 4.2], [0, 0.75, 0]));
  root.add(part(G.box, body, [1.7, 0.6, 2.2], [0, 1.38, -0.25]));
  root.add(part(G.box, glass, [1.72, 0.44, 2.0], [0, 1.4, -0.25]));
  root.add(part(G.box, dark, [1.95, 0.2, 4.25], [0, 0.42, 0]));
  for (const s of [-0.65, 0.65]) {
    root.add(part(G.box, mat(0xfff4c0), [0.38, 0.16, 0.06], [s, 0.85, 2.1]));
    root.add(part(G.box, mat(0xc8281e), [0.38, 0.14, 0.06], [s, 0.85, -2.1]));
  }
  const wheels: THREE.Object3D[] = [];
  for (const sx of [-0.92, 0.92]) {
    for (const sz of [-1.35, 1.35]) {
      const g = new THREE.Group();
      g.position.set(sx, 0.38, sz);
      g.add(part(G.cyl, tyre, [0.38, 0.26, 0.38], [0, 0, 0], [0, 0, Math.PI / 2]));
      wheels.push(g);
      root.add(g);
    }
  }
  return { root, wheels, mats };
}

/** Burn a car's paint to black and grey once it has been wrecked. */
export function burnCar(m: CarModel): void {
  for (const mat of m.mats) mat.color.multiplyScalar(0.25).add(new THREE.Color(0x1a1612));
}

/** A supply crate: wooden, with a red cross on the lid so it shows across a street. */
export function crateModel(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.box, toon(0x8a6a3a), [0.9, 0.7, 0.9], [0, 0.35, 0]));
  g.add(part(G.box, toon(0x6a4e2a), [0.94, 0.1, 0.94], [0, 0.35, 0]));
  const red = toon(0xd8382c);
  g.add(part(G.box, red, [0.5, 0.04, 0.14], [0, 0.72, 0]));
  g.add(part(G.box, red, [0.14, 0.04, 0.5], [0, 0.72, 0]));
  return g;
}
