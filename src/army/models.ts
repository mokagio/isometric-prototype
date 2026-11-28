import * as THREE from "three";
import { buildFigure, consolidate, type Build, type Figure } from "../gods/figure";
import { toon } from "../gods/toon";
import type { Team } from "./combat";
import type { Era, VehicleKind } from "./missions";
import type { RoleId } from "./weapons";

/** Each side's paint: uniforms and vehicles alike wear their team's colour, so a glance says whose they are. */
export const PAINT: Record<Team, { jacket: number; legs: number; band: number; hull: number; dark: number }> = {
  blue: { jacket: 0x3f5f86, legs: 0x2c4262, band: 0x3a8ae0, hull: 0x3d6492, dark: 0x22354f },
  red: { jacket: 0x8e3a2c, legs: 0x5c2620, band: 0xe0402e, hull: 0x9c3a2c, dark: 0x4f1d18 },
};
const OLIVE = 0x56603e;
const STEEL = 0x3a3e44;
const TYRE = 0x1e1e22;
const SKINS = [0xf2d0b0, 0xe0ac7e, 0xc98e5c, 0x9a6440, 0x6a4028];

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  sphere: new THREE.SphereGeometry(1, 16, 12),
  dome: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  cone: new THREE.ConeGeometry(1, 1, 14),
};

function part(geo: THREE.BufferGeometry, mat: THREE.Material, scale: [number, number, number], at: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0]): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(...scale);
  m.position.set(...at);
  m.rotation.set(...rot);
  m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------------------
// Soldiers

export interface Trooper {
  fig: Figure;
  rifle: THREE.Group;
  /** The muzzle flash, shown for a moment after each shot. */
  flash: THREE.Mesh;
  chute: THREE.Group;
}

