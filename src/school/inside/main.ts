import * as THREE from "three";
import { turnToward, yawTo } from "../../gods/bearing";
import { buildFigure, flash, poseFigure, type Build, type Figure } from "../../gods/figure";
import { autoTurn, dragTurn, moveFromStick } from "../../gods/follow";
import { toon } from "../../gods/toon";
import { createMenu } from "../../ui";
import { createControls } from "../controls";
import { GRAVITY, HERO_SPEED } from "../dodge";
import { createHud } from "../hud";
import { nameTag } from "../nameTag";
import { DEFAULT_LOOK, kidBuild, SHIRTS, SKINS, HAIRS, type Look } from "../look";
import { loadSave, storeSave } from "../save";
import { buildSchool, CEILING } from "./building";
import { CHEF_CAUGHT, CHEF_COOKIE, CHEF_GRUMBLE, CHEF_KITCHEN, CHEF_OUT, CHEF_SPEED, makeChef, updateChef } from "./chef";
import { CAFE_OUT, cameraFits, canSee, centreOf, COOKIES, FRIEND_SPOT, FRONT_DOOR, inCafe, inCorridor, inKitchen, JANITOR_START, KEY_SPOT, makeFloor, MUD_SPOT, MY_LOCKER, pagePlaces, PAGES, partAt, pushOut, RING, START, TEACHERS } from "./floor";
import {
  advanceHall,
  angry,
  bankCookie,
  FRIEND,
  friendLines,
  goalText,
  HALL_KEY,
  JANITOR_ALERT,
  JANITOR_CAUGHT,
  JANITOR_LOST,
  JANITOR_SEES,
  JANITOR_WAITS,
  loadHall,
  storeHall,
  takePage,
  TEACHER_NAMES,
  teacherLines,
  type HallEvent,
} from "./hall";
import { JANITOR_SPEED, makeJanitor, MOP_SPEED, SAFE_R, SIGHT, updateJanitor } from "./janitor";
import { makeWalker, wander, type Walker } from "./wander";

// The inside only opens once the bully has said sorry.
const save = loadSave();
if (save.stage !== "won") location.replace("school.html");

// ---------------------------------------------------------------------------
// Stage

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x3a3430);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
scene.add(new THREE.HemisphereLight(0xfffaf0, 0x8a7a6a, 1.7));
const light = new THREE.DirectionalLight(0xfff4e0, 1.5);
light.position.set(0.3, 1, 0.5);
scene.add(light);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 74 : 60;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const PAGE_LIST = pagePlaces();
let hall = loadHall(PAGES);
const floor = makeFloor();
const building = buildSchool(floor);
scene.add(building.root);

const hud = createHud();
const controls = createControls();

createMenu("Inside the School", {
  onRestart: () => {
    try {
      localStorage.removeItem(HALL_KEY);
    } catch {
      // nothing saved to wipe
    }
    location.reload();
  },
  onAllGames: () => {
    location.href = "index.html";
  },
});

// ---------------------------------------------------------------------------
// People

const KID = 0.72;

function person(build: Build, scale: number, head = 1.22): Figure {
  const fig = buildFigure(build);
  for (const c of fig.sword.children) c.visible = false;
  fig.slash.scale.setScalar(0);
  fig.root.scale.setScalar(scale);
  fig.head.scale.setScalar(head);
  scene.add(fig.root);
  return fig;
}

const shadowGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false });
function blob(r: number): THREE.Mesh {
  const m = new THREE.Mesh(shadowGeo, shadowMat);
  m.scale.setScalar(r);
  scene.add(m);
  return m;
}

function glasses(fig: Figure): void {
  const rim = toon(0x2a2a30);
  for (const s of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 14), rim);
    lens.position.set(s * 0.062, 0.14, 0.18);
    fig.head.add(lens);
  }
}

const GROWN_UP: Build = { ...kidBuild(DEFAULT_LOOK), band: null, sandals: 0x2a1c12, bulk: 1 };
const TEACHER_BUILDS: Build[] = [
  { ...GROWN_UP, skin: 0xb07850, hair: 0x1a120c, hairStyle: "long", tunic: 0x8a2a4a, uniform: { legs: 0x2a2e3a, long: true, socks: 0x2a2e3a, shirt: 0xf8f6f0, tie: null } },
  { ...GROWN_UP, skin: 0x5a3420, hair: 0x1a120c, hairStyle: "bald", beard: 0x1a120c, tunic: 0x2a5a8a, uniform: { legs: 0x4a4a52, long: true, socks: 0x4a4a52, shirt: 0xf8f6f0, tie: 0xd8a020 } },
  { ...GROWN_UP, skin: 0xf0c8a8, hair: 0xa0642e, hairStyle: "long", tunic: 0xf2c230, uniform: { legs: 0x2f4a7a, long: true, socks: 0x2f4a7a, shirt: 0xf8f6f0, tie: null } },
];
const teachers = TEACHER_BUILDS.map((b, i) => {
  const fig = person(b, 1, 1.05);
  if (i !== 1) glasses(fig);
  const at = TEACHERS[i]!;
  fig.root.position.set(at.x, 0, at.z);
  const shadow = blob(0.6);
  shadow.position.set(at.x, 0.02, at.z);
  // Each faces out from the wall she stands against, into the corridor.
  const rest = Math.atan2(RING.x0 + 20 - at.x, RING.z0 + 20 - at.z);
  const tag = nameTag(TEACHER_NAMES[i]!);
  tag.position.set(at.x, 2.25, at.z);
  scene.add(tag);
  return { fig, x: at.x, z: at.z, yaw: rest, rest, tag };
});

