import * as THREE from "three";
import { turnToward, yawTo } from "../gods/bearing";
import { buildFigure, flash, poseFigure, type Build, type Figure } from "../gods/figure";
import { autoTurn, dragTurn, lockOn, moveFromStick } from "../gods/follow";
import { toon } from "../gods/toon";
import { createMenu } from "../ui";
import { createControls } from "./controls";
import {
  ballInReach,
  BALL_R,
  GRAVITY,
  HERO_SPEED,
  heroAim,
  lead,
  makeBall,
  makeBully,
  provoke,
  release,
  SAND_SPEED,
  stepBalls,
  strikeBully,
  THROW_SPEED,
  updateBully,
  type Ball,
  type Body,
  type Bully,
} from "./dodge";
import { createHud } from "./hud";
import { nameTag } from "./nameTag";
import { DEFAULT_LOOK, kidBuild, type Look } from "./look";
import { advance, BULLY_HITS, goal, HERO_HEARTS, hasSpade, lines, type Carry, type Event, type Stage } from "./quest";
import { loadSave, SAVE_KEY, storeSave } from "./save";
import { buildPlayground } from "./scene";
import { BALL_SPOTS, BULLY_HOME, DOORS, inSandpit, layoutYard, LOST_BALL, pushOut, SPADE_KID, START, SWINGS, TEACHER, ROUNDABOUT } from "./yard";

// ---------------------------------------------------------------------------
// Stage

const SKY = 0xa8dcf5;
const canvas = document.getElementById("stage") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 60, 190);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
scene.add(new THREE.HemisphereLight(0xe0f0ff, 0x6a8a3a, 1.6));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.3);
const SUN_OFFSET = new THREE.Vector3(24, 50, 30);
const SHADOW_REACH = 32;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 5, far: 140 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 70 : 55;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const playground = buildPlayground();
scene.add(playground.root);

const save = loadSave();
let yard = layoutYard(save.stage === "won");
const hud = createHud();
const controls = createControls();

createMenu("Playground Showdown", {
  onRestart: () => {
    try {
      localStorage.removeItem(SAVE_KEY);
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

/** Kids are the gods' doll, shrunk, with a bigger head so they read as children from behind the camera. */
const KID = 0.72;

function person(build: Build, scale: number, head = 1.22): Figure {
  const fig = buildFigure(build);
  for (const c of fig.sword.children) c.visible = false;
  // A sword's slash has no place in a throw.
  fig.slash.scale.setScalar(0);
  fig.root.scale.setScalar(scale);
  fig.head.scale.setScalar(head);
  scene.add(fig.root);
  return fig;
}

const shadowGeo = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
function blob(r: number): THREE.Mesh {
  const m = new THREE.Mesh(shadowGeo, shadowMat);
  m.scale.setScalar(r);
  scene.add(m);
  return m;
}

const BULLY_BUILD: Build = {
  ...kidBuild(DEFAULT_LOOK),
  skin: 0xf0c8a0,
  hair: 0x7a4a22,
  hairStyle: "short",
  band: null,
  tunic: 0xb81e1e,
  sandals: 0x1a1a22,
  bulk: 1.4,
};
const LILY_BUILD: Build = { ...kidBuild(DEFAULT_LOOK), skin: 0x9a6440, hair: 0x1a120c, hairStyle: "long", band: 0xf2c230, tunic: 0x8a4ab8 };
const TEACHER_BUILD: Build = {
  ...kidBuild(DEFAULT_LOOK),
  skin: 0xf2d0b0,
  hair: 0x8a8a90,
  hairStyle: "long",
  band: null,
  tunic: 0x3f8a6a,
  sandals: 0x3a2a1e,
  bulk: 1,
  uniform: { legs: 0x2a2e3a, long: true, socks: 0x2a2e3a, shirt: 0xf8f6f0, tie: null },
};
const FRIENDS: Build[] = [
  { ...kidBuild(DEFAULT_LOOK), skin: 0xe0ac7e, hair: 0xc8462a, tunic: 0xf2c230 },
  { ...kidBuild(DEFAULT_LOOK), skin: 0x6a4028, hair: 0x1a120c, hairStyle: "bald", tunic: 0x2aa8a8 },
  { ...kidBuild(DEFAULT_LOOK), skin: 0xf2d0b0, hair: 0xe0b85a, hairStyle: "long", band: 0xf08aa8, tunic: 0xf4f1e8 },
  { ...kidBuild(DEFAULT_LOOK), skin: 0xc98e5c, hair: 0x2a1c12, tunic: 0xd8382c },
  { ...kidBuild(DEFAULT_LOOK), skin: 0xe0ac7e, hair: 0x5a3a22, hairStyle: "long", tunic: 0x3f9a3a },
  { ...kidBuild(DEFAULT_LOOK), skin: 0x9a6440, hair: 0x2a1c12, band: 0x2f6fb5, tunic: 0xf08aa8 },
];

// The bully: biggest kid on the playground, red cap on backwards.
const bullyFig = person(BULLY_BUILD, 0.9, 1.12);
{
  const red = toon(0xc8261e);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), red);
  cap.position.set(0, 0.17, -0.005);
  cap.scale.set(1, 0.8, 1.05);
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.2), red);
  brim.position.set(0, 0.19, -0.26);
  const button = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), red);
  button.position.set(0, 0.33, 0);
  bullyFig.head.add(cap, brim, button);
  bullyFig.mats.push(red);
  for (const m of bullyFig.hairline) m.visible = false;
}
const bullyShadow = blob(0.75);
const bullyWas = { x: 0, z: 0 };
const bullyV = { x: 0, z: 0 };
/** A red arrow bobbing over the bully in a fight, so he can be found across a big playground. */
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.5, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xff3a2a, fog: false }));
scene.add(marker);

