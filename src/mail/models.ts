import * as THREE from "three";
import { buildFigure, type Build, type Figure } from "../gods/figure";
import { toon } from "../gods/toon";

/** Everything is built from primitives in code, so there is no art to vendor. */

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

export interface DogModel {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  legs: THREE.Object3D[];
  tail: THREE.Object3D;
  ears: THREE.Object3D[];
}

const COATS: Array<[number, number]> = [
  [0xc8884a, 0xf4e8d8],
  [0x3a2a20, 0xc8884a],
  [0xf4f1e8, 0x3a3a3a],
  [0xa06a3a, 0xa06a3a],
  [0x8a8a8a, 0xf4f1e8],
];

/** A dog: a body, four legs, a head with a snout and floppy ears, and a tail that wags. */
export function dogModel(coat = 0, size = 1): DogModel {
  const [main, patch] = COATS[coat % COATS.length]!;
  const fur = toon(main);
  const light = toon(patch);
  const dark = toon(0x1a1410);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.45;
  root.add(body);
  body.add(part(G.sphere, fur, [0.22, 0.22, 0.42]));
  body.add(part(G.sphere, light, [0.17, 0.16, 0.3], [0, -0.06, 0.05]));
  const head = new THREE.Group();
  head.position.set(0, 0.18, 0.4);
  body.add(head);
  head.add(part(G.sphere, fur, [0.18, 0.17, 0.18]));
  head.add(part(G.sphere, light, [0.1, 0.08, 0.14], [0, -0.05, 0.15]));
  head.add(part(G.sphere, dark, [0.04, 0.035, 0.03], [0, -0.02, 0.29]));
  for (const s of [-1, 1]) {
    head.add(part(G.sphere, dark, [0.03, 0.035, 0.02], [s * 0.07, 0.05, 0.15]));
  }
  head.add(part(G.box, toon(0xd8382c), [0.3, 0.05, 0.3], [0, -0.14, -0.05]));
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.14, 0.08, -0.02);
    ear.add(part(G.sphere, toon(patch === main ? 0x6a4a2a : main), [0.05, 0.14, 0.08], [s * 0.02, -0.1, 0]));
    head.add(ear);
    ears.push(ear);
  }
  const legs: THREE.Object3D[] = [];
  for (const sz of [0.25, -0.25]) {
    for (const sx of [-0.12, 0.12]) {
      const leg = new THREE.Group();
      leg.position.set(sx, -0.1, sz);
      leg.add(part(G.cyl, fur, [0.06, 0.36, 0.06], [0, -0.18, 0]));
      leg.add(part(G.sphere, light, [0.07, 0.05, 0.09], [0, -0.36, 0.03]));
      body.add(leg);
      legs.push(leg);
    }
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.1, -0.4);
  tail.add(part(G.cyl, fur, [0.04, 0.3, 0.04], [0, 0.12, -0.05], [-0.5, 0, 0]));
  body.add(tail);
  root.scale.setScalar(size);
  return { root, body, head, legs, tail, ears };
}

/** Trot, sleep curled up, or sit wagging. */
export function poseDog(m: DogModel, t: number, speed: number, asleep: boolean, wag = 1): void {
  const run = Math.min(1, speed / 6);
  m.legs.forEach((leg, i) => (leg.rotation.x = asleep ? 0 : Math.sin(t * (6 + speed * 1.6) + (i % 2 === (i < 2 ? 0 : 1) ? 0 : Math.PI)) * 0.7 * run));
  m.body.position.y = asleep ? 0.22 : 0.45 + Math.abs(Math.sin(t * (6 + speed * 1.6))) * 0.06 * run;
  m.body.rotation.z = asleep ? 1.3 : 0;
  m.head.rotation.x = asleep ? 0.4 : -run * 0.1;
  m.tail.rotation.y = asleep ? 0 : Math.sin(t * 14) * 0.6 * wag;
  for (const e of m.ears) e.rotation.x = run * -0.6;
}