// The janitor: overalls, a flat cap, a moustache, and a broom.
const janitorFig = person(
  {
    ...GROWN_UP,
    skin: 0xe0b090,
    hair: 0x8a8a90,
    beard: 0x8a8a90,
    tunic: 0x3a5a7a,
    bulk: 1.25,
    uniform: { legs: 0x3a5a7a, long: true, socks: 0x3a5a7a, shirt: 0xe8e0c8, tie: null },
  },
  1.02,
  1.05,
);
{
  const cloth = toon(0x4a5a6a);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), cloth);
  cap.position.set(0, 0.2, 0.0);
  cap.scale.set(1, 0.55, 1.08);
  const peak = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.14), cloth);
  peak.position.set(0, 0.21, 0.2);
  janitorFig.head.add(cap, peak);
  janitorFig.mats.push(cloth);
  for (const m of janitorFig.hairline) m.visible = false;
}
const broom = new THREE.Group();
{
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8), toon(0xb07a45));
  stick.position.y = 0.35;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.1), toon(0x6a4a2a));
  head.position.y = 1.1;
  const bristles = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.09), toon(0xd8b060));
  bristles.position.y = 1.2;
  broom.add(stick, head, bristles);
  janitorFig.sword.add(broom);
}
const janitorShadow = blob(0.65);
const janitor = makeJanitor(JANITOR_START);
/** A red arrow over his head while he's after you. */
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.4, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xff3a2a }));
scene.add(marker);
/** His yellow sign, put down wherever he stops to mop. */
const wetSign = new THREE.Group();
{
  const yellow = toon(0xf2c230);
  for (const s of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.72, 0.03), yellow);
    board.position.set(0, 0.36, s * 0.12);
    board.rotation.x = s * 0.3;
    wetSign.add(board);
  }
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.01), new THREE.MeshBasicMaterial({ color: 0x1c1c22 }));
  mark.position.set(0, 0.42, 0.24);
  mark.rotation.x = 0.3;
  wetSign.add(mark);
  scene.add(wetSign);
}
/** A shiny wet patch round where he's mopping. */
const wetPatch = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.35, depthWrite: false }));
scene.add(wetPatch);

/** The chef: whites, a tall hat, a red face, a moustache, and a rolling pin. */
const chefFig = person(
  {
    ...GROWN_UP,
    skin: 0xf0a088,
    hair: 0x2a1c12,
    hairStyle: "short",
    beard: 0x2a1c12,
    tunic: 0xfaf8f2,
    bulk: 1.4,
    uniform: { legs: 0x3a3a42, long: true, socks: 0x2a2a30, shirt: 0xfaf8f2, tie: 0xd8382c },
  },
  1.04,
  1.08,
);
{
  const white = toon(0xffffff);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.16, 16), white);
  band.position.y = 0.24;
  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 10), white);
  puff.position.y = 0.42;
  puff.scale.set(1, 0.75, 1);
  chefFig.head.add(band, puff);
  chefFig.mats.push(white);
  for (const m of chefFig.hairline) m.visible = false;
  // Cross eyebrows, slanting down to the middle.
  const brow = toon(0x2a1c12);
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.02), brow);
    b.position.set(s * 0.065, 0.2, 0.185);
    b.rotation.z = s * 0.45;
    chefFig.head.add(b);
  }
}
const rollingPin = new THREE.Group();
{
  const wood = toon(0xd8b07a);
  const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 12), wood);
  roller.position.y = 0.55;
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 8), toon(0xa0703a));
  handle.position.y = 0.55;
  rollingPin.add(roller, handle);
  chefFig.sword.add(rollingPin);
}
const chefShadow = blob(0.7);
const chef = makeChef();
let steam = 0;
let grumbled = false;

/** Ordinary kids at break, wandering the corridors, a few to each part of the square. */
interface Kid {
  fig: Figure;
  shadow: THREE.Mesh;
  walk: Walker;
  speed: number;
}
const KID_SPOTS = [
  { x: 22, z: 49.5 },
  { x: 38, z: 50.5 },
  { x: 26, z: 48.5 },
  { x: 50, z: 30 },
  { x: 49, z: 22 },
  { x: 30, z: 13.5 },
  { x: 40, z: 14.5 },
  { x: 13.5, z: 28 },
];
const kids: Kid[] = KID_SPOTS.map((at, i) => {
  const b: Build = {
    ...kidBuild(DEFAULT_LOOK),
    skin: SKINS[(i * 3) % SKINS.length]!,
    hair: HAIRS[(i * 5 + 1) % HAIRS.length]!,
    hairStyle: (["short", "long", "bald", "long"] as const)[i % 4]!,
    tunic: SHIRTS[(i * 3 + 2) % SHIRTS.length]!,
  };
  const fig = person(b, 0.62 + (i % 3) * 0.05);
  return { fig, shadow: blob(0.42), walk: makeWalker(at.x, at.z, 0.3), speed: 1.4 + (i % 3) * 0.5 };
});