const lily = person(LILY_BUILD, 0.66);
const lilyShadow = blob(0.5);
const teacher = person(TEACHER_BUILD, 1, 1.05);
const teacherShadow = blob(0.6);
// Glasses, so a grown-up reads as the teacher at a glance.
{
  const rim = toon(0x2a2a30);
  for (const s of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 14), rim);
    lens.position.set(s * 0.062, 0.14, 0.18);
    teacher.head.add(lens);
  }
}

// Name tags over everyone you can talk to.
const tags = { lily: nameTag("Lily"), teacher: nameTag("Mrs Green"), bully: nameTag("Bully") };
for (const t of Object.values(tags)) scene.add(t);

interface Friend {
  fig: Figure;
  shadow: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  to: { x: number; z: number };
  /** On a swing: which seat, or -1 for running about. */
  seat: number;
}
const friends: Friend[] = FRIENDS.map((b, i) => {
  const seat = i < 2 ? i * 2 : -1;
  const fig = person(b, 0.64 + (i % 3) * 0.04);
  const at = { x: -20 + i * 9, z: 20 + (i % 2) * 8 };
  return { fig, shadow: blob(0.45), x: at.x, z: at.z, yaw: 0, to: at, seat };
});

// ---------------------------------------------------------------------------
// The hero

interface Hero {
  x: number;
  z: number;
  y: number;
  vy: number;
  vx: number;
  vz: number;
  yaw: number;
  hearts: number;
  /** Seconds left of the blink after being hit, when nothing else can. */
  hurt: number;
  /** Seconds since the last throw, which drives the arm. */
  threw: number;
  carry: Carry;
}
const hero: Hero = { x: START.x, z: START.z, y: 0, vy: 0, vx: 0, vz: 0, yaw: START.yaw, hearts: HERO_HEARTS, hurt: 0, threw: 9, carry: "none" };
let look: Look = save.look ?? DEFAULT_LOOK;
let heroFig = person(kidBuild(look), KID);
const heroShadow = blob(0.5);

let medal: THREE.Group | null = null;
function wearMedal(fig: Figure): void {
  const g = new THREE.Group();
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.02), toon(0x2f6fb5));
  ribbon.position.set(0, 0.12, 0);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 18).rotateX(Math.PI / 2), toon(0xf2c230, { emissive: 0x3a2a00 }));
  g.add(ribbon, disc);
  g.position.set(0, 1.18, 0.2);
  fig.body.add(g);
  medal = g;
}

// The spade: Lily holds it until she lends it, and then it's in your hand.
function spadeModel(): { root: THREE.Group; sand: THREE.Mesh } {
  const root = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 8), toon(0xe0a040));
  shaft.position.y = 0.2;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.04), toon(0x2f6fb5));
  blade.position.y = 0.68;
  const sand = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xead39a));
  sand.position.set(0, 0.68, 0.04);
  sand.rotation.x = Math.PI / 2;
  sand.scale.set(1, 0.6, 1);
  sand.visible = false;
  root.add(shaft, blade, sand);
  for (const c of root.children) c.castShadow = true;
  return { root, sand };
}
const heroSpade = spadeModel();
const lilySpade = spadeModel();
if (!hasSpade(save.stage)) lily.sword.add(lilySpade.root);