/** A soldier is the gods' doll in uniform: team-coloured jacket and trousers, boots, a helmet, a rifle at the ready. */
export function trooper(team: Team, era: Era, seed: number, hero = false, role: RoleId = "rifleman"): Trooper {
  const p = PAINT[team];
  const build: Build = {
    body: "flesh",
    skin: SKINS[seed % SKINS.length]!,
    hair: [0x2a1c12, 0x5a3a22, 0xa0642e, 0x1a120c][seed % 4]!,
    hairStyle: "short",
    beard: null,
    band: null,
    tunic: p.jacket,
    sandals: 0x2a2018,
    eyes: 0x1b1b2a,
    eyeGlow: false,
    bulk: 1.05,
    shield: null,
    weapon: "sword",
    blade: 0x000000,
    cape: null,
    uniform: { legs: p.legs, long: true, socks: p.legs, shirt: p.jacket, tie: null },
  };
  const fig = buildFigure(build);
  for (const c of fig.sword.children) c.visible = false;
  fig.slash.scale.setScalar(0);
  for (const m of fig.hairline) m.visible = false;

  const mat = (c: number): THREE.MeshToonMaterial => toon(c);
  const helm = new THREE.Group();
  const gear = new THREE.Group();
  const sleeve = new THREE.Group();
  fig.head.add(helm);
  fig.body.add(gear);
  fig.armL.add(sleeve);

  // Helmet: the Second World War's steel pot with its brim, or a modern rounded one with goggles on the front.
  const shell = mat(era === "ww2" ? OLIVE : team === "blue" ? 0x4a5a48 : 0x5a4a3a);
  const band = mat(hero ? 0xf2c230 : p.band);
  if (era === "ww2") {
    helm.add(part(G.dome, shell, [0.235, 0.2, 0.25], [0, 0.1, -0.01]));
    helm.add(part(G.cyl, shell, [0.29, 0.02, 0.3], [0, 0.1, -0.01]));
  } else {
    helm.add(part(G.dome, shell, [0.235, 0.22, 0.25], [0, 0.07, -0.02]));
    helm.add(part(G.cyl, shell, [0.24, 0.12, 0.255], [0, 0.04, -0.02]));
    helm.add(part(G.box, mat(0x1e2228), [0.26, 0.06, 0.06], [0, 0.2, 0.2]));
  }
  helm.add(part(G.cyl, band, [0.24, 0.035, 0.255], [0, 0.135, -0.01]));

  // Kit: a pack on the back, and a vest or webbing over the jacket.
  const kit = mat(era === "ww2" ? 0x6a6a48 : 0x3a3f36);
  gear.add(part(G.box, kit, [0.34, 0.38, 0.16], [0, 1.18, -0.22]));
  gear.add(part(G.box, kit, [0.42, era === "ww2" ? 0.06 : 0.32, 0.3], [0, era === "ww2" ? 0.96 : 1.2, 0.02]));
  // The hero's arm band, so you can pick yourself out of a crowd of blue.
  if (hero) {
    const gold = mat(0xf2c230);
    sleeve.add(part(G.cyl, gold, [0.09, 0.06, 0.09], [0, -0.12, 0]));
  }

  // A sniper carries a long barrel with a scope; a grenadier a grenade on the chest.
  const rifle = rifleModel(era);
  if (role === "sniper") {
    rifle.add(part(G.cyl, mat(0x2a2c30), [0.014, 0.5, 0.014], [0, 0.02, 0.95], [Math.PI / 2, 0, 0]));
    rifle.add(part(G.cyl, mat(0x1a1c20), [0.035, 0.28, 0.035], [0, 0.11, 0.05], [Math.PI / 2, 0, 0]));
  }
  if (role === "grenadier") gear.add(part(G.sphere, mat(0x3a4a2a), [0.07, 0.08, 0.07], [0.16, 0.98, 0.16]));
  rifle.position.set(-0.14, 1.3, 0.28);
  fig.body.add(rifle);
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: 0xffe08a }));
  flash.position.set(0, 0, 1.12);
  flash.scale.set(1, 1, 2);
  flash.visible = false;
  flash.userData.keep = true;
  rifle.add(flash);
  // Everything added here bakes into one vertex-coloured mesh per joint, as the doll's own parts do.
  const base = toon(0xffffff);
  base.vertexColors = true;
  for (const g of [helm, gear, sleeve, rifle]) consolidate(g, base);

  const chute = parachute(team);
  chute.visible = false;
  fig.root.add(chute);

  fig.mats.push(base);
  return { fig, rifle, flash, chute };
}

function rifleModel(era: Era): THREE.Group {
  const g = new THREE.Group();
  const m = (c: number): THREE.MeshToonMaterial => toon(c);
  const metal = m(0x2a2c30);
  if (era === "ww2") {
    const wood = m(0x7a4a26);
    g.add(part(G.box, wood, [0.06, 0.09, 0.62], [0, -0.02, 0.05]));
    g.add(part(G.box, wood, [0.055, 0.14, 0.26], [0, -0.06, -0.3]));
    g.add(part(G.cyl, metal, [0.016, 0.5, 0.016], [0, 0.02, 0.55], [Math.PI / 2, 0, 0]));
    g.add(part(G.box, metal, [0.03, 0.04, 0.16], [0.03, 0.04, -0.02]));
  } else {
    g.add(part(G.box, metal, [0.07, 0.11, 0.5], [0, 0, 0.05]));
    g.add(part(G.box, metal, [0.05, 0.12, 0.24], [0, -0.03, -0.3]));
    g.add(part(G.box, metal, [0.045, 0.16, 0.07], [0, -0.12, 0.13], [0.25, 0, 0]));
    g.add(part(G.box, metal, [0.04, 0.12, 0.05], [0, -0.1, -0.06]));
    g.add(part(G.cyl, metal, [0.014, 0.42, 0.014], [0, 0.02, 0.5], [Math.PI / 2, 0, 0]));
    g.add(part(G.box, m(0x1a1c20), [0.05, 0.05, 0.14], [0, 0.08, 0.08]));
  }
  return g;
}