/** Sam: leaning on the lockers, and the one who knows where your homework went. */
const friend = person({ ...kidBuild(DEFAULT_LOOK), skin: 0xe0ac7e, hair: 0xe0b85a, hairStyle: "short", tunic: 0xf2c230 }, 0.68);
friend.root.position.set(FRIEND_SPOT.x, 0, FRIEND_SPOT.z);
blob(0.45).position.set(FRIEND_SPOT.x, 0.02, FRIEND_SPOT.z);
let friendYaw = 0;
const friendTag = nameTag(FRIEND);
friendTag.position.set(FRIEND_SPOT.x, 1.55, FRIEND_SPOT.z);
scene.add(friendTag);
/** A yellow "!" over his head while he has something to tell you. */
const bang = new THREE.Group();
{
  const yellow = new THREE.MeshBasicMaterial({ color: 0xf2c230 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.32, 0.1), yellow);
  bar.position.y = 0.12;
  const dot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), yellow);
  dot.position.y = -0.14;
  bang.add(bar, dot);
  scene.add(bang);
}

/** Sam's key on its red keyring, glowing on the floor until it's picked up. */
function keyModel(): THREE.Group {
  const g = new THREE.Group();
  const gold = toon(0xf2c230);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 14), toon(0xd8382c));
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), gold);
  shaft.position.y = 0.16;
  const bit = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.03), gold);
  bit.position.set(0.04, 0.24, 0);
  g.add(ring, shaft, bit);
  return g;
}
const lostKey = new THREE.Group();
{
  const k = keyModel();
  k.scale.setScalar(2.2);
  k.position.y = 0.8;
  const glow = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, opacity: 0.8 }));
  glow.position.y = 0.02;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.22, 2.6, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, opacity: 0.22, depthWrite: false }));
  beam.position.y = 1.3;
  lostKey.add(k, glow, beam);
  lostKey.position.set(KEY_SPOT.x, 0, KEY_SPOT.z);
  scene.add(lostKey);
}

/** Your locker: a gold star on it, and a door that swings open once Sam's key turns. */
const myLocker = new THREE.Group();
const lockerDoor = new THREE.Group();
{
  myLocker.position.set(MY_LOCKER.x, 0, MY_LOCKER.z + 0.245);
  const inside = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.7, 0.01), new THREE.MeshBasicMaterial({ color: 0x1c1c22 }));
  inside.position.y = 0.95;
  lockerDoor.position.x = -0.23;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.8, 0.03), toon(0x4a7ac0));
  door.position.set(0.23, 0.95, 0.02);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.1, 5), new THREE.MeshBasicMaterial({ color: 0xf2c230 }));
  star.position.set(0.23, 1.45, 0.04);
  const tag = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.01), new THREE.MeshBasicMaterial({ color: 0xfffaf0 }));
  tag.position.set(0.23, 1.25, 0.04);
  lockerDoor.add(door, star, tag);
  myLocker.add(inside, lockerDoor);
  scene.add(myLocker);
}
let lockerOpen = 0;

// ---------------------------------------------------------------------------
// The hero, the pages and the homework

const hero = { x: START.x, z: START.z, y: 0, vy: 0, vx: 0, vz: 0, yaw: START.yaw, hurt: 0, muddy: false, cookie: false };
let look: Look = save.look ?? DEFAULT_LOOK;
let heroFig = person(kidBuild(look), KID);
const heroShadow = blob(0.5);

function pageModel(): THREE.Group {
  const g = new THREE.Group();
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.02), toon(0xfffdf6));
  g.add(sheet);
  const ink = new THREE.MeshBasicMaterial({ color: 0x2f6fb5 });
  for (let k = 0; k < 4; k++) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.24 - (k % 2) * 0.06, 0.02, 0.025), ink);
    line.position.set(-(k % 2) * 0.03, 0.12 - k * 0.08, 0);
    g.add(line);
  }
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.05, 5), new THREE.MeshBasicMaterial({ color: 0xd8382c, side: THREE.DoubleSide }));
  star.position.set(0.1, 0.16, 0.015);
  g.add(star);
  return g;
}

/** Every page not yet found floats over the floor, turning, with a glow underneath and a beam so it can be spotted from down a corridor. */
const pageGeo = new THREE.RingGeometry(0.3, 0.45, 24).rotateX(-Math.PI / 2);
const beamGeo = new THREE.CylinderGeometry(0.06, 0.2, 2.6, 10, 1, true);
const pageMeshes = PAGE_LIST.map((p) => {
  const g = new THREE.Group();
  const sheet = pageModel();
  sheet.position.y = 0.9;
  const glow = new THREE.Mesh(pageGeo, new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.7 }));
  glow.position.y = 0.02;
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.18, depthWrite: false }));
  beam.position.y = 1.3;
  g.add(sheet, glow, beam);
  g.position.set(p.x, 0, p.z);
  scene.add(g);
  return { g, sheet };
});

