import * as THREE from "three";
import { buildFigure, type Build, type Figure } from "../gods/figure";
import { toon } from "../gods/toon";
import type { ThingId } from "./farm";

/** Everything is built from primitives in code, so there is no art to vendor. */

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  sphere: new THREE.SphereGeometry(1, 16, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
};

function part(geo: THREE.BufferGeometry, mat: THREE.Material, scale: [number, number, number], at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(...scale);
  m.position.set(...at);
  m.rotation.set(...rot);
  m.castShadow = true;
  return m;
}

export interface BunnyModel {
  root: THREE.Group;
  /** Everything above the feet, which bobs up for each hop. */
  body: THREE.Group;
  ears: [THREE.Object3D, THREE.Object3D];
  feet: [THREE.Object3D, THREE.Object3D];
  /** Where a weapon goes, in its front paws. */
  paws: THREE.Group;
  /** The thing it is stealing, held up over its head. */
  hands: THREE.Group;
}

const FUR = 0xc8a07a;
const BELLY = 0xf4ead8;

/** A small brown bunny with a white belly, a cotton tail and long ears that flop as it hops. */
export function bunnyModel(): BunnyModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = toon(FUR);
  const belly = toon(BELLY);
  const pink = toon(0xf0a0a8);
  const dark = toon(0x1a1410);
  body.add(part(G.sphere, fur, [0.24, 0.24, 0.3], [0, 0.3, -0.04]));
  body.add(part(G.sphere, belly, [0.17, 0.18, 0.2], [0, 0.28, 0.08]));
  body.add(part(G.sphere, belly, [0.1, 0.1, 0.1], [0, 0.36, -0.33]));
  const head = new THREE.Group();
  head.position.set(0, 0.56, 0.18);
  body.add(head);
  head.add(part(G.sphere, fur, [0.17, 0.16, 0.17]));
  head.add(part(G.sphere, belly, [0.08, 0.06, 0.06], [0, -0.05, 0.13]));
  head.add(part(G.sphere, pink, [0.03, 0.025, 0.02], [0, -0.01, 0.17]));
  for (const s of [-1, 1]) {
    head.add(part(G.sphere, dark, [0.035, 0.045, 0.03], [s * 0.08, 0.04, 0.13]));
    head.add(part(G.sphere, toon(0xffffff), [0.012, 0.014, 0.01], [s * 0.085, 0.06, 0.155]));
  }
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(s * 0.07, 0.12, -0.02);
    ear.add(part(G.sphere, fur, [0.05, 0.2, 0.03], [0, 0.18, 0]));
    ear.add(part(G.sphere, pink, [0.03, 0.15, 0.02], [0, 0.18, 0.015]));
    ear.rotation.z = s * -0.15;
    head.add(ear);
    ears.push(ear);
  }
  const feet: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const f = part(G.sphere, fur, [0.07, 0.05, 0.15], [s * 0.12, 0.05, 0.02]);
    root.add(f);
    feet.push(f);
    body.add(part(G.sphere, fur, [0.05, 0.08, 0.05], [s * 0.1, 0.26, 0.22]));
  }
  const paws = new THREE.Group();
  paws.position.set(0.1, 0.32, 0.28);
  body.add(paws);
  const hands = new THREE.Group();
  hands.position.set(0, 0.95, 0.05);
  body.add(hands);
  return { root, body, ears: [ears[0]!, ears[1]!], feet: [feet[0]!, feet[1]!], paws, hands };
}

/** Hop: the body springs up in arcs while moving, ears trailing behind. */
export function poseBunny(m: BunnyModel, hop: number, moving: boolean, scared: boolean): void {
  const arc = moving ? Math.abs(Math.sin(hop)) : 0;
  m.body.position.y = arc * 0.35;
  m.body.rotation.x = moving ? -Math.cos(hop) * 0.25 : 0;
  const flop = moving ? 0.5 + arc * 0.4 : scared ? 0.9 : Math.sin(hop * 0.3) * 0.05;
  m.ears[0].rotation.x = -flop;
  m.ears[1].rotation.x = -flop;
  for (const f of m.feet) f.position.z = moving ? 0.02 - Math.cos(hop) * 0.1 : 0.02;
}

/** A carrot: orange root, green leaves. */
export function carrotModel(gold = false): THREE.Group {
  const g = new THREE.Group();
  g.add(part(G.cone, toon(gold ? 0xffd040 : 0xf07a1a), [0.05, 0.28, 0.05], [0, 0.14, 0], [Math.PI, 0, 0]));
  const leaf = toon(0x4a9a3a);
  for (const a of [-0.4, 0, 0.4]) g.add(part(G.cone, leaf, [0.02, 0.16, 0.02], [Math.sin(a) * 0.03, 0.34, 0], [0, 0, a]));
  return g;
}

/** The farmer: big, in blue overalls over a red shirt, with a straw hat and a beard. */
export function farmerFigure(): Figure {
  const build: Build = {
    body: "flesh",
    skin: 0xe8a882,
    hair: 0x8a8a84,
    hairStyle: "short",
    beard: 0x9a9a94,
    band: null,
    tunic: 0x3a5a9a,
    sandals: 0x4a3020,
    eyes: 0x2a2420,
    eyeGlow: false,
    bulk: 1.35,
    shield: null,
    weapon: "sword",
    blade: 0x000000,
    cape: null,
    uniform: { legs: 0x3a5a9a, long: true, socks: 0x3a5a9a, shirt: 0xc8382c, tie: null },
  };
  const fig = buildFigure(build);
  for (const c of fig.sword.children) c.visible = false;
  fig.slash.scale.setScalar(0);
  const straw = toon(0xe0c060);
  fig.head.add(part(G.cyl, straw, [0.34, 0.03, 0.34], [0, 0.27, 0]));
  fig.head.add(part(G.cyl, straw, [0.19, 0.16, 0.19], [0, 0.36, 0]));
  fig.head.add(part(G.cyl, toon(0xc8382c), [0.195, 0.04, 0.195], [0, 0.31, 0]));
  fig.root.scale.setScalar(1.2);
  return fig;
}