function parachute(team: Team): THREE.Group {
  const g = new THREE.Group();
  const canopy = toon(team === "blue" ? 0xe8e4d4 : 0xd8b0a0);
  canopy.side = THREE.DoubleSide;
  const top = new THREE.Mesh(new THREE.SphereGeometry(2.2, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2.6), canopy);
  top.scale.set(1, 0.55, 1);
  top.position.y = 4.4;
  g.add(top);
  const line = new THREE.MeshBasicMaterial({ color: 0x3a3a3a });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const to = new THREE.Vector3(Math.sin(a) * 1.7, 4.4, Math.cos(a) * 1.7);
    const from = new THREE.Vector3(0, 1.5, 0);
    const len = to.distanceTo(from);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, len, 3), line);
    cord.position.copy(from).add(to).multiplyScalar(0.5);
    cord.lookAt(to);
    cord.rotateX(Math.PI / 2);
    g.add(cord);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Vehicles

export interface VehicleModel {
  root: THREE.Group;
  /** A tank's turret, turned by its own heading. */
  turret: THREE.Group | null;
  /** Rotors and propellers, spun while the engine runs. */
  spinners: Array<{ obj: THREE.Object3D; axis: "y" | "z" }>;
  wheels: THREE.Object3D[];
  /** Where shots leave from, in the model's own frame. */
  muzzle: THREE.Object3D;
  mats: THREE.MeshToonMaterial[];
}