function dressHero(): void {
  scene.remove(heroFig.root);
  heroFig = person(kidBuild(look), KID);
  heroFig.sword.add(heroSpade.root);
  if (save.stage === "won") wearMedal(heroFig);
}
dressHero();

// ---------------------------------------------------------------------------
// Balls

const ballGeo = new THREE.SphereGeometry(BALL_R, 16, 12);
const ballMat = toon(0xd8382c);
const sandGeo = new THREE.IcosahedronGeometry(0.12, 0);
const sandMat = toon(0xead39a);
let nextBall = 1;
let balls: Ball[] = [];
const meshes = new Map<number, THREE.Object3D>();

function addBallMesh(b: Ball): void {
  let mesh: THREE.Object3D;
  if (b.kind === "sand") {
    // A spadeful of sand is a little cloud, not a lump.
    const g = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const grain = new THREE.Mesh(sandGeo, sandMat);
      grain.position.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4);
      grain.scale.setScalar(0.6 + Math.random() * 0.8);
      g.add(grain);
    }
    mesh = g;
  } else {
    const m = new THREE.Mesh(ballGeo, ballMat);
    m.castShadow = true;
    mesh = m;
  }
  scene.add(mesh);
  meshes.set(b.id, mesh);
}

function resetBalls(): void {
  for (const m of meshes.values()) scene.remove(m);
  meshes.clear();
  balls = BALL_SPOTS.map((p) => makeBall(nextBall++, p.x, p.z));
  for (const b of balls) addBallMesh(b);
  if (hero.carry === "ball") hero.carry = "none";
}
resetBalls();

/** Lily's ball: bigger, striped, waiting in the far corner. */
const lostBall = new THREE.Group();
{
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), toon(0xf4f1e8));
  const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 20), toon(0xf2c230));
  const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 20), toon(0x2f6fb5));
  band2.rotation.y = Math.PI / 2;
  lostBall.add(s, band1, band2);
  for (const c of lostBall.children) c.castShadow = true;
  lostBall.position.set(LOST_BALL.x, 0.32, LOST_BALL.z);
  scene.add(lostBall);
}
lostBall.visible = save.stage === "start" || save.stage === "ball";

// ---------------------------------------------------------------------------
// Sparkles and puffs

interface Puff {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}
const puffGeo = new THREE.IcosahedronGeometry(0.08, 0);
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

/** The school bell, rung when the bully says sorry. */
function ringBell(): void {
  try {
    const ctx = new AudioContext();
    for (let k = 0; k < 8; k++) {
      const t = ctx.currentTime + k * 0.16;
      for (const f of [1320, 1980]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = f;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.16);
      }
    }
  } catch {
    // no sound to be had
  }
}

// ---------------------------------------------------------------------------
// The story

let stage: Stage = save.stage;
const bully: Bully = makeBully(BULLY_HOME.x, BULLY_HOME.z);
if (stage === "dodgeball") provoke(bully);
if (stage === "won") {
  bully.state = "sorry";
  bully.x = ROUNDABOUT.x + 4;
  bully.z = ROUNDABOUT.z - 3;
}

/** After he says sorry: the bell, the teacher crossing the yard, the medal, the doors. */
let ending: { t: number; stage: "sorry" | "walk" | "done" } | null = null;
let doorsOpen = stage === "won" ? 1 : 0;
const teacherAt = { x: TEACHER.x, z: TEACHER.z, yaw: 0, moving: false };

function setStage(event: Event): void {
  const next = advance(stage, event);
  if (next === stage) return;
  stage = next;
  save.stage = stage;
  storeSave(save);
}

function sayTo(who: "lily" | "bully" | "teacher"): void {
  const name = who === "lily" ? "Lily" : who === "bully" ? "Bully" : "Mrs Green";
  if (who === "lily") {
    if (stage === "start") {
      hud.say(name, lines("lily", stage, hero.carry));
      setStage("talkLily");
      return;
    }
    if (stage === "ball" && hero.carry === "lostBall") {
      hud.say(name, lines("lily", stage, hero.carry));
      hero.carry = "none";
      setStage("giveBall");
      lily.sword.remove(lilySpade.root);
      hud.banner("You got the spade!", "Scoop some sand in the sandpit", 3);
      burst(hero.x, 1.2, hero.z, 0xf2c230, 14);
      return;
    }
  }
  hud.say(name, lines(who, stage, hero.carry));
}

function startDodgeball(): void {
  setStage("sandHit");
  provoke(bully);
  hero.hearts = HERO_HEARTS;
  hud.say("Bully", ["HEY! Sand in my hair?!", "That's it. DODGEBALL. You're going down!"]);
  hud.banner("Dodgeball!", "Grab a ball and hit him until he says sorry", 3.2);
}