function cookieModel(): THREE.Group {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 14), toon(0xd89a4a));
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  for (let d = 0; d < 4; d++) {
    const bit = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.04), toon(0x3a2214));
    bit.position.set(Math.cos(d * 1.7) * 0.06, Math.sin(d * 1.7) * 0.06, 0);
    g.add(bit);
  }
  return g;
}

/** Whatever's in hand rides in the hero's fist: a stolen cookie, Sam's key, or your homework. */
const inHand = new THREE.Group();
function refreshHand(): void {
  inHand.clear();
  if (hero.cookie) {
    const c = cookieModel();
    c.position.y = 0.1;
    inHand.add(c);
  } else if (hall.step === "give") {
    const folder = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.04), toon(0x2f6fb5));
    const sheet = pageModel();
    sheet.position.z = 0.03;
    const m = new THREE.Group();
    m.add(folder, sheet);
    m.scale.setScalar(0.8);
    m.position.y = 0.15;
    inHand.add(m);
  } else if (hall.step === "locker") {
    const k = keyModel();
    k.scale.setScalar(1.6);
    inHand.add(k);
  }
}

/** Mud on the hero's shoes: brown blobs on the soles. */
const mudMat = toon(0x6a4422);
let mudShoes: THREE.Mesh[] = [];
function dressHero(): void {
  scene.remove(heroFig.root);
  heroFig = person(kidBuild(look), KID);
  heroFig.sword.add(inHand);
  mudShoes = [heroFig.kneeL, heroFig.kneeR].map((knee) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), mudMat);
    m.scale.set(0.085, 0.06, 0.16);
    m.position.set(0, -0.43, 0.05);
    knee.add(m);
    return m;
  });
}
dressHero();
refreshHand();

/** Muddy footprints left behind, fading after a while. */
interface Print {
  mesh: THREE.Mesh;
  life: number;
}
const printGeo = new THREE.CircleGeometry(0.1, 10).rotateX(-Math.PI / 2).scale(0.8, 1, 1.5);
const printMat = new THREE.MeshBasicMaterial({ color: 0x5a3a1e, transparent: true, opacity: 0.85, depthWrite: false });
let prints: Print[] = [];
let stride = 0;
let printSide = 1;
const PRINT_LIFE = 30;

// ---------------------------------------------------------------------------
// Sparkles

interface Puff {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}
const puffGeo = new THREE.IcosahedronGeometry(0.07, 0);
let puffs: Puff[] = [];
function burst(x: number, y: number, z: number, color: number, n: number, speed = 4): void {
  const mat = new THREE.MeshBasicMaterial({ color });
  for (let i = 0; i < n; i++) {
    const mesh = new THREE.Mesh(puffGeo, mat);
    mesh.position.set(x, y, z);
    const a = Math.random() * Math.PI * 2;
    const v = new THREE.Vector3(Math.sin(a) * speed * Math.random(), 2 + Math.random() * speed, Math.cos(a) * speed * Math.random());
    scene.add(mesh);
    puffs.push({ mesh, v, life: 0.6 + Math.random() * 0.4 });
  }
}

// ---------------------------------------------------------------------------
// The story

function step(e: HallEvent): void {
  const next = advanceHall(hall, e);
  if (next === hall) return;
  hall = next;
  storeHall(hall);
  refreshHand();
}

// The doors between the parts stand open.
for (const p of building.padlocks) p.visible = false;
for (const [a, b] of building.doors) {
  a.hinge.rotation.y = a.sign * 1.45;
  b.hinge.rotation.y = b.sign * 1.45;
}

function caught(): void {
  hud.say("Janitor", JANITOR_CAUGHT);
  hud.banner("Caught!", "The janitor marched you back to the front door", 2.6);
  hero.x = START.x;
  hero.z = START.z;
  hero.yaw = START.yaw;
  hero.vy = 0;
  hero.y = 0;
  camYaw = START.yaw;
  hero.hurt = 1.2;
  hero.muddy = false;
  hero.cookie = false;
  refreshHand();
}

function thrownOut(): void {
  hud.say("Chef", CHEF_CAUGHT);
  hud.banner("Caught!", "The chef took his cookie back and threw you out", 2.6);
  hero.x = CAFE_OUT.x;
  hero.z = CAFE_OUT.z;
  hero.yaw = CAFE_OUT.yaw;
  hero.vy = 0;
  hero.y = 0;
  camYaw = CAFE_OUT.yaw;
  hero.hurt = 1.2;
  hero.cookie = false;
  refreshHand();
}