export function vehicleModel(kind: VehicleKind, team: Team, era: Era, mark = 1, fire = false): VehicleModel {
  const mats: THREE.MeshToonMaterial[] = [];
  const mat = (c: number): THREE.MeshToonMaterial => toon(c);
  const p = PAINT[team];
  const hull = mat(p.hull);
  const dark = mat(p.dark);
  const steel = mat(STEEL);
  const tyre = mat(TYRE);
  const glass = mat(0x9fc8e0);
  const star = mat(team === "blue" ? 0xf4f1e8 : 0xf2c230);
  const root = new THREE.Group();
  const spinners: VehicleModel["spinners"] = [];
  const wheels: THREE.Object3D[] = [];
  let turret: THREE.Group | null = null;
  const muzzle = new THREE.Object3D();
  // Each wheel is its own group, so merging the body leaves it free to roll.
  const wheel = (m: THREE.Material, scale: [number, number, number], x: number, y: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.add(part(G.cyl, m, scale, [0, 0, 0], [0, 0, Math.PI / 2]));
    wheels.push(g);
    return g;
  };

  if (kind === "jeep") {
    root.add(part(G.box, hull, [1.9, 0.6, 3.8], [0, 0.85, 0]));
    root.add(part(G.box, hull, [1.8, 0.35, 1.4], [0, 1.25, 1.1]));
    root.add(part(G.box, dark, [1.9, 0.12, 0.2], [0, 0.95, 1.95]));
    // Windscreen frame, folded up.
    root.add(part(G.box, steel, [1.8, 0.06, 0.06], [0, 1.85, 0.35]));
    root.add(part(G.box, glass, [1.7, 0.5, 0.04], [0, 1.6, 0.35], [-0.15, 0, 0]));
    for (const s of [-1, 1]) root.add(part(G.box, steel, [0.06, 0.6, 0.06], [s * 0.88, 1.55, 0.35]));
    // Seats and the gun on its post at the back.
    root.add(part(G.box, dark, [1.6, 0.3, 1.6], [0, 1.25, -0.6]));
    const gun = new THREE.Group();
    gun.position.set(0, 2.05, -1.0);
    gun.add(part(G.cyl, steel, [0.05, 0.7, 0.05], [0, -0.35, 0]));
    gun.add(part(G.box, steel, [0.16, 0.2, 0.5], [0, 0.05, 0]));
    gun.add(part(G.cyl, steel, [0.035, 0.9, 0.035], [0, 0.08, 0.65], [Math.PI / 2, 0, 0]));
    root.add(gun);
    muzzle.position.set(0, 2.13, 0.2);
    for (const [x, z] of [[-0.95, 1.25], [0.95, 1.25], [-0.95, -1.25], [0.95, -1.25]] as const) {
      root.add(wheel(tyre, [0.45, 0.32, 0.45], x, 0.45, z));
    }
    root.add(part(G.cyl, star, [0.28, 0.02, 0.28], [0, 1.43, 1.2]));
    if (era === "modern") {
      // A hard-top: the modern patrol truck rather than the open jeep.
      root.add(part(G.box, hull, [1.9, 0.12, 2.2], [0, 2.0, -0.2]));
      for (const x of [-0.9, 0.9]) for (const z of [-1.2, 0.8]) root.add(part(G.box, hull, [0.1, 0.8, 0.1], [x, 1.6, z]));
    }
  } else if (kind === "tank") {
    root.add(part(G.box, hull, [2.8, 0.9, 5.2], [0, 1.0, 0]));
    root.add(part(G.box, hull, [2.6, 0.5, 1.2], [0, 0.9, 2.8], [0.5, 0, 0]));
    for (const s of [-1, 1]) {
      root.add(part(G.box, tyre, [0.75, 1.0, 5.8], [s * 1.6, 0.6, 0]));
      for (let i = 0; i < 6; i++) {
        root.add(wheel(steel, [0.38, 0.8, 0.38], s * 1.6, 0.45, -2.3 + i * 0.92));
      }
      root.add(part(G.box, dark, [0.85, 0.1, 5.8], [s * 1.6, 1.15, 0]));
    }
    turret = new THREE.Group();
    turret.position.set(0, 1.45, -0.3);
    if (era === "ww2") {
      turret.add(part(G.cyl, hull, [1.15, 0.8, 1.3], [0, 0.4, 0]));
      turret.add(part(G.dome, hull, [0.5, 0.3, 0.5], [0.4, 0.8, -0.3]));
      turret.add(part(G.cyl, steel, [0.12, 2.8, 0.12], [0, 0.45, 2.3], [Math.PI / 2, 0, 0]));
      muzzle.position.set(0, 1.9, 3.4);
    } else {
      turret.add(part(G.box, hull, [2.4, 0.7, 2.8], [0, 0.35, -0.2]));
      turret.add(part(G.box, hull, [2.0, 0.6, 0.8], [0, 0.3, 1.4], [0.25, 0, 0]));
      turret.add(part(G.box, dark, [2.2, 0.5, 0.9], [0, 0.35, -1.9]));
      turret.add(part(G.cyl, steel, [0.12, 3.8, 0.12], [0, 0.4, 3.4], [Math.PI / 2, 0, 0]));
      turret.add(part(G.cyl, steel, [0.17, 0.6, 0.17], [0, 0.4, 2.2], [Math.PI / 2, 0, 0]));
      muzzle.position.set(0, 1.85, 4.8);
    }
    turret.add(part(G.cyl, star, [0.32, 0.02, 0.32], [0, era === "ww2" ? 0.81 : 0.71, -0.4]));
    root.add(turret);
  } else if (kind === "boat") {
    // A gunboat: pointed bow, low cabin, a gun on the foredeck.
    const deck = mat(0xb8b0a0);
    root.add(part(G.box, hull, [2.4, 1.0, 6.4], [0, 0.4, -0.4]));
    root.add(part(G.cyl, hull, [1.2, 1.0, 1.2], [0, 0.4, 2.8], [0, Math.PI / 4, 0]));
    root.add(part(G.box, dark, [2.5, 0.2, 7.2], [0, -0.05, 0]));
    root.add(part(G.box, deck, [2.2, 0.08, 6.0], [0, 0.94, -0.4]));
    root.add(part(G.box, hull, [1.7, 1.0, 2.0], [0, 1.45, -1.2]));
    root.add(part(G.box, glass, [1.6, 0.4, 0.06], [0, 1.65, -0.18]));
    root.add(part(G.cyl, steel, [0.05, 1.6, 0.05], [0, 2.6, -1.8]));
    root.add(part(G.cyl, star, [0.35, 0.02, 0.35], [0, 1.96, -1.2]));
    const gun = new THREE.Group();
    gun.position.set(0, 1.35, 1.6);
    gun.add(part(G.cyl, steel, [0.3, 0.3, 0.3]));
    gun.add(part(G.cyl, steel, [0.05, 1.1, 0.05], [0, 0.12, 0.6], [Math.PI / 2, 0, 0]));
    root.add(gun);
    muzzle.position.set(0, 1.5, 2.3);
  } else if (kind === "ship") {
    // A battleship: a long grey hull, a tower in the middle, a funnel, and a big gun turret fore.
    const grey = mat(team === "red" ? 0x8a6a62 : 0x6a7a8a);
    root.add(part(G.box, grey, [6.4, 2.6, 22], [0, 0.6, 0]));
    root.add(part(G.cyl, grey, [3.2, 2.6, 3.2], [0, 0.6, 11], [0, Math.PI / 4, 0]));
    root.add(part(G.box, dark, [6.5, 0.4, 24], [0, -0.6, 0.5]));
    root.add(part(G.box, mat(0xa8a090), [6.0, 0.1, 21], [0, 1.95, 0]));
    root.add(part(G.box, grey, [3.6, 2.4, 6], [0, 3.2, -1.5]));
    root.add(part(G.box, grey, [2.4, 2.0, 3], [0, 5.4, -1]));
    root.add(part(G.box, glass, [2.3, 0.4, 0.06], [0, 5.8, 0.52]));
    root.add(part(G.cyl, dark, [0.9, 3.0, 0.9], [0, 5.0, -5.5]));
    root.add(part(G.cyl, steel, [0.08, 4.0, 0.08], [0, 8.2, -1]));
    for (const s2 of [-1, 1]) root.add(part(G.cyl, star, [0.9, 0.02, 0.9], [s2 * 3.22, 1.2, 0], [0, 0, Math.PI / 2]));
    turret = new THREE.Group();
    turret.position.set(0, 2.4, 5.5);
    turret.add(part(G.box, grey, [3.0, 1.2, 3.2], [0, 0.6, 0]));
    for (const s2 of [-0.5, 0.5]) turret.add(part(G.cyl, steel, [0.16, 4.2, 0.16], [s2, 0.7, 3.4], [Math.PI / 2, 0, 0]));
    root.add(turret);
    // A second, rear turret that only looks the part.
    root.add(part(G.box, grey, [2.6, 1.0, 2.8], [0, 2.9, -8.5]));
    for (const s2 of [-0.45, 0.45]) root.add(part(G.cyl, steel, [0.13, 3.4, 0.13], [s2, 3.0, -10.6], [Math.PI / 2, 0, 0]));
    muzzle.position.set(0, 3.1, 11);
  } else if (kind === "sub") {
    // A submarine: a long rounded hull, a conning tower with a periscope, a propeller at the back.
    const grey = mat(team === "red" ? 0x6a4a46 : 0x3e4a5a);
    root.add(part(G.sphere, grey, [1.15, 0.95, 5.2], [0, 0.55, 0]));
    root.add(part(G.box, grey, [0.9, 1.3, 2.2], [0, 1.6, 0.4]));
    root.add(part(G.cyl, grey, [0.45, 1.3, 1.1], [0, 1.6, 1.5]));
    root.add(part(G.box, dark, [2.6, 0.08, 0.7], [0, 1.9, 0.6]));
    root.add(part(G.cyl, steel, [0.07, 1.4, 0.07], [0.2, 2.9, 0.2]));
    root.add(part(G.cyl, steel, [0.07, 0.4, 0.07], [0.2, 3.55, 0.35], [Math.PI / 2, 0, 0]));
    root.add(part(G.box, dark, [2.2, 0.1, 0.6], [0, 0.55, -4.4]));
    root.add(part(G.box, dark, [0.1, 1.2, 0.6], [0, 0.55, -4.4]));
    for (const s2 of [-1, 1]) root.add(part(G.cyl, star, [0.45, 0.02, 0.45], [s2 * 0.46, 1.7, 0.4], [0, 0, Math.PI / 2]));
    const prop = new THREE.Group();
    prop.position.set(0, 0.55, -5.2);
    for (const a of [0, Math.PI / 2]) prop.add(part(G.box, steel, [1.1, 0.16, 0.06], [0, 0, 0], [0, 0, a]));
    spinners.push({ obj: prop, axis: "z" });
    root.add(prop);
    muzzle.position.set(0, 0.6, 5.2);
  } else if (kind === "heli") {
    root.add(part(G.sphere, hull, [1.1, 1.05, 2.1], [0, 1.6, 0.3]));
    root.add(part(G.sphere, glass, [0.9, 0.75, 1.0], [0, 1.85, 1.55]));
    root.add(part(G.cyl, hull, [0.28, 5.0, 0.28], [0, 1.95, -3.6], [Math.PI / 2 - 0.06, 0, 0]));
    root.add(part(G.box, hull, [0.12, 1.3, 0.8], [0, 2.6, -6.0], [-0.3, 0, 0]));
    root.add(part(G.box, hull, [1.6, 0.08, 0.5], [0, 2.1, -5.6]));
    for (const s of [-1, 1]) {
      root.add(part(G.box, steel, [0.1, 0.1, 3.2], [s * 0.9, 0.2, 0.3]));
      root.add(part(G.box, steel, [0.08, 0.6, 0.08], [s * 0.8, 0.5, 1.0], [0, 0, s * 0.3]));
      root.add(part(G.box, steel, [0.08, 0.6, 0.08], [s * 0.8, 0.5, -0.6], [0, 0, s * 0.3]));
      // Rocket pods on stub wings.
      root.add(part(G.box, dark, [0.9, 0.08, 0.5], [s * 1.35, 1.45, 0.2]));
      root.add(part(G.cyl, dark, [0.18, 1.0, 0.18], [s * 1.75, 1.3, 0.3], [Math.PI / 2, 0, 0]));
    }
    root.add(part(G.cyl, steel, [0.12, 0.5, 0.12], [0, 2.75, 0.2]));
    const rotor = new THREE.Group();
    rotor.position.set(0, 3.0, 0.2);
    for (let i = 0; i < 4; i++) rotor.add(part(G.box, steel, [0.3, 0.04, 5.2], [0, 0, 0], [0, (i * Math.PI) / 4, 0]));
    root.add(rotor);
    spinners.push({ obj: rotor, axis: "y" });
    const tail = new THREE.Group();
    tail.position.set(0.15, 2.7, -6.1);
    tail.add(part(G.box, steel, [0.04, 1.3, 0.16]));
    tail.add(part(G.box, steel, [0.04, 0.16, 1.3]));
    root.add(tail);
    spinners.push({ obj: tail, axis: "z" as const });
    root.add(part(G.cyl, star, [0.4, 0.02, 0.4], [1.08, 1.6, 0.2], [0, 0, Math.PI / 2]));
    root.add(part(G.cyl, steel, [0.06, 0.6, 0.06], [0, 0.75, 1.9], [Math.PI / 2, 0, 0]));
    muzzle.position.set(0, 0.75, 2.3);
  } else {
    if (era === "ww2") {
      // A propeller fighter: round nose, straight wings, tail wheel.
      root.add(part(G.cyl, hull, [0.62, 6.4, 0.62], [0, 1.7, 0], [Math.PI / 2, 0, 0]));
      root.add(part(G.cone, hull, [0.62, 2.6, 0.62], [0, 1.75, -4.4], [-Math.PI / 2, 0, 0]));
      root.add(part(G.sphere, steel, [0.66, 0.66, 0.4], [0, 1.7, 3.3]));
      root.add(part(G.sphere, glass, [0.45, 0.42, 0.9], [0, 2.3, 0.4]));
      root.add(part(G.box, hull, [10.5, 0.16, 1.9], [0, 1.45, 0.8]));
      root.add(part(G.box, hull, [3.6, 0.1, 1.0], [0, 1.8, -5.2]));
      root.add(part(G.box, hull, [0.1, 1.3, 1.1], [0, 2.4, -5.3]));
      for (const s of [-1, 1]) {
        root.add(part(G.cyl, star, [0.45, 0.02, 0.45], [s * 3.8, 1.54, 0.8]));
        root.add(part(G.box, steel, [0.1, 1.2, 0.1], [s * 1.2, 0.85, 1.0]));
        root.add(part(G.cyl, tyre, [0.35, 0.18, 0.35], [s * 1.2, 0.35, 1.0], [0, 0, Math.PI / 2]));
      }
      const prop = new THREE.Group();
      prop.position.set(0, 1.7, 3.6);
      prop.add(part(G.box, dark, [0.18, 3.0, 0.06]));
      prop.add(part(G.box, dark, [3.0, 0.18, 0.06]));
      root.add(prop);
      spinners.push({ obj: prop, axis: "z" });
    } else {
      // A jet: pointed nose, swept wings, two fins, glow at the exhaust.
      root.add(part(G.cyl, hull, [0.75, 8.0, 0.75], [0, 1.8, -0.4], [Math.PI / 2, 0, 0]));
      root.add(part(G.cone, hull, [0.75, 3.2, 0.75], [0, 1.8, 5.2], [Math.PI / 2, 0, 0]));
      root.add(part(G.sphere, glass, [0.5, 0.48, 1.4], [0, 2.45, 2.6]));
      const wing = new THREE.Shape([new THREE.Vector2(0, 2.2), new THREE.Vector2(5.2, -1.6), new THREE.Vector2(5.2, -2.6), new THREE.Vector2(0, -2.6)].map((v) => v));
      const wingGeo = new THREE.ExtrudeGeometry(wing, { depth: 0.14, bevelEnabled: false }).rotateX(Math.PI / 2);
      for (const s of [-1, 1]) {
        const w = part(wingGeo, hull, [s, 1, 1], [0, 1.75, -0.6]);
        root.add(w);
        root.add(part(G.box, hull, [0.1, 1.6, 1.4], [s * 0.7, 2.7, -4.0], [-0.35, 0, s * 0.25]));
        root.add(part(G.cyl, star, [0.45, 0.02, 0.45], [s * 3.2, 1.83, -1.6]));
        root.add(part(G.box, steel, [0.1, 1.0, 0.1], [s * 1.1, 0.9, -0.5]));
        root.add(part(G.cyl, tyre, [0.3, 0.2, 0.3], [s * 1.1, 0.35, -0.5], [0, 0, Math.PI / 2]));
      }
      const glow = toon(0xff9a3a, { emissive: 0xff6a1a });
      mats.push(glow);
      root.add(part(G.cyl, glow, [0.55, 0.2, 0.55], [0, 1.8, -4.45], [Math.PI / 2, 0, 0]));
      root.add(part(G.box, steel, [0.1, 1.0, 0.1], [0, 0.9, 3.0]));
      root.add(part(G.cyl, tyre, [0.3, 0.2, 0.3], [0, 0.35, 3.0], [0, 0, Math.PI / 2]));
    }
    muzzle.position.set(0, 0.8, 0);
  }
  root.add(muzzle);

  // Its mark, as gold stripes down both sides, and a size a little bigger with each.
  if (mark > 1) {
    const gold = mat(0xf2c230);
    const side = { jeep: 0.97, tank: 1.45, heli: 1.12, plane: 0.66, boat: 1.22, ship: 3.25, sub: 1.16 }[kind];
    const y = { jeep: 0.9, tank: 1.15, heli: 1.4, plane: 1.7, boat: 0.6, ship: 0.8, sub: 0.6 }[kind];
    for (const s of [-1, 1]) for (let i = 0; i < mark; i++) root.add(part(G.box, gold, [0.04, 0.5, 0.14], [s * side, y, -0.6 + i * 0.3], [0, 0, 0]));
    root.scale.setScalar(1 + 0.06 * (mark - 1));
  }
  // A flamethrower: an orange nozzle on the gun and two fuel tanks on the back.
  if (fire) {
    const fuel = mat(0xd8502a);
    const nozzle = toon(0xff8a1a, { emissive: 0x6a2a00 });
    mats.push(nozzle);
    const into = turret ?? root;
    into.add(part(G.cyl, nozzle, [0.24, 0.5, 0.24], turret ? [0, era === "ww2" ? 0.45 : 0.4, era === "ww2" ? 3.6 : 5.2] : [0, 1.4, 2.2], [Math.PI / 2, 0, 0]));
    for (const s of [-1, 1]) root.add(part(G.cyl, fuel, [0.32, 1.6, 0.32], [s * 0.6, 1.7, -2.4], [Math.PI / 2, 0, 0]));
  }

  const base = toon(0xffffff);
  base.vertexColors = true;
  // The jet's wings are one shape mirrored, which turns one of them inside out.
  base.side = THREE.DoubleSide;
  consolidate(root, base, new Set(mats));
  mats.unshift(base);
  return { root, turret, spinners, wheels, muzzle, mats };
}