function loseFight(): void {
  hud.banner("Ouch! Try again", "The bully wins this one", 2.8);
  hero.hearts = HERO_HEARTS;
  hero.hurt = 1.5;
  hero.x = 0;
  hero.z = 4;
  bully.hits = 0;
  bully.ball = null;
  bully.x = BULLY_HOME.x;
  bully.z = BULLY_HOME.z;
  bully.state = "fetch";
  bully.t = -1.5;
  resetBalls();
}

function bullySaysSorry(): void {
  setStage("bullySorry");
  hud.say("Bully", ["OK, OK! I give up!", "I'm sorry. I won't be mean any more.", "...Friends?"]);
  hud.banner("He said sorry!", "", 2.6);
  burst(bully.x, 1.6, bully.z, 0xf2c230, 24, 5);
  ending = { t: 0, stage: "sorry" };
}

// ---------------------------------------------------------------------------
// The loop

let camYaw = START.yaw;
let lastDrag = -10;
let clock = 0;
let creating = save.look === null;
const camLook = new THREE.Vector3();
const hand = new THREE.Vector3();

function openCreator(): void {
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
      if (stage === "start") hud.banner("Playground Showdown", "Sunny Hill School · break time", 3);
    },
  );
}
hud.onDressUp(openCreator);
if (creating) openCreator();
else hud.banner("Playground Showdown", "Sunny Hill School · break time", 3);

function heroBody(): Body {
  return { x: hero.x, z: hero.z, y: hero.y, r: 0.35, height: 1.3 };
}
function bullyBody(): Body {
  return { x: bully.x, z: bully.z, y: 0, r: 0.5, height: 1.65 };
}

function interaction(): { label: string; act: () => void } | null {
  const near = (x: number, z: number, r: number): boolean => Math.hypot(hero.x - x, hero.z - z) < r;
  if (near(SPADE_KID.x, SPADE_KID.z, 2.4)) return { label: hero.carry === "lostBall" ? "Give Lily her ball" : "Talk to Lily", act: () => sayTo("lily") };
  if (near(teacherAt.x, teacherAt.z, 2.4)) return { label: "Talk to Mrs Green", act: () => sayTo("teacher") };
  if (stage !== "dodgeball" && near(bully.x, bully.z, 2.6)) return { label: "Talk to the bully", act: () => sayTo("bully") };
  if (lostBall.visible && hero.carry !== "lostBall" && (stage === "ball" || stage === "start") && near(LOST_BALL.x, LOST_BALL.z, 1.8)) {
    return {
      label: "Pick up the ball",
      act: () => {
        dropHeld();
        hero.carry = "lostBall";
        if (stage === "start") hud.say("You", ["A ball with stripes. Somebody must be missing this."]);
      },
    };
  }
  if (hasSpade(stage) && hero.carry !== "sand" && inSandpit(hero.x, hero.z, 0.4)) {
    return {
      label: "Scoop sand",
      act: () => {
        dropHeld();
        hero.carry = "sand";
        burst(hero.x + Math.sin(hero.yaw) * 0.6, 0.4, hero.z + Math.cos(hero.yaw) * 0.6, 0xead39a, 10, 2);
      },
    };
  }
  if (stage === "won" && near(DOORS.x, DOORS.z, 3.4)) return { label: "Go inside", act: () => (location.href = "school-inside.html") };
  return null;
}

/** Put down whatever dodgeball is in hand. */
function dropHeld(): void {
  const held = balls.find((b) => b.held === "hero");
  if (held) {
    held.held = null;
    held.x = hero.x + Math.sin(hero.yaw) * 0.6;
    held.z = hero.z + Math.cos(hero.yaw) * 0.6;
    held.y = BALL_R;
    held.vx = held.vy = held.vz = 0;
  }
  if (hero.carry === "ball") hero.carry = "none";
}

function throwSomething(): void {
  const target = bully.state === "sorry" ? null : lead(hero, bully, bullyV.x, bullyV.z, hero.carry === "sand" ? SAND_SPEED : THROW_SPEED);
  if (hero.carry === "ball") {
    const ball = balls.find((b) => b.held === "hero");
    if (!ball) return;
    const aim = heroAim(hero, target);
    hero.yaw = aim.yaw;
    release(ball, "hero", hero, aim.target, THROW_SPEED, 1);
    hero.carry = "none";
    hero.threw = 0;
  } else if (hero.carry === "sand") {
    const aim = heroAim(hero, target && Math.hypot(target.x - hero.x, target.z - hero.z) < 11 ? target : null);
    hero.yaw = aim.yaw;
    const sand = makeBall(nextBall++, hero.x, hero.z, "sand");
    balls.push(sand);
    addBallMesh(sand);
    release(sand, "hero", hero, aim.target, SAND_SPEED, 1.1);
    hero.carry = "none";
    hero.threw = 0;
  }
}