function interaction(): { label: string; act: () => void } | null {
  const near = (x: number, z: number, r: number): boolean => Math.hypot(hero.x - x, hero.z - z) < r;
  if (!hero.muddy && hall.step === "mud" && near(MUD_SPOT.x, MUD_SPOT.z, 1.6)) {
    return {
      label: "Make mud",
      act: () => {
        hero.muddy = true;
        step("makeMud");
        hud.say("You", ["Soil, plus a splash of water... MUD!", "Now, where's that nice clean floor?"]);
        burst(hero.x, 0.4, hero.z, 0x6a4422, 18, 3);
      },
    };
  }
  if (near(FRIEND_SPOT.x, FRIEND_SPOT.z, 2)) {
    return {
      label: `Talk to ${FRIEND}`,
      act: () => {
        hud.say(FRIEND, friendLines(hall));
        if (hall.step === "ask") {
          step("talkSam");
          hud.banner("Find Sam's key!", "It's glowing somewhere in the school", 3);
        }
      },
    };
  }
  if (hall.step === "locker" && near(MY_LOCKER.reach.x, MY_LOCKER.reach.z, 1.4)) {
    return {
      label: "Open your locker",
      act: () => {
        step("openLocker");
        hud.say("You", ["My homework! It was in here all along."]);
        hud.banner("Got your homework!", "Hand it in to Mrs Patel", 3);
        burst(MY_LOCKER.x, 1.2, MY_LOCKER.z + 0.5, 0xf2c230, 16, 3);
      },
    };
  }
  for (let i = 0; i < teachers.length; i++) {
    const t = teachers[i]!;
    if (!near(t.x, t.z, 2.2)) continue;
    const name = TEACHER_NAMES[i]!;
    const giving = i === 0 && hall.step === "give";
    return {
      label: giving ? `Give ${name} your homework` : `Talk to ${name}`,
      act: () => {
        hud.say(name, teacherLines(i, hall, PAGES));
        if (giving) {
          step("give");
          hud.banner("Homework handed in!", hall.found.length < PAGES ? `Bonus pages: ${hall.found.length} of ${PAGES} — want to find the rest?` : "And every bonus page!", 3.5);
          burst(hero.x, 1.2, hero.z, 0xf2c230, 24, 5);
        }
      },
    };
  }
  if (!hero.cookie && inKitchen(hero.x, hero.z) && near(COOKIES.x, COOKIES.z, 1.4)) {
    return {
      label: "Grab a cookie",
      act: () => {
        hero.cookie = true;
        refreshHand();
        hud.say("You", ["Ooh, still warm... now get out before he turns round!"]);
      },
    };
  }
  const door = centreOf(FRONT_DOOR);
  if (near(door.x, door.z, 2.4)) return { label: "Go back outside", act: () => (location.href = "school.html") };
  return null;
}

// ---------------------------------------------------------------------------
// The loop

let camYaw = START.yaw;
let clock = 0;
let creating = false;
let chasedOnce = angry(hall);
const camLook = new THREE.Vector3();
const camAt = new THREE.Vector3();
camera.position.set(START.x, 2.4, START.z + 3);

hud.onDressUp(() => {
  creating = true;
  controls.show(false);
  hud.openCreator(
    look,
    (l) => {
      look = l;
      dressHero();
    },
    () => {
      creating = false;
      save.look = look;
      storeSave(save);
      controls.show(true);
    },
  );
});
hud.banner("Inside the school", "Shh... the janitor's mopping", 3);
if (hall.step === "mud") hud.say("You", ["The janitor's mopping again. He's so fussy about his floor...", "I know! Mud from the science lab. Hee hee."]);