/** A burnt-out wreck: every colour goes to soot. */
export function scorch(model: VehicleModel): void {
  for (const m of model.mats) {
    m.color.setScalar(0.22);
    m.emissive.setHex(0);
  }
}

// ---------------------------------------------------------------------------
// Flags

export interface FlagModel {
  root: THREE.Group;
  cloth: THREE.Mesh;
}

/** A flag on its pole: a team-coloured cloth with a white star, rippled by moving its vertices. */
export function flagModel(team: Team, pole = 7): FlagModel {
  const root = new THREE.Group();
  root.add(part(G.cyl, toon(0xd8d4c8), [0.08, pole, 0.08], [0, pole / 2, 0]));
  root.add(part(G.sphere, toon(0xf2c230), [0.18, 0.18, 0.18], [0, pole + 0.1, 0]));
  const geo = new THREE.PlaneGeometry(3, 1.9, 12, 4);
  geo.translate(1.5, 0, 0);
  const c = document.createElement("canvas");
  c.width = 120;
  c.height = 76;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = team === "blue" ? "#2f6fb5" : "#d8382c";
  ctx.fillRect(0, 0, 120, 76);
  ctx.fillStyle = "#f4f1e8";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 26 : 11;
    ctx.lineTo(60 + Math.cos(a) * r, 40 + Math.sin(a) * r);
  }
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const cloth = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ map: tex, side: THREE.DoubleSide }));
  cloth.position.set(0.08, pole - 1, 0);
  cloth.castShadow = true;
  cloth.userData.rest = Float32Array.from(geo.attributes.position!.array);
  root.add(cloth);
  return { root, cloth };
}