function update(dt: number): void {
  clock += dt;
  hud.update(dt);
  if (creating) return;

  const turned = controls.takeTurn();
  if (turned !== 0) {
    camYaw = dragTurn(camYaw, turned);
    lastDrag = clock;
  }
  const stick = controls.stick();
  const fighting = stage === "dodgeball" && bully.state !== "sorry";
  if (fighting && clock - lastDrag > 1.2) camYaw = lockOn(camYaw, hero, bully, dt);
  else camYaw = autoTurn(camYaw, stick.x, dt);

  // Walk, and turn to face the way you walk.
  const move = moveFromStick(stick.x, stick.y, camYaw);
  const len = Math.hypot(move.x, move.z);
  const speed = HERO_SPEED * (hero.carry === "lostBall" ? 0.85 : 1);
  hero.vx = move.x * speed;
  hero.vz = move.z * speed;
  if (len > 0.1) hero.yaw = turnToward(hero.yaw, Math.atan2(move.x, move.z), 12 * dt);
  const p = pushOut(yard, hero.x + hero.vx * dt, hero.z + hero.vz * dt, 0.35);
  hero.x = p.x;
  hero.z = p.z;
  if (controls.takeJump() && hero.y <= 0) hero.vy = 6.2;
  hero.vy -= GRAVITY * dt;
  hero.y = Math.max(0, hero.y + hero.vy * dt);
  if (hero.y <= 0) hero.vy = 0;
  hero.hurt = Math.max(0, hero.hurt - dt);
  hero.threw += dt;

  if (controls.takeThrow()) throwSomething();
  if (hero.carry === "none") {
    const ball = ballInReach(hero, balls);
    if (ball) {
      ball.held = "hero";
      hero.carry = "ball";
    }
  }

  const offer = interaction();
  controls.offer(offer?.label ?? null);
  if (controls.takeAct() && offer) offer.act();

  // Balls in flight, and what they catch.
  for (const e of stepBalls(balls, dt, yard, heroBody(), bullyBody())) {
    if (e.kind === "spill") burst(e.ball.x, 0.3, e.ball.z, 0xead39a, 10, 2.5);
    if (e.kind !== "hit") continue;
    const b = e.ball;
    if (e.who === "bully") {
      if (b.kind === "sand") burst(bully.x, 1.6, bully.z, 0xead39a, 18, 3);
      else burst(b.x, b.y, b.z, 0xfff2a0, 10, 4);
      if (stage === "spade" && b.kind === "sand") startDodgeball();
      else if (stage === "dodgeball") {
        flash(bullyFig, 1);
        const ev = strikeBully(bully);
        if (ev.some((x) => x.kind === "sorry")) bullySaysSorry();
        else hud.say("Bully", [["Ow!", "Hey!", "Lucky shot!", "That one stung!", "Grr!"][bully.hits % 5]!]);
      } else if (stage !== "won") hud.say("Bully", ["Ha! That didn't even hurt."]);
    } else if (stage === "dodgeball" && bully.state !== "sorry" && hero.hurt <= 0) {
      hero.hearts -= 1;
      hero.hurt = 1.1;
      const away = yawTo(b.x, b.z, hero.x, hero.z);
      const q = pushOut(yard, hero.x + Math.sin(away) * 1.2, hero.z + Math.cos(away) * 1.2, 0.35);
      hero.x = q.x;
      hero.z = q.z;
      burst(hero.x, 1, hero.z, 0xff6a5a, 10, 3);
      if (hero.hearts <= 0) loseFight();
    }
  }
  for (const [id, mesh] of meshes) {
    if (!balls.some((b) => b.id === id)) {
      scene.remove(mesh);
      meshes.delete(id);
    }
  }

  // The bully.
  if (stage !== "won" || bully.state !== "sorry") {
    const fightOn = stage === "dodgeball";
    updateBully(bully, fightOn || bully.state === "stomp" ? dt : 0, { x: hero.x, z: hero.z, vx: hero.vx, vz: hero.vz, alive: hero.hurt <= 0 || !fightOn }, balls, Math.random);
  }
  const bq = pushOut(yard, bully.x, bully.z, 0.5);
  bully.x = bq.x;
  bully.z = bq.z;
  if (dt > 0) {
    bullyV.x = (bully.x - bullyWas.x) / dt;
    bullyV.z = (bully.z - bullyWas.z) / dt;
  }
  bullyWas.x = bully.x;
  bullyWas.z = bully.z;
  const gap = Math.hypot(bully.x - hero.x, bully.z - hero.z);
  if (gap < 0.9 && gap > 1e-4) {
    bully.x = hero.x + ((bully.x - hero.x) / gap) * 0.9;
    bully.z = hero.z + ((bully.z - hero.z) / gap) * 0.9;
  }

  // After the sorry: the bell, then the teacher comes over with a medal, then the doors.
  if (ending) {
    ending.t += dt;
    if (ending.stage === "sorry" && ending.t > 4) {
      ringBell();
      hud.banner("Ding-ding-ding!", "Mrs Green is coming over", 2.4);
      ending = { t: 0, stage: "walk" };
    } else if (ending.stage === "walk") {
      // She comes round to stand in front of the hero, where the camera can see her hand the medal over.
      const spot = pushOut(yard, hero.x + Math.sin(camYaw) * 2.2, hero.z + Math.cos(camYaw) * 2.2, 0.4);
      const d = Math.hypot(spot.x - teacherAt.x, spot.z - teacherAt.z);
      if (d > 0.4) {
        teacherAt.yaw = turnToward(teacherAt.yaw, yawTo(teacherAt.x, teacherAt.z, spot.x, spot.z), 6 * dt);
        teacherAt.x += Math.sin(teacherAt.yaw) * 4.5 * dt;
        teacherAt.z += Math.cos(teacherAt.yaw) * 4.5 * dt;
        teacherAt.moving = true;
      } else {
        teacherAt.moving = false;
        teacherAt.yaw = yawTo(teacherAt.x, teacherAt.z, hero.x, hero.z);
        hero.yaw = yawTo(hero.x, hero.z, teacherAt.x, teacherAt.z);
        hud.say("Mrs Green", ["Well done! You stood up to him without being mean back.", "This medal is for the Playground Champion.", "And look — the school doors are open!"]);
        hud.banner("Playground Champion!", "You got a medal, and the school is open", 3.5);
        if (!medal) wearMedal(heroFig);
        // Swing round past her shoulder to see the medal on the hero's chest.
        camYaw = yawTo(teacherAt.x, teacherAt.z, hero.x, hero.z) + 0.5;
        lastDrag = clock;
        burst(hero.x, 1.4, hero.z, 0xf2c230, 30, 5);
        ringBell();
        yard = layoutYard(true);
        ending = { t: 0, stage: "done" };
      }
    }
  }
  const wantOpen = stage === "won" && (!ending || ending.stage === "done") ? 1 : 0;
  doorsOpen += (wantOpen - doorsOpen) * Math.min(1, dt * 1.5);
  if (!ending || ending.stage === "done") {
    // Back to her spot by the doors once the medal is given.
    const home = Math.hypot(TEACHER.x - teacherAt.x, TEACHER.z - teacherAt.z);
    teacherAt.moving = home > 0.3 && !hud.talking();
    if (teacherAt.moving) {
      teacherAt.yaw = turnToward(teacherAt.yaw, yawTo(teacherAt.x, teacherAt.z, TEACHER.x, TEACHER.z), 6 * dt);
      teacherAt.x += Math.sin(teacherAt.yaw) * 2.5 * dt;
      teacherAt.z += Math.cos(teacherAt.yaw) * 2.5 * dt;
    } else if (Math.hypot(hero.x - teacherAt.x, hero.z - teacherAt.z) < 6) {
      teacherAt.yaw = turnToward(teacherAt.yaw, yawTo(teacherAt.x, teacherAt.z, hero.x, hero.z), 4 * dt);
    } else teacherAt.yaw = turnToward(teacherAt.yaw, 0, 2 * dt);
  }

  // Kids running about: each heads for a spot in the middle of the field, then picks another.
  for (const f of friends) {
    if (f.seat >= 0) continue;
    if (Math.hypot(f.to.x - f.x, f.to.z - f.z) < 1) f.to = { x: -40 + Math.random() * 80, z: -10 + Math.random() * 50 };
    f.yaw = turnToward(f.yaw, yawTo(f.x, f.z, f.to.x, f.to.z), 5 * dt);
    const q = pushOut(yard, f.x + Math.sin(f.yaw) * 3 * dt, f.z + Math.cos(f.yaw) * 3 * dt, 0.3);
    if (Math.hypot(q.x - f.x, q.z - f.z) < 3 * dt * 0.5) f.to = { x: f.x - Math.sin(f.yaw) * 10, z: f.z - Math.cos(f.yaw) * 10 };
    f.x = q.x;
    f.z = q.z;
  }

  // Puffs fall and fade.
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
  // The hero.
  heroFig.root.position.set(hero.x, hero.y, hero.z);
  heroFig.root.rotation.y = hero.yaw;
  const moving = Math.hypot(hero.vx, hero.vz) > 0.3 && hero.y <= 0;
  poseFigure(heroFig, dt, { speed: moving ? HERO_SPEED : 0, swing: hero.threw < 0.42 ? hero.threw / 0.42 : -1, raise: hero.carry === "lostBall" ? 0.5 : 0 });
  flash(heroFig, hero.hurt > 0 && Math.sin(clock * 30) > 0 ? 0.6 : 0, 0xff4a3a);
  heroShadow.position.set(hero.x, 0.04, hero.z);
  heroShadow.scale.setScalar(0.5 / (1 + hero.y * 0.4));
  heroSpade.root.visible = hasSpade(stage) && hero.carry !== "ball" && hero.carry !== "lostBall";
  heroSpade.sand.visible = hero.carry === "sand";

  // Whatever is held rides in the holder's hand.
  heroFig.sword.getWorldPosition(hand);
  for (const b of balls) {
    const mesh = meshes.get(b.id)!;
    if (b.held === "hero") mesh.position.copy(hand);
    else if (b.held === "bully") bullyFig.sword.getWorldPosition(mesh.position);
    else mesh.position.set(b.x, b.y, b.z);
    if (b.kind === "sand") mesh.rotation.y += dt * 8;
  }
  if (hero.carry === "lostBall") {
    lostBall.position.set(hero.x + Math.sin(hero.yaw) * 0.45, hero.y + 1.15, hero.z + Math.cos(hero.yaw) * 0.45);
  } else if (stage === "start" || stage === "ball") {
    lostBall.position.set(LOST_BALL.x, 0.32 + Math.abs(Math.sin(clock * 2)) * 0.12, LOST_BALL.z);
    lostBall.rotation.y += dt;
  }
  lostBall.visible = stage === "start" || stage === "ball";

  // The bully.
  bullyFig.root.position.set(bully.x, 0, bully.z);
  bullyFig.root.rotation.y = bully.yaw;
  let swing = -1;
  if (bully.state === "aim") swing = 0.38 * Math.min(1, bully.t / 0.9);
  else if (bully.state === "recover") swing = 0.38 + 0.62 * Math.min(1, bully.t / 0.5);
  poseFigure(bullyFig, dt, {
    speed: bully.moving ? (bully.state === "stomp" ? 1.8 : 4.3) : 0,
    swing,
    daze: bully.state === "ouch" ? 1 : 0,
    raise: bully.state === "sorry" && stage === "won" && ending?.stage === "sorry" ? 0.6 : 0,
  });
  if (bully.state === "aim") flash(bullyFig, 0.25 + 0.25 * Math.sin(clock * 30), 0xffaa40);
  else flash(bullyFig, bully.state === "ouch" ? Math.max(0, 0.8 - bully.t * 2) : 0);
  bullyShadow.position.set(bully.x, 0.04, bully.z);
  marker.visible = stage === "dodgeball" && bully.state !== "sorry";
  tags.bully.position.set(bully.x, 2.1, bully.z);
  tags.bully.visible = !marker.visible && Math.hypot(bully.x - hero.x, bully.z - hero.z) < 25;
  tags.lily.position.set(SPADE_KID.x, 1.55, SPADE_KID.z);
  tags.lily.visible = Math.hypot(SPADE_KID.x - hero.x, SPADE_KID.z - hero.z) < 25;
  tags.teacher.position.set(teacherAt.x, 2.25, teacherAt.z);
  tags.teacher.visible = Math.hypot(teacherAt.x - hero.x, teacherAt.z - hero.z) < 25;
  // Big enough to spot from the far side of the field, never so big it blocks him up close.
  const markerSize = Math.min(2.5, Math.max(1, Math.hypot(bully.x - hero.x, bully.z - hero.z) / 10));
  marker.scale.setScalar(markerSize);
  marker.position.set(bully.x, 2.1 + markerSize * 0.3 + Math.abs(Math.sin(clock * 4)) * 0.25, bully.z);
  marker.rotation.y += dt * 3;

  // Lily stands by the sandpit, looking at the hero when they come near.
  lily.root.position.set(SPADE_KID.x, 0, SPADE_KID.z);
  lily.root.rotation.y = turnToward(lily.root.rotation.y, Math.hypot(hero.x - SPADE_KID.x, hero.z - SPADE_KID.z) < 10 ? yawTo(SPADE_KID.x, SPADE_KID.z, hero.x, hero.z) : Math.PI, 4 * dt);
  poseFigure(lily, dt, {});
  lilyShadow.position.set(SPADE_KID.x, 0.04, SPADE_KID.z);

  teacher.root.position.set(teacherAt.x, 0, teacherAt.z);
  teacher.root.rotation.y = teacherAt.yaw;
  poseFigure(teacher, dt, { speed: teacherAt.moving ? 3 : 0 });
  teacherShadow.position.set(teacherAt.x, 0.04, teacherAt.z);

  // The swings swing, two with somebody on.
  playground.swings.forEach((s, i) => {
    s.rotation.x = Math.sin(clock * 1.9 + i) * (i === 1 ? 0.08 : 0.55);
  });
  playground.roundabout.rotation.y += dt * 0.7;
  for (const f of friends) {
    if (f.seat >= 0) {
      const pivot = playground.swings[f.seat]!;
      const a = pivot.rotation.x;
      f.fig.root.position.set(SWINGS.x + (f.seat - 1) * 2.6, 3 - Math.cos(a) * 2.4 - 0.58, SWINGS.z - Math.sin(a) * 2.4);
      f.fig.root.rotation.y = 0;
      poseFigure(f.fig, dt, {});
      f.fig.hipL.rotation.x = f.fig.hipR.rotation.x = -1.5;
      f.fig.kneeL.rotation.x = f.fig.kneeR.rotation.x = 1.4 - a;
      f.fig.armL.rotation.x = f.fig.armR.rotation.x = -2.6;
      f.shadow.position.set(f.fig.root.position.x, 0.04, f.fig.root.position.z);
    } else {
      f.fig.root.position.set(f.x, 0, f.z);
      f.fig.root.rotation.y = f.yaw;
      poseFigure(f.fig, dt, { speed: 3 });
      f.shadow.position.set(f.x, 0.04, f.z);
    }
  }

  playground.doors[0].rotation.y = doorsOpen * 1.5;
  playground.doors[1].rotation.y = -doorsOpen * 1.5;

  // HUD.
  hud.setGoal(goal(stage, hero.carry));
  hud.setHearts(stage === "dodgeball" ? hero.hearts : null, HERO_HEARTS);
  hud.setSorry(stage === "dodgeball" ? bully.hits / BULLY_HITS : null);
  hud.setCarry({ none: null, ball: "🔴", sand: "⛱️ sand", lostBall: "⚽ Lily's ball" }[hero.carry]);

  // The camera: behind the hero, or in front of them while they choose how they look.
  if (creating) {
    const fx = Math.sin(hero.yaw);
    const fz = Math.cos(hero.yaw);
    camera.position.set(hero.x + fx * 3.2 + fz * 0.6, 1.4, hero.z + fz * 3.2 - fx * 0.6);
    camLook.set(hero.x, 0.85, hero.z);
  } else {
    // Over the right shoulder, so whoever you walk up to is beside the hero rather than behind them.
    const back = 5.4;
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    const side = 0.7;
    camera.position.set(hero.x - fx * back - fz * side, 2.8 + hero.y * 0.5, hero.z - fz * back + fx * side);
    camLook.set(hero.x + fx * 2 - fz * side, 1 + hero.y * 0.5, hero.z + fz * 2 + fx * side);
  }
  camera.lookAt(camLook);

  const texel = (SHADOW_REACH * 2) / sun.shadow.mapSize.x;
  const sx = Math.round(hero.x / texel) * texel;
  const sz = Math.round(hero.z / texel) * texel;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + SUN_OFFSET.x, SUN_OFFSET.y, sz + SUN_OFFSET.z);
  renderer.render(scene, camera);
}

// Dev server only: lets a recording script move things about and read the state.
if (import.meta.env.DEV) {
  Object.assign(window, {
    school: {
      state: () => ({ stage, hero, bully, balls, carry: hero.carry, creating, doorsOpen }),
      teleport(x: number, z: number, yaw = hero.yaw) {
        hero.x = x;
        hero.z = z;
        hero.yaw = yaw;
        camYaw = yaw;
      },
      /** Jump the story to a stage, for recording a later part without playing the earlier one. */
      stage(s: Stage) {
        stage = s;
        save.stage = s;
        if (s === "dodgeball") provoke(bully);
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