function update(dt: number): void {
  clock += dt;
  hud.update(dt);
  if (creating) return;

  const turned = controls.takeTurn();
  if (turned !== 0) camYaw = dragTurn(camYaw, turned);
  const stick = controls.stick();
  camYaw = autoTurn(camYaw, stick.x, dt);

  const move = moveFromStick(stick.x, stick.y, camYaw);
  hero.vx = move.x * HERO_SPEED;
  hero.vz = move.z * HERO_SPEED;
  if (Math.hypot(move.x, move.z) > 0.1) hero.yaw = turnToward(hero.yaw, Math.atan2(move.x, move.z), 12 * dt);
  const was = { x: hero.x, z: hero.z };
  const p = pushOut(floor, hero.x + hero.vx * dt, hero.z + hero.vz * dt, 0.3);
  hero.x = p.x;
  hero.z = p.z;
  if (controls.takeJump() && hero.y <= 0) hero.vy = 6.2;
  hero.vy -= GRAVITY * dt;
  hero.y = Math.max(0, hero.y + hero.vy * dt);
  if (hero.y <= 0) hero.vy = 0;
  hero.hurt = Math.max(0, hero.hurt - dt);
  controls.takeThrow();

  // Muddy shoes leave a trail.
  if (hero.muddy && hero.y <= 0) {
    stride += Math.hypot(hero.x - was.x, hero.z - was.z);
    if (stride > 0.45) {
      stride = 0;
      printSide = -printSide;
      const mesh = new THREE.Mesh(printGeo, printMat.clone());
      mesh.position.set(hero.x + Math.cos(hero.yaw) * 0.1 * printSide, 0.012, hero.z - Math.sin(hero.yaw) * 0.1 * printSide);
      mesh.rotation.y = hero.yaw;
      scene.add(mesh);
      prints.push({ mesh, life: PRINT_LIFE });
    }
  }
  for (const pr of prints) {
    pr.life -= dt;
    (pr.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.85, pr.life / 5);
  }
  for (const pr of prints.filter((q) => q.life <= 0)) scene.remove(pr.mesh);
  prints = prints.filter((q) => q.life > 0);

  // Walking into a page picks it up, and into Sam's key.
  for (const pg of PAGE_LIST) {
    if (!angry(hall) || hall.found.includes(pg.id) || Math.hypot(hero.x - pg.x, hero.z - pg.z) > 0.9) continue;
    hall = takePage(hall, pg.id);
    storeHall(hall);
    burst(pg.x, 0.9, pg.z, 0xfff2a0, 14, 3);
    hud.banner(hall.found.length >= PAGES ? "Every page!" : "A bonus page!", `${hall.found.length} of ${PAGES}`, 2);
  }
  if (hall.step === "key" && Math.hypot(hero.x - KEY_SPOT.x, hero.z - KEY_SPOT.z) < 0.9) {
    step("takeKey");
    burst(KEY_SPOT.x, 0.8, KEY_SPOT.z, 0xffc040, 16, 3);
    hud.banner("Sam's key!", "Now open your locker, by the science lab", 3);
  }

  const offer = interaction();
  controls.offer(offer?.label ?? null);
  if (controls.takeAct() && offer) offer.act();

  // The janitor. Mud in his corridor, where he can see it, sets him off.
  const safe = teachers.some((t) => Math.hypot(hero.x - t.x, hero.z - t.z) < SAFE_R);
  if (hall.step === "track" && hero.muddy && inCorridor(hero.x, hero.z) && janitor.state === "mop" && canSee(floor, janitor.x, janitor.z, hero.x, hero.z, SIGHT)) {
    step("spotted");
    janitor.state = "alert";
    janitor.t = 0;
    janitor.to = null;
    janitor.field = null;
    hud.say("Janitor", JANITOR_ALERT);
    hud.banner("Run!", "The janitor's after you!", 2.6);
    hud.say("You", ["Run! ...hang on, where's my homework?!"]);
    chasedOnce = true;
  }
  for (const e of updateJanitor(janitor, hero.hurt > 0 ? 0 : dt, floor, { x: hero.x, z: hero.z, safe, wanted: angry(hall) }, Math.random)) {
    if (e === "alert") {
      hud.say("Janitor", chasedOnce ? JANITOR_SEES : JANITOR_ALERT);
      chasedOnce = true;
    } else if (e === "wait") hud.say("Janitor", JANITOR_WAITS);
    else if (e === "lost") hud.say("Janitor", JANITOR_LOST);
    else if (e === "caught") caught();
  }

  // The chef, in his cafeteria. A cookie got out of the door is yours.
  if (hero.cookie && !inCafe(hero.x, hero.z)) {
    hero.cookie = false;
    hall = bankCookie(hall);
    storeHall(hall);
    refreshHand();
    burst(hero.x, 1, hero.z, 0xd89a4a, 14, 3);
    hud.banner("A cookie!", `🍪 ${hall.cookies} got past the chef`, 2.4);
  }
  const inDining = inCafe(hero.x, hero.z) && !inKitchen(hero.x, hero.z);
  if (inDining && !hero.cookie && !grumbled && chef.state !== "chase" && chef.state !== "alert") {
    grumbled = true;
    hud.say("Chef", [CHEF_GRUMBLE[Math.floor(Math.random() * CHEF_GRUMBLE.length)]!]);
  } else if (!inCafe(hero.x, hero.z)) grumbled = false;
  for (const e of updateChef(chef, hero.hurt > 0 ? 0 : dt, floor, { x: hero.x, z: hero.z, cookie: hero.cookie }, Math.random)) {
    if (e === "spotKitchen") {
      hud.say("Chef", CHEF_KITCHEN);
      hud.banner("Run!", "The chef's after you!", 2);
    } else if (e === "spotCookie") {
      hud.say("Chef", CHEF_COOKIE);
      hud.banner("Run!", "Get the cookie out of the door!", 2);
    } else if (e === "caught") thrownOut();
    else if (e === "out") hud.say("Chef", CHEF_OUT);
  }

  // Kids wander about at break, and step out of your way.
  for (const k of kids) {
    wander(k.walk, dt, floor, Math.random, k.speed, [1, 5]);
    const gap = Math.hypot(k.walk.x - hero.x, k.walk.z - hero.z);
    if (gap < 0.65 && gap > 1e-4) {
      const q = pushOut(floor, hero.x + ((k.walk.x - hero.x) / gap) * 0.65, hero.z + ((k.walk.z - hero.z) / gap) * 0.65, 0.3);
      k.walk.x = q.x;
      k.walk.z = q.z;
    }
  }

  // Sam looks at you when you come near, and the locker swings open once it's unlocked.
  friendYaw = turnToward(friendYaw, Math.hypot(hero.x - FRIEND_SPOT.x, hero.z - FRIEND_SPOT.z) < 6 ? yawTo(FRIEND_SPOT.x, FRIEND_SPOT.z, hero.x, hero.z) : 0, 4 * dt);
  lockerOpen += ((hall.step === "give" || hall.step === "done" ? 1 : 0) - lockerOpen) * Math.min(1, dt * 3);

  // Teachers turn to look at you when you come near.
  for (const t of teachers) {
    const near = Math.hypot(hero.x - t.x, hero.z - t.z) < 7;
    t.yaw = turnToward(t.yaw, near ? yawTo(t.x, t.z, hero.x, hero.z) : t.rest, 4 * dt);
  }

  for (const p2 of puffs) {
    p2.life -= dt;
    p2.v.y -= 12 * dt;
    p2.mesh.position.addScaledVector(p2.v, dt);
    p2.mesh.scale.setScalar(Math.max(0.01, p2.life * 1.4));
  }
  for (const p2 of puffs.filter((p3) => p3.life <= 0)) scene.remove(p2.mesh);
  puffs = puffs.filter((p3) => p3.life > 0);
}