/** Ripple a flag's cloth: the further from the pole, the bigger the wave. */
export function wave(flag: FlagModel, t: number): void {
  const pos = flag.cloth.geometry.attributes.position as THREE.BufferAttribute;
  const rest = flag.cloth.userData.rest as Float32Array;
  for (let i = 0; i < pos.count; i++) {
    const x = rest[i * 3]!;
    pos.setZ(i, Math.sin(x * 2.2 - t * 6) * 0.18 * (x / 3));
  }
  pos.needsUpdate = true;
  flag.cloth.geometry.computeVertexNormals();
}

// ---------------------------------------------------------------------------
// Upgrade barrels

/** A yellow barrel with dark hoops and a star on the lid, so it reads as "something good inside". */
export function barrelModel(): THREE.Group {
  const g = new THREE.Group();
  const yellow = toon(0xf2c230, { emissive: 0x2a1c00 });
  const hoop = toon(0x3a3a3a);
  g.add(part(G.cyl, yellow, [0.5, 1.2, 0.5], [0, 0.6, 0]));
  for (const y of [0.2, 1.0]) g.add(part(G.cyl, hoop, [0.52, 0.08, 0.52], [0, y, 0]));
  g.add(part(G.cyl, toon(0xd8382c), [0.28, 0.02, 0.28], [0, 1.21, 0]));
  return g;
}