/** Each thing to steal, small enough for a bunny to carry over its head. */
export function thingModel(id: ThingId): THREE.Group {
  const g = new THREE.Group();
  if (id === "golden") {
    const c = carrotModel(true);
    c.scale.setScalar(2);
    g.add(c);
  } else if (id === "hat") {
    const straw = toon(0xe0c060);
    g.add(part(G.cyl, straw, [0.34, 0.03, 0.34], [0, 0.02, 0]));
    g.add(part(G.cyl, straw, [0.19, 0.16, 0.19], [0, 0.1, 0]));
    g.add(part(G.cyl, toon(0xc8382c), [0.195, 0.04, 0.195], [0, 0.05, 0]));
  } else if (id === "pie") {
    g.add(part(G.cyl, toon(0xe8e4da), [0.3, 0.04, 0.3], [0, 0.02, 0]));
    g.add(part(G.cyl, toon(0xd89a48), [0.25, 0.1, 0.25], [0, 0.08, 0]));
    for (const a of [0, 1.05, 2.1]) g.add(part(G.box, toon(0xb8742a), [0.5, 0.02, 0.04], [0, 0.135, 0], [0, a, 0]));
  } else if (id === "keys") {
    const brass = toon(0xe0b040);
    g.add(part(new THREE.TorusGeometry(1, 0.25, 6, 16), brass, [0.1, 0.1, 0.1], [0, 0.12, 0]));
    for (const s of [-1, 1]) g.add(part(G.box, brass, [0.03, 0.22, 0.02], [s * 0.05, 0, 0], [0, 0, s * 0.3]));
  } else if (id === "pumpkin") {
    const orange = toon(0xe8781a);
    for (let i = 0; i < 6; i++) g.add(part(G.sphere, orange, [0.16, 0.26, 0.32], [Math.sin((i / 6) * Math.PI * 2) * 0.12, 0.26, Math.cos((i / 6) * Math.PI * 2) * 0.12], [0, (i / 6) * Math.PI * 2, 0]));
    g.add(part(G.cyl, toon(0x4a6a2a), [0.04, 0.12, 0.04], [0, 0.55, 0]));
  } else {
    g.add(part(G.box, toon(0xe8c88a), [0.34, 0.06, 0.26], [0, 0.03, 0]));
    g.add(part(G.box, toon(0x6aaa4a), [0.36, 0.03, 0.28], [0, 0.075, 0]));
    g.add(part(G.box, toon(0xd85a4a), [0.32, 0.04, 0.24], [0, 0.105, 0]));
    g.add(part(G.box, toon(0xe8c88a), [0.34, 0.06, 0.26], [0, 0.15, 0]));
  }
  return g;
}

/** A weapon, built to sit in a bunny's paws: the pistol a little brown blaster, the bazooka a long green tube. */
export function weaponModel(id: "pistol" | "bazooka"): THREE.Group {
  const g = new THREE.Group();
  const brown = toon(0x7a4a22);
  const green = toon(0x4a8a3a);
  const dark = toon(0x2a2420);
  if (id === "pistol") {
    g.add(part(G.box, brown, [0.12, 0.12, 0.3], [0, 0.06, 0.05]));
    g.add(part(G.cyl, dark, [0.04, 0.16, 0.04], [0, 0.07, 0.27], [Math.PI / 2, 0, 0]));
    g.add(part(G.box, brown, [0.08, 0.16, 0.08], [0, -0.05, -0.04], [0.3, 0, 0]));
    g.add(part(G.sphere, toon(0x5a3418), [0.07, 0.06, 0.07], [0, 0.16, 0]));
  } else {
    g.add(part(G.cyl, green, [0.1, 0.9, 0.1], [0, 0.08, 0.1], [Math.PI / 2, 0, 0]));
    g.add(part(G.cyl, dark, [0.13, 0.08, 0.13], [0, 0.08, 0.56], [Math.PI / 2, 0, 0]));
    g.add(part(G.box, green, [0.06, 0.16, 0.06], [0, -0.06, 0.05]));
    g.add(part(G.sphere, toon(0x5a3418), [0.09, 0.08, 0.09], [0, 0.2, -0.1]));
  }
  return g;
}

/** A poop in flight: three brown blobs stacked into a swirl. */
export function poopModel(big: boolean): THREE.Group {
  const g = new THREE.Group();
  const brown = toon(0x6a3a1a);
  g.add(part(G.sphere, brown, [0.12, 0.07, 0.12], [0, 0, 0]));
  g.add(part(G.sphere, brown, [0.09, 0.06, 0.09], [0, 0.07, 0]));
  g.add(part(G.sphere, brown, [0.05, 0.05, 0.05], [0, 0.13, 0]));
  g.scale.setScalar(big ? 2.2 : 1);
  return g;
}

export interface HealthBar {
  root: THREE.Group;
  fill: THREE.Mesh;
}

/** A health bar to float over a farmer's head: red behind, green in front, turned to face the camera each frame. */
export function healthBar(): HealthBar {
  const root = new THREE.Group();
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.16), new THREE.MeshBasicMaterial({ color: 0x8a1a12, depthTest: false }));
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.16).translate(0.6, 0, 0), new THREE.MeshBasicMaterial({ color: 0x5ad04a, depthTest: false }));
  fill.position.set(-0.6, 0, 0.001);
  back.renderOrder = fill.renderOrder = 10;
  root.add(back, fill);
  return { root, fill };
}
