import * as THREE from "three";
import { toon } from "../gods/toon";
import type { FoodKind } from "./restaurant";
import type { MascotKind } from "./thief";

/**
 * The four mascots, all made up for this game: Big Bun the grinning burger,
 * Cluck the giant chicken, Frank the hot-dog clown, and Pizza Pete. They are
 * the cheerful kind of mascot gone a bit wrong in the dark: too tall, too many
 * teeth, eyes that glow. Built from primitives, as everything here is.
 */

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 18),
  sphere: new THREE.SphereGeometry(1, 18, 14),
  cone: new THREE.ConeGeometry(1, 1, 12),
  tri: new THREE.CylinderGeometry(1, 1, 1, 3),
};

function part(geo: THREE.BufferGeometry, mat: THREE.Material, scale: [number, number, number], at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(...scale);
  m.position.set(...at);
  m.rotation.set(...rot);
  return m;
}

export interface MascotModel {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  /** The glowing eyes, brighter when it is after you. */
  eyes: THREE.MeshBasicMaterial;
}

const EYE: Record<MascotKind, number> = { bun: 0xff3a2a, cluck: 0xffd040, frank: 0x7aff5a, pete: 0xff7a1a, rumbles: 0xff1a1a };

/** Rumble Burger's logo: a big purple R on a yellow badge. Drawn on a canvas, so there is no image file. */
export function logoTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f2c230";
  x.beginPath();
  x.arc(64, 64, 62, 0, Math.PI * 2);
  x.fill();
  x.lineWidth = 8;
  x.strokeStyle = "#5a1a7a";
  x.stroke();
  x.fillStyle = "#5a1a7a";
  x.font = "900 92px Georgia, serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("R", 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A grin full of teeth, set into whatever face it is on. */
function grin(face: THREE.Group, y: number, z: number, w: number): void {
  face.add(part(G.box, toon(0x1a0a08), [w, 0.16, 0.05], [0, y, z]));
  const tooth = toon(0xf4f0e0);
  for (let i = 0; i < 7; i++) {
    const x = -w / 2 + (w / 7) * (i + 0.5);
    face.add(part(G.cone, tooth, [0.035, 0.09, 0.035], [x, y + 0.04, z + 0.03], [Math.PI, 0, 0]));
    face.add(part(G.cone, tooth, [0.03, 0.08, 0.03], [x + 0.02, y - 0.05, z + 0.03]));
  }
}

function eyesOn(face: THREE.Group, mat: THREE.MeshBasicMaterial, y: number, z: number, apart: number, size: number): void {
  for (const s of [-1, 1]) {
    face.add(part(G.sphere, toon(0x101010), [size * 1.4, size * 1.4, size * 0.6], [s * apart, y, z]));
    face.add(part(G.sphere, mat, [size * 0.6, size * 0.6, size * 0.4], [s * apart, y, z + size * 0.4]));
  }
}

function limbs(m: Omit<MascotModel, "eyes" | "root" | "body" | "head">, skin: THREE.Material, glove: THREE.Material, shoe: THREE.Material, hip: number, shoulder: number, width: number): void {
  for (const [g, s] of [[m.legL, -1], [m.legR, 1]] as const) {
    g.position.set(s * width * 0.45, hip, 0);
    g.add(part(G.cyl, skin, [0.11, hip, 0.11], [0, -hip / 2, 0]));
    g.add(part(G.box, shoe, [0.26, 0.14, 0.4], [0, -hip + 0.07, 0.08]));
  }
  for (const [g, s] of [[m.armL, -1], [m.armR, 1]] as const) {
    g.position.set(s * width, shoulder, 0);
    g.add(part(G.cyl, skin, [0.09, 0.8, 0.09], [0, -0.4, 0]));
    g.add(part(G.sphere, glove, [0.16, 0.16, 0.16], [0, -0.85, 0]));
  }
}