function draw(dt: number): void {
  heroFig.root.position.set(hero.x, hero.y, hero.z);
  heroFig.root.rotation.y = hero.yaw;
  const moving = Math.hypot(hero.vx, hero.vz) > 0.3 && hero.y <= 0;
  poseFigure(heroFig, dt, { speed: moving ? HERO_SPEED : 0 });
  flash(heroFig, hero.hurt > 0 && Math.sin(clock * 30) > 0 ? 0.6 : 0, 0xff4a3a);
  heroShadow.position.set(hero.x, 0.02, hero.z);
  heroShadow.scale.setScalar(0.5 / (1 + hero.y * 0.4));
  for (const m of mudShoes) m.visible = hero.muddy;

  PAGE_LIST.forEach((pg, i) => {
    const m = pageMeshes[i]!;
    m.g.visible = angry(hall) && !hall.found.includes(pg.id);
    m.sheet.position.y = 0.85 + Math.sin(clock * 2.4 + i) * 0.1;
    m.sheet.rotation.y += dt * 1.6;
  });

  // The janitor: sweeping as he goes, broom over his head when he runs.
  janitorFig.root.position.set(janitor.x, 0, janitor.z);
  janitorFig.root.rotation.y = janitor.yaw;
  const chasing = janitor.state === "chase" || janitor.state === "alert";
  poseFigure(janitorFig, dt, { speed: janitor.moving ? (chasing ? JANITOR_SPEED : MOP_SPEED) : 0, raise: chasing ? 0.85 : 0 });
  if (!chasing) {
    const sweep = Math.sin(clock * 3);
    janitorFig.armR.rotation.set(-0.5, 0, sweep * 0.35);
    janitorFig.armL.rotation.set(-0.7, 0, -sweep * 0.25);
    janitorFig.elbowR.rotation.x = -0.4;
    janitorFig.elbowL.rotation.x = -0.6;
    janitorFig.body.rotation.y = sweep * 0.2;
    broom.rotation.set(Math.PI * 0.62, 0, 0);
    broom.position.set(0, 0.2, 0.1);
  } else {
    janitorFig.body.rotation.y = 0;
    broom.rotation.set(0, 0, 0);
    broom.position.set(0, -0.3, 0);
  }
  flash(janitorFig, janitor.state === "alert" ? 0.12 + 0.12 * Math.sin(clock * 30) : 0, 0xff6a3a);
  janitorShadow.position.set(janitor.x, 0.02, janitor.z);
  marker.visible = chasing;
  marker.position.set(janitor.x, 2.55 + Math.abs(Math.sin(clock * 4)) * 0.15, janitor.z);
  marker.rotation.y += dt * 3;
  // The sign and the wet floor stay where he last stopped to mop.
  if (janitor.state === "mop" && !janitor.moving && janitor.pause > 0) {
    wetSign.position.set(janitor.x + Math.sin(janitor.yaw + 1.6) * 1.1, 0, janitor.z + Math.cos(janitor.yaw + 1.6) * 1.1);
    wetPatch.position.set(janitor.x, 0.008, janitor.z);
  }

  // The chef: stirring with his back turned, glaring with his fists on his hips, the rolling pin up when he runs.
  chefFig.root.position.set(chef.x, 0, chef.z);
  chefFig.root.rotation.y = chef.yaw;
  const furious = chef.state === "chase" || chef.state === "alert";
  poseFigure(chefFig, dt, { speed: chef.moving ? CHEF_SPEED : 0, raise: furious ? 0.9 : 0 });
  if (chef.state === "stir") {
    const stir = clock * 5;
    chefFig.armR.rotation.set(-0.9 + Math.sin(stir) * 0.15, 0, Math.cos(stir) * 0.2);
    chefFig.elbowR.rotation.x = -0.6;
    chefFig.armL.rotation.set(-0.5, 0, 0.1);
    chefFig.elbowL.rotation.x = -0.5;
    rollingPin.visible = false;
  } else if (chef.state === "glare" || chef.state === "home") {
    if (!chef.moving) {
      for (const [arm, elbow, s] of [
        [chefFig.armL, chefFig.elbowL, 1],
        [chefFig.armR, chefFig.elbowR, -1],
      ] as const) {
        arm.rotation.set(0.2, 0, s * 0.9);
        elbow.rotation.x = -1.6;
      }
    }
    rollingPin.visible = true;
    rollingPin.rotation.set(0, 0, 0);
  } else {
    rollingPin.visible = true;
    rollingPin.rotation.set(0, 0, Math.sin(clock * 14) * 0.3);
  }
  flash(chefFig, furious ? 0.25 + 0.15 * Math.sin(clock * 20) : 0, 0xff3a1a);
  chefShadow.position.set(chef.x, 0.02, chef.z);
  // Steam out of his ears when he's furious.
  steam -= dt;
  if (furious && steam <= 0) {
    steam = 0.18;
    burst(chef.x, 2.2, chef.z, 0xeeeeee, 2, 1.5);
  }

  for (const t of teachers) {
    t.fig.root.rotation.y = t.yaw;
    poseFigure(t.fig, dt, {});
  }
  building.cookies.forEach((c, i) => (c.visible = !(hero.cookie && i === building.cookies.length - 1)));
  for (const k of kids) {
    k.fig.root.position.set(k.walk.x, 0, k.walk.z);
    k.fig.root.rotation.y = k.walk.yaw;
    poseFigure(k.fig, dt, { speed: k.walk.moving ? k.speed * 1.6 : 0 });
    k.shadow.position.set(k.walk.x, 0.02, k.walk.z);
  }

  friend.root.rotation.y = friendYaw;
  poseFigure(friend, dt, {});
  bang.visible = hall.step === "ask";
  bang.position.set(FRIEND_SPOT.x, 2.0 + Math.abs(Math.sin(clock * 4)) * 0.15, FRIEND_SPOT.z);
  // Name tags only for those near enough to matter.
  friendTag.visible = Math.hypot(hero.x - FRIEND_SPOT.x, hero.z - FRIEND_SPOT.z) < 16;
  for (const t of teachers) t.tag.visible = Math.hypot(hero.x - t.x, hero.z - t.z) < 16;
  bang.rotation.y += dt * 2;
  lostKey.visible = hall.step === "key";
  lostKey.children[0]!.rotation.y += dt * 2;
  lostKey.children[0]!.position.y = 0.8 + Math.sin(clock * 2.4) * 0.1;
  lockerDoor.rotation.y = -lockerOpen * 1.9;

  hud.setGoal(goalText(hall, PAGES));
  hud.setHearts(null, 0);
  hud.setSorry(null);
  const pages = angry(hall) ? `📄 ${hall.found.length}/${PAGES}` : null;
  const held = hall.step === "locker" ? " · 🔑 Sam's key" : hall.step === "give" ? " · 📘 homework" : "";
  const carry = hero.muddy && !angry(hall) ? "🟤 muddy shoes" : pages ? pages + held : null;
  const cookies = hall.cookies ? `🍪 ${hall.cookies}` : null;
  hud.setCarry(carry && cookies ? `${carry} · ${cookies}` : (carry ?? cookies));

  // The camera: behind the hero, pulled in rather than through a wall.
  if (creating) {
    const fx = Math.sin(hero.yaw);
    const fz = Math.cos(hero.yaw);
    camera.position.set(hero.x + fx * 2.6 + fz * 0.5, 1.3, hero.z + fz * 2.6 - fx * 0.5);
    camLook.set(hero.x, 0.85, hero.z);
    camera.lookAt(camLook);
  } else {
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    const side = 0.5;
    let back = 4.4;
    for (let d = 0.6; d <= 4.4; d += 0.1) {
      const cx = hero.x - fx * d - fz * side;
      const cz = hero.z - fz * d + fx * side;
      if (!cameraFits(floor, cx + 0.2, cz) || !cameraFits(floor, cx - 0.2, cz) || !cameraFits(floor, cx, cz + 0.2) || !cameraFits(floor, cx, cz - 0.2)) {
        back = Math.max(0.6, d - 0.1);
        break;
      }
    }
    camAt.set(hero.x - fx * back - fz * side, Math.min(CEILING - 0.4, 1.6 + back * 0.28 + hero.y * 0.5), hero.z - fz * back + fx * side);
    camera.position.lerp(camAt, Math.min(1, dt * 10));
    camLook.set(hero.x + fx * 2 - fz * side, 0.9 + hero.y * 0.5, hero.z + fz * 2 + fx * side);
    camera.lookAt(camLook);
  }
  renderer.render(scene, camera);
}

// Dev server only: lets a recording script move things about and read the state.
if (import.meta.env.DEV) {
  Object.assign(window, {
    inside: {
      state: () => ({ hall, hero, janitor: { x: janitor.x, z: janitor.z, state: janitor.state }, chef: { x: chef.x, z: chef.z, state: chef.state, yaw: chef.yaw }, pages: PAGE_LIST, part: partAt(hero.x, hero.z) }),
      teleport(x: number, z: number, yaw = hero.yaw) {
        hero.x = x;
        hero.z = z;
        hero.yaw = yaw;
        camYaw = yaw;
        camera.position.set(x - Math.sin(yaw) * 3, 2.5, z - Math.cos(yaw) * 3);
      },
      chefState(state: typeof chef.state) {
        chef.state = state;
        chef.t = 0;
      },
      janitorTo(x: number, z: number) {
        janitor.x = x;
        janitor.z = z;
        janitor.to = null;
        janitor.field = null;
      },
    },
  });
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  update(dt);
  draw(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