/** The mailman: the gods' doll in a blue uniform, a peaked cap, and a satchel over his shoulder. */
export function mailmanFigure(): Figure {
  const build: Build = {
    body: "flesh",
    skin: 0xe8b88a,
    hair: 0x4a3020,
    hairStyle: "short",
    beard: null,
    band: null,
    tunic: 0x2f5fa5,
    sandals: 0x1a1a1c,
    eyes: 0x2a2420,
    eyeGlow: false,
    bulk: 1,
    shield: null,
    weapon: "sword",
    blade: 0x000000,
    cape: null,
    uniform: { legs: 0x24407a, long: false, socks: 0x24407a, shirt: 0xc8dcf0, tie: null },
  };
  const fig = buildFigure(build);
  for (const c of fig.sword.children) c.visible = false;
  fig.slash.scale.setScalar(0);
  const blue = toon(0x24407a);
  fig.head.add(part(G.cyl, blue, [0.19, 0.1, 0.19], [0, 0.3, 0]));
  fig.head.add(part(G.box, toon(0x1a1a1c), [0.3, 0.02, 0.16], [0, 0.26, 0.15]));
  fig.head.add(part(G.box, toon(0xf2c230), [0.06, 0.05, 0.02], [0, 0.31, 0.19]));
  fig.body.add(part(G.box, toon(0x8a5a2a), [0.32, 0.26, 0.12], [0.22, 0.95, -0.05], [0, 0, 0.1]));
  fig.body.add(part(G.box, toon(0x6a4a2a), [0.05, 0.75, 0.04], [0.02, 1.25, 0.02], [0, 0, -0.55]));
  return fig;
}

/** A mailbox on a post, with a flag up while it wants a letter. */
export function mailboxModel(): { root: THREE.Group; flag: THREE.Object3D } {
  const root = new THREE.Group();
  root.add(part(G.box, toon(0x6a4a2a), [0.12, 1.1, 0.12], [0, 0.55, 0]));
  root.add(part(G.box, toon(0x3a6ab0), [0.4, 0.34, 0.6], [0, 1.25, 0]));
  root.add(part(G.cyl, toon(0x3a6ab0), [0.2, 0.6, 0.2], [0, 1.42, 0], [Math.PI / 2, 0, 0]));
  const flag = new THREE.Group();
  flag.position.set(0.22, 1.2, -0.15);
  flag.add(part(G.box, toon(0xd8382c), [0.03, 0.5, 0.06], [0, 0.25, 0]));
  flag.add(part(G.box, toon(0xd8382c), [0.03, 0.14, 0.2], [0, 0.45, 0.1]));
  root.add(flag);
  return { root, flag };
}

/** A dog treat: a bone. */
export function boneModel(): THREE.Group {
  const g = new THREE.Group();
  const white = toon(0xf4ead8);
  g.add(part(G.cyl, white, [0.05, 0.36, 0.05], [0, 0, 0], [0, 0, Math.PI / 2]));
  for (const s of [-1, 1]) for (const t of [-1, 1]) g.add(part(G.sphere, white, [0.06, 0.06, 0.06], [s * 0.18, 0, t * 0.04]));
  return g;
}

/** A letter, for the mailman to hold up as he posts it. */
export function letterModel(): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.box, toon(0xf4f1e8), [0.3, 0.2, 0.02]));
  g.add(part(G.box, toon(0xd8382c), [0.06, 0.06, 0.025], [0.1, 0.05, 0]));
  return g;
}

const SKINS = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const CLOTHES = [0xd8382c, 0x2f6fb5, 0x4e8e5a, 0xf2c230, 0x8a4ab0, 0xe07a2a, 0x3a3a48, 0xe8e4da];

/** Someone out for a walk, dressed in whatever they picked this morning. */
export function personFigure(seed: number): Figure {
  const pick = <T>(list: T[], k: number): T => list[(seed * 7 + k) % list.length]!;
  const build: Build = {
    body: "flesh",
    skin: pick(SKINS, 0),
    hair: pick([0x2a1c12, 0x5a3a22, 0xa0642e, 0xd8c070, 0x8a8a84], 1),
    hairStyle: seed % 3 === 0 ? "long" : "short",
    beard: null,
    band: null,
    tunic: pick(CLOTHES, 2),
    sandals: 0x2a2420,
    eyes: 0x2a2420,
    eyeGlow: false,
    bulk: 0.9 + (seed % 3) * 0.1,
    shield: null,
    weapon: "sword",
    blade: 0x000000,
    cape: null,
    uniform: { legs: pick([0x3a4a6a, 0x4a4238, 0x2e3440, 0xc8b490], 3), long: seed % 4 !== 0, socks: 0xe8e4da, shirt: pick(CLOTHES, 5), tie: null },
  };
  const fig = buildFigure(build);
  for (const c of fig.sword.children) c.visible = false;
  fig.slash.scale.setScalar(0);
  return fig;
}