export function mascotModel(kind: MascotKind): MascotModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  root.add(body, legL, legR);
  body.add(head, armL, armR);
  const eyes = new THREE.MeshBasicMaterial({ color: EYE[kind] });
  const m = { body, head, armL, armR, legL, legR };
  const glove = toon(0xf4f0e8);
  const shoe = toon(0x2a1a14);

  if (kind === "bun") {
    const bun = toon(0xd89040);
    body.add(part(G.cyl, bun, [0.75, 0.35, 0.75], [0, 1.1, 0]));
    body.add(part(G.cyl, toon(0x5a2e16), [0.82, 0.25, 0.82], [0, 1.38, 0]));
    body.add(part(G.cyl, toon(0xf2c230), [0.85, 0.05, 0.85], [0, 1.52, 0], [0, 0.4, 0]));
    body.add(part(G.cyl, toon(0x6ab840), [0.88, 0.06, 0.88], [0, 1.57, 0]));
    head.position.set(0, 1.62, 0);
    head.add(part(G.sphere, bun, [0.8, 0.55, 0.8], [0, 0.2, 0]));
    for (let i = 0; i < 9; i++) head.add(part(G.sphere, toon(0xf4e8c8), [0.04, 0.02, 0.06], [Math.sin(i * 2.4) * 0.5, 0.6, Math.cos(i * 2.4) * 0.5]));
    eyesOn(head, eyes, 0.35, 0.62, 0.24, 0.12);
    // The grin runs round the patty, like the burger itself is the mouth.
    grin(body, 1.38, 0.8, 0.9);
    limbs(m, toon(0x5a2e16), glove, shoe, 0.95, 1.35, 0.85);
  } else if (kind === "cluck") {
    const white = toon(0xf4f0e8);
    body.add(part(G.sphere, white, [0.6, 0.75, 0.55], [0, 1.4, 0]));
    head.position.set(0, 2.25, 0.1);
    head.add(part(G.sphere, white, [0.34, 0.38, 0.34]));
    head.add(part(G.cone, toon(0xf2a020), [0.12, 0.3, 0.12], [0, -0.02, 0.4], [Math.PI / 2, 0, 0]));
    head.add(part(G.sphere, toon(0xd8281e), [0.07, 0.14, 0.05], [0, -0.2, 0.3]));
    for (let i = 0; i < 4; i++) head.add(part(G.sphere, toon(0xd8281e), [0.08, 0.12, 0.05], [0, 0.36 + (i % 2) * 0.03, -0.12 + i * 0.1]));
    eyesOn(head, eyes, 0.1, 0.27, 0.15, 0.08);
    grin(head, -0.12, 0.33, 0.26);
    limbs(m, toon(0xf2a020), white, toon(0xf2a020), 0.75, 1.7, 0.55);
    for (const a of [armL, armR]) a.add(part(G.sphere, white, [0.15, 0.45, 0.35], [0, -0.4, 0]));
  } else if (kind === "frank") {
    const bun = toon(0xe0a050);
    for (const s of [-1, 1]) body.add(part(G.cyl, bun, [0.32, 1.3, 0.32], [s * 0.32, 1.45, -0.05]));
    body.add(part(G.cyl, toon(0xb8442a), [0.3, 1.6, 0.3], [0, 1.6, 0.05]));
    body.add(part(G.box, toon(0xf2c230), [0.08, 1.2, 0.04], [0, 1.6, 0.36], [0, 0, 0.2]));
    head.position.set(0, 2.45, 0.05);
    head.add(part(G.sphere, toon(0xb8442a), [0.3, 0.25, 0.3]));
    head.add(part(G.cone, toon(0xd8382c), [0.22, 0.55, 0.22], [0, 0.45, 0]));
    head.add(part(G.sphere, toon(0xf4f0e8), [0.07, 0.07, 0.07], [0, 0.74, 0]));
    head.add(part(G.sphere, toon(0xff2a2a), [0.08, 0.08, 0.08], [0, -0.02, 0.32]));
    eyesOn(head, eyes, 0.08, 0.24, 0.12, 0.07);
    grin(head, -0.13, 0.27, 0.32);
    limbs(m, toon(0xb8442a), glove, toon(0xd8382c), 0.85, 1.85, 0.5);
  } else if (kind === "rumbles") {
    // Rumble Burger's clown: a striped suit, a ruff, the R on his chest, and a painted face that has cracked.
    const purple = toon(0x5a1a7a);
    const green = toon(0x3a8a3a);
    for (let i = 0; i < 6; i++) body.add(part(G.box, i % 2 ? purple : green, [0.13, 1.0, 0.5], [-0.33 + i * 0.13, 1.55, 0]));
    for (let i = 0; i < 3; i++) body.add(part(G.cyl, toon(0xf4f0e8), [0.42 - i * 0.05, 0.07, 0.36 - i * 0.04], [0, 2.1 + i * 0.05, 0]));
    const badge = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), new THREE.MeshBasicMaterial({ map: logoTexture() }));
    badge.position.set(0.12, 1.75, 0.26);
    body.add(badge);
    head.position.set(0, 2.5, 0);
    const paint = toon(0xf4f0ea);
    head.add(part(G.sphere, paint, [0.3, 0.36, 0.3]));
    // Cracks in the face paint.
    const crack = toon(0x3a3438);
    for (const [x, y, r] of [[0.12, 0.18, 0.5], [-0.15, -0.05, -0.7], [0.05, -0.22, 0.2]] as const) head.add(part(G.box, crack, [0.008, 0.12, 0.01], [x, y, 0.29], [0, 0, r]));
    // Dark diamonds round the eyes, a red nose, and green hair sticking out at the sides.
    for (const s of [-1, 1]) {
      head.add(part(G.cone, toon(0x1a0a1a), [0.07, 0.3, 0.02], [s * 0.11, 0.1, 0.27]));
      head.add(part(G.cone, toon(0x1a0a1a), [0.07, 0.22, 0.02], [s * 0.11, 0.0, 0.27], [Math.PI, 0, 0]));
      for (let k = 0; k < 3; k++) head.add(part(G.sphere, green, [0.12, 0.1, 0.12], [s * (0.3 + k * 0.03), 0.08 - k * 0.1, -0.05]));
    }
    eyesOn(head, eyes, 0.06, 0.27, 0.11, 0.06);
    head.add(part(G.sphere, toon(0xd81a1a), [0.07, 0.07, 0.07], [0, -0.04, 0.32]));
    head.add(part(G.box, toon(0xb81a1a), [0.34, 0.2, 0.04], [0, -0.17, 0.26]));
    grin(head, -0.17, 0.29, 0.3);
    // A little purple top hat with a green band.
    head.add(part(G.cyl, purple, [0.17, 0.3, 0.17], [0.05, 0.45, -0.02], [0, 0, 0.15]));
    head.add(part(G.cyl, green, [0.175, 0.05, 0.175], [0.04, 0.36, -0.02], [0, 0, 0.15]));
    head.add(part(G.cyl, purple, [0.27, 0.03, 0.27], [0.03, 0.31, -0.02], [0, 0, 0.15]));
    limbs(m, purple, toon(0xf4f0e8), toon(0x1a1a1a), 1.05, 2.05, 0.42);
    for (const a of [armL, armR]) a.scale.y = 1.25;
  } else {
    // A slice standing on its point: crust at the top for a head.
    const cheese = toon(0xf2c040);
    body.add(part(G.tri, cheese, [0.85, 0.25, 0.85], [0, 1.55, 0], [Math.PI / 2, Math.PI, 0]));
    body.add(part(G.cone, cheese, [0.55, 1.3, 0.12], [0, 1.25, 0.05], [Math.PI, 0, 0]));
    for (const [x, y] of [[-0.2, 1.65], [0.25, 1.5], [0, 1.2], [-0.15, 1.0]] as const) body.add(part(G.cyl, toon(0xb8281e), [0.12, 0.03, 0.12], [x, y, 0.15], [Math.PI / 2, 0, 0]));
    for (let i = 0; i < 4; i++) body.add(part(G.sphere, cheese, [0.05, 0.14, 0.05], [-0.3 + i * 0.2, 0.85 - (i % 2) * 0.1, 0.1]));
    head.position.set(0, 2.05, 0);
    head.add(part(G.cyl, toon(0xc8823a), [0.18, 1.0, 0.18], [0, 0, 0], [0, 0, Math.PI / 2]));
    eyesOn(body, eyes, 1.78, 0.2, 0.16, 0.08);
    grin(body, 1.45, 0.17, 0.4);
    limbs(m, toon(0xc8823a), glove, shoe, 0.8, 1.6, 0.45);
  }
  return { root, body, head, armL, armR, legL, legR, eyes };
}

/** A stiff, jerky walk, arms out in front, like something that should not be walking at all. */
export function poseMascot(m: MascotModel, t: number, speed: number, angry: boolean): void {
  const step = Math.sin(t * (3 + speed * 1.6));
  const k = Math.min(1, speed / 3);
  m.legL.rotation.x = step * 0.6 * k;
  m.legR.rotation.x = -step * 0.6 * k;
  const reach = angry ? -1.5 : -0.3;
  m.armL.rotation.x = reach + step * 0.2 * k;
  m.armR.rotation.x = reach - step * 0.2 * k;
  // A twitch of the head, now and then.
  m.head.rotation.z = Math.sin(t * 13) > 0.97 ? 0.35 : Math.sin(t * 0.7) * 0.08;
  m.body.position.y = Math.abs(step) * 0.05 * k;
  m.eyes.color.setScalar(1);
  m.eyes.color.multiplyScalar(angry ? 1 : 0.55 + Math.sin(t * 2) * 0.1);
}

/** Something to steal, small enough to grab. */
export function foodModel(kind: FoodKind): THREE.Group {
  const g = new THREE.Group();
  if (kind === "burger") {
    g.add(part(G.cyl, toon(0xd89040), [0.16, 0.05, 0.16], [0, 0.03, 0]));
    g.add(part(G.cyl, toon(0x5a2e16), [0.17, 0.05, 0.17], [0, 0.08, 0]));
    g.add(part(G.sphere, toon(0xd89040), [0.16, 0.09, 0.16], [0, 0.12, 0]));
  } else if (kind === "fries") {
    g.add(part(G.box, toon(0xd8382c), [0.16, 0.18, 0.1], [0, 0.09, 0]));
    for (let i = 0; i < 6; i++) g.add(part(G.box, toon(0xf2d060), [0.025, 0.14, 0.025], [-0.06 + i * 0.025, 0.22, (i % 2) * 0.02], [0, 0, (i - 3) * 0.08]));
  } else if (kind === "nuggets") {
    g.add(part(G.box, toon(0xf2c230), [0.2, 0.08, 0.14], [0, 0.04, 0]));
    for (let i = 0; i < 4; i++) g.add(part(G.sphere, toon(0xc8823a), [0.05, 0.035, 0.04], [-0.06 + i * 0.04, 0.1, 0]));
  } else if (kind === "shake") {
    g.add(part(G.cyl, toon(0xf4b0c8), [0.07, 0.24, 0.07], [0, 0.12, 0]));
    g.add(part(G.cyl, toon(0xd8382c), [0.012, 0.18, 0.012], [0.02, 0.3, 0], [0, 0, 0.2]));
  } else if (kind === "hotdog") {
    for (const s of [-1, 1]) g.add(part(G.cyl, toon(0xe0a050), [0.04, 0.28, 0.04], [s * 0.04, 0.05, 0], [0, 0, Math.PI / 2]));
    g.add(part(G.cyl, toon(0xb8442a), [0.035, 0.34, 0.035], [0, 0.08, 0], [0, 0, Math.PI / 2]));
  } else {
    g.add(part(G.tri, toon(0xf2c040), [0.2, 0.03, 0.2], [0, 0.03, 0]));
    g.add(part(G.cyl, toon(0xb8281e), [0.04, 0.02, 0.04], [0.03, 0.05, 0.02]));
  }
  g.scale.setScalar(1.6);
  return g;
}
