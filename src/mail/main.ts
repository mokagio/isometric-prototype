import * as THREE from "three";
import { wrap, yawTo } from "../gods/bearing";
import { poseFigure, type Figure } from "../gods/figure";
import { autoTurn, dragTurn, moveFromStick } from "../gods/follow";
import { createMusic, musicButton } from "../music";
import { createMenu } from "../ui";
import { createControls } from "../army/controls";
import { carModel, type CarModel } from "../zombie/models";
import { poopModel } from "../bunny/models";
import { chaseOffer, insideOf, newChase, seen, stepChase, type ChaseGame, type ChaseEvent, type Shell } from "./chase";
import { createHud, type Mode } from "./hud";
import { GALLOPING_MAIL, TIPTOE_POSTIE } from "./songs";
import { boneModel, dogModel, letterModel, mailboxModel, mailmanFigure, personFigure, poseDog, type DogModel } from "./models";
import { buildLights, buildRestaurants, buildStreet, buildTown, GRASS, showLights, SKY, type LightView, type RestaurantView } from "./scene";
import { createSounds } from "./sounds";
import { carAt, walkerAt, type Traffic, type Walker } from "./traffic";
import { dogSpeed, mailboxAt, newStreet, stepStreet, TRIES, WALK, type StreetEvent, type StreetGame } from "./street";

/**
 * The screen and the speakers for both ways to play. The rules are in
 * `street.ts` and `chase.ts`; this file turns the controls into their inputs,
 * draws what they hold, and reacts to the events they leave.
 */

const SAVE_KEY = "mail:save";
function loadSave(): Record<Mode, number> {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Record<Mode, number>>;
    const n = (v: unknown): number => Math.max(0, Math.floor(Number(v) || 0));
    return { street: n(s.street), chase: n(s.chase) };
  } catch {
    return { street: 0, chase: 0 };
  }
}
function storeSave(s: Record<Mode, number>): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    // private window: the game still plays, it just isn't remembered
  }
}

// ---------------------------------------------------------------------------
// Stage

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 70, 220);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 800);
scene.add(new THREE.HemisphereLight(0xeef6ff, GRASS, 1.6));
const sun = new THREE.DirectionalLight(0xfff4dc, 2.4);
const SUN_OFFSET = new THREE.Vector3(30, 60, 24);
const SHADOW_REACH = 34;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 5, far: 200 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
// A sky that fades from hazy pale at the horizon to deep blue overhead, with the sun in it; it moves with the camera.
const HORIZON = 0xd4ecf8;
const sky = (() => {
  const geo = new THREE.SphereGeometry(500, 32, 16);
  const pos = geo.getAttribute("position");
  const colours: number[] = [];
  const low = new THREE.Color(HORIZON);
  const high = new THREE.Color(0x4a8ad8);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.max(0, pos.getY(i) / 500);
    const c = low.clone().lerp(high, Math.pow(k, 0.6));
    colours.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  const disc = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff8e0, fog: false }));
  disc.position.copy(SUN_OFFSET).normalize().multiplyScalar(450);
  dome.add(disc);
  dome.renderOrder = -1;
  scene.add(dome);
  return dome;
})();
scene.background = new THREE.Color(HORIZON);
(scene.fog as THREE.Fog).color.setHex(HORIZON);
document.body.style.background = `#${SKY.toString(16).padStart(6, "0")}`;

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = camera.aspect < 1 ? 72 : 58;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const hud = createHud();
const music = createMusic();
musicButton(music);
music.play(TIPTOE_POSTIE);
const controls = createControls();
controls.orders(null);
controls.weapon(null);

createMenu("Special Delivery", {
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
// Sound

let audio: AudioContext | null = null;
function wakeAudio(): void {
  if (audio) return;
  try {
    audio = new AudioContext();
  } catch {
    audio = null;
  }
}
window.addEventListener("pointerdown", wakeAudio);
window.addEventListener("keydown", wakeAudio);

function tone(freqs: number[], len: number, type: OscillatorType = "triangle", vol = 0.12): void {
  if (!audio) return;
  const t = audio.currentTime;
  freqs.forEach((f, i) => {
    const o = audio!.createOscillator();
    const gain = audio!.createGain();
    o.type = type;
    o.frequency.value = f;
    const at = t + i * len;
    gain.gain.setValueAtTime(vol, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(gain).connect(audio!.destination);
    o.start(at);
    o.stop(at + len);
  });
}
const sounds = createSounds();
/** How loud something is from where the camera stands. */
const near = (x: number, z: number): number => Math.min(1, 10 / (Math.hypot(x - camera.position.x, z - camera.position.z) + 4));
const woof = (size = 0.6): void => sounds.bark(size);

// ---------------------------------------------------------------------------
// The two games, and how they look

type Phase = "title" | "play" | "over";
let phase: Phase = "title";
const save = loadSave();
let mode: Mode = "street";
let street: StreetGame | null = null;
let chase: ChaseGame | null = null;
let world = new THREE.Group();
scene.add(world);

/** The street's pieces that move. */
let mailman: Figure = mailmanFigure();
let dogs: DogModel[] = [];
let boxes: Array<ReturnType<typeof mailboxModel>> = [];
const bone = boneModel();
bone.scale.setScalar(1.6);
const letter = letterModel();
/** The town's: the player's dog, the cars. */
let hero: DogModel = dogModel(0);
let cars: CarModel[] = [];
/** The town going about its day: a car model per car in the traffic, a figure per person walking, and the traffic lights. */
let trafficModels: CarModel[] = [];
let people: Figure[] = [];
let lights: LightView[] = [];
let stepClock = 0;
let eateries: RestaurantView[] = [];
const shells = new Map<Shell, THREE.Group>();
const POOP = 0x6a3a1a;

let clock = 0;
let camYaw = Math.PI / 2;
let lastDrag = -10;
let fireWas = false;
let tossT = -1;
let tossFrom = { x: 0, z: 0, toX: 0, toZ: 0 };
let postedAt = -10;

function clear(): void {
  scene.remove(world);
  world.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
  world = new THREE.Group();
  scene.add(world);
}

/** Build a round's scene, without starting it. */
function build(m: Mode, n: number): void {
  mode = m;
  clear();
  mailman = mailmanFigure();
  world.add(mailman.root);
  if (m === "street") {
    chase = null;
    street = newStreet(n);
    world.add(buildStreet(street.street));
    busy(street.traffic, street.walkers);
    lights = [];
    dogs = street.dogs.map((d, i) => {
      const model = dogModel(i + n, d.size);
      world.add(model.root);
      return model;
    });
    boxes = street.street.houses.map((h) => {
      const box = mailboxModel();
      box.root.position.set(h.mailbox.x, 0, h.mailbox.z);
      box.root.rotation.y = h.side > 0 ? Math.PI : 0;
      world.add(box.root);
      return box;
    });
    world.add(bone, letter);
    camYaw = Math.PI / 2;
  } else {
    street = null;
    chase = newChase(n);
    world.add(buildTown(chase.town));
    eateries = buildRestaurants(chase.town);
    for (const v of eateries) world.add(v.walls, v.roof);
    shells.clear();
    busy(chase.traffic, chase.walkers);
    const l = buildLights(chase.town);
    world.add(l.root);
    lights = l.views;
    hero = dogModel(n);
    world.add(hero.root);
    cars = chase.cars.map((c) => {
      const model = carModel(c.paint);
      world.add(model.root);
      return model;
    });
    camYaw = chase.dog.yaw;
  }
}

function busy(traffic: Traffic[], walkers: Walker[]): void {
  trafficModels = traffic.map((c) => {
    const model = carModel(c.paint);
    world.add(model.root);
    return model;
  });
  people = walkers.map((w) => {
    const fig = personFigure(w.seed);
    world.add(fig.root);
    return fig;
  });
}

/** Cars, people and lights, wherever they have got to. */
function drawBusy(traffic: Traffic[], walkers: Walker[], half: number, dt: number): void {
  traffic.forEach((c, i) => {
    const m = trafficModels[i];
    if (!m) return;
    const at = carAt(c);
    m.root.position.set(at.x, 0, at.z);
    m.root.rotation.y = at.yaw;
    for (const w of m.wheels) w.rotation.x += (c.speed * dt) / 0.38;
  });
  walkers.forEach((w, i) => {
    const fig = people[i];
    if (!fig) return;
    const at = walkerAt(w, half);
    fig.root.position.set(at.x, w.scared > 0 ? Math.abs(Math.sin(w.scared * 9)) * 0.35 : 0, at.z);
    fig.root.rotation.y = at.yaw;
    poseFigure(fig, dt, { speed: w.scared > 0 ? 0 : w.speed });
    if (w.scared > 0) {
      fig.armL.rotation.set(-2.9, 0, 0.4);
      fig.armR.rotation.set(-2.9, 0, -0.4);
    }
  });
  showLights(lights, chase ? chase.clock : 0);
  const nearest = traffic.length ? Math.min(...traffic.map((c) => {
    const at = carAt(c);
    return Math.hypot(at.x - camera.position.x, at.z - camera.position.z);
  })) : null;
  sounds.hum(phase === "play" ? nearest : null);
  sounds.birds(phase === "play");
}

/** A footstep every so often while walking. */
function footsteps(moving: boolean, every: number, paw: boolean, dt: number): void {
  if (!moving || phase !== "play") return;
  stepClock -= dt;
  if (stepClock > 0) return;
  stepClock = every;
  sounds.step(paw);
}

function start(m: Mode, n: number): void {
  build(m, n);
  phase = "play";
  music.play(m === "street" ? TIPTOE_POSTIE : GALLOPING_MAIL);
  hud.playing(true);
  controls.show(true);
  if (m === "street") hud.banner(`Round ${n + 1}`, `Post ${street!.wanted.size} letters — watch out for the dogs!`, 3);
  else hud.banner(`Round ${n + 1}`, "Find the mailman and splat him with your poop bazooka! 💩", 3.2);
}

function showTitle(): void {
  phase = "title";
  hud.playing(false);
  controls.show(false);
  // Something to look at behind the title.
  if (!street && !chase) build("street", 0);
  hud.title(save, (m) => start(m, save[m]));
}

function finish(won: boolean, title: string, lines: string[]): void {
  phase = "over";
  music.play(null);
  controls.show(false);
  const n = mode === "street" ? street!.n : chase!.n;
  if (won && n === save[mode]) {
    save[mode] = n + 1;
    storeSave(save);
  }
  tone(won ? [523, 659, 784, 1046] : [392, 330, 262], 0.14);
  window.setTimeout(
    () =>
      hud.result(
        won,
        title,
        lines,
        () => start(mode, won ? n + 1 : n),
        () => {
          clear();
          street = null;
          chase = null;
          music.play(TIPTOE_POSTIE);
          showTitle();
        },
      ),
    1400,
  );
}

// ---------------------------------------------------------------------------
// Particles

interface Puff {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}
const puffGeo = new THREE.IcosahedronGeometry(1, 0);
const puffMats = new Map<number, THREE.MeshBasicMaterial>();
let puffs: Puff[] = [];
function burst(x: number, y: number, z: number, color: number, n: number, speed = 3, size = 0.08): void {
  let mat = puffMats.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color });
    puffMats.set(color, mat);
  }
  for (let i = 0; i < n; i++) {
    const mesh = new THREE.Mesh(puffGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size);
    const a = Math.random() * Math.PI * 2;
    scene.add(mesh);
    puffs.push({ mesh, v: new THREE.Vector3(Math.sin(a) * speed * Math.random(), 1 + Math.random() * speed, Math.cos(a) * speed * Math.random()), life: 0.5 + Math.random() * 0.4 });
  }
}
function stepPuffs(dt: number): void {
  for (const p of puffs) {
    p.life -= dt;
    p.v.y -= 10 * dt;
    p.mesh.position.addScaledVector(p.v, dt);
    p.mesh.scale.multiplyScalar(1 - dt * 1.5);
    if (p.life <= 0) p.mesh.removeFromParent();
  }
  puffs = puffs.filter((p) => p.life > 0);
}

// ---------------------------------------------------------------------------
// Reacting

function reactStreet(g: StreetGame, ev: StreetEvent): void {
  switch (ev.type) {
    case "deliver": {
      const h = g.street.houses[ev.house]!;
      postedAt = clock;
      burst(h.mailbox.x, 1.5, h.mailbox.z, 0xf2c230, 16, 2.5);
      sounds.clunk();
      if (ev.left > 0) hud.banner("📬 Posted!", `${ev.left} letter${ev.left === 1 ? "" : "s"} to go`, 1.4);
      break;
    }
    case "woof":
      woof(g.dogs[ev.dog]!.size / 1.5);
      hud.banner("Woof! Woof!", "Get out of the garden!", 1.2);
      break;
    case "bitten":
      hud.hit();
      woof(g.dogs[ev.dog]!.size / 1.5);
      hud.banner("The dog got you!", ev.tries > 0 ? `${ev.tries} ${ev.tries === 1 ? "try" : "tries"} left` : "", 2);
      break;
    case "toss":
      tossT = 0;
      tossFrom = { x: ev.x, z: ev.z, toX: ev.toX, toZ: ev.toZ };
      tone([500, 700], 0.06);
      break;
    case "munch":
      hud.banner("🦴 Yum!", "The dog is busy — quick, post the letter!", 2);
      break;
    case "noTreats":
      hud.banner("No treats left!", "", 1.2);
      break;
    case "gate":
      sounds.gate();
      break;
    case "honk":
      sounds.horn(near(ev.x, ev.z));
      break;
    case "won":
      finish(true, "All the mail is posted!", [`Round ${g.n + 1} done, with ${g.tries} ${g.tries === 1 ? "try" : "tries"} to spare.`, "Next round: more letters, and quicker dogs."]);
      break;
    case "lost":
      finish(false, "The dogs won this time", ["Wait for a dog to nap 💤, or toss it a treat 🦴 before you go in."]);
      break;
  }
}

function reactChase(g: ChaseGame, ev: ChaseEvent): void {
  switch (ev.type) {
    case "splat":
      woof();
      burst(ev.x, ev.y + 1, ev.z, POOP, 50, 6, 0.16);
      sounds.splat();
      finish(true, "SPLAT! 💩", [`You got the mailman in round ${g.n + 1}!`, "Next round he's quicker, and starts further away."]);
      break;
    case "miss":
      burst(ev.x, ev.y, ev.z, POOP, 14, 3, 0.1);
      sounds.splat();
      break;
    case "shoot":
      tone([160, 110], 0.08, "square", 0.08);
      break;
    case "hungry":
      hud.banner(ev.food === "burger" ? "He's hungry! 🍔" : "He's hungry! 🍗", ev.food === "burger" ? "He's off to a Burger Barn for lunch… but which one?" : "He's off to a Chicken Shack for lunch… but which one?", 3);
      break;
    case "eating":
      break;
    case "board":
      hud.banner("🚗 Drive!", "Get close, then out with the bazooka!", 1.8);
      break;
    case "climb":
      if (ev.who === "mailman") hud.banner("He's climbing a ladder!", "Follow him up 🪜", 1.6);
      break;
    case "bark":
      woof();
      break;
    case "honk":
      sounds.horn(near(ev.x, ev.z));
      break;
    case "eek":
      sounds.eek(near(ev.x, ev.z));
      break;
    case "bump":
      sounds.clunk();
      break;
    case "door":
      sounds.bell();
      break;
    case "spooked":
      tone([900, 700], 0.06, "square", 0.05);
      hud.banner("He's seen you!", "Chase him!", 1.2);
      break;
    case "jump":
    case "leave":
      break;
  }
}

// ---------------------------------------------------------------------------
// The loop

function update(dt: number): void {
  clock += dt;
  hud.update(dt);
  stepPuffs(dt);
  if (phase !== "play") return;
  const turned = controls.takeTurn();
  if (turned !== 0) {
    camYaw = dragTurn(camYaw, turned);
    lastDrag = clock;
  }
  const stick = controls.stick();
  if (clock - lastDrag > 0.1) camYaw = autoTurn(camYaw, stick.x, dt);
  const dir = moveFromStick(stick.x, stick.y, camYaw);
  const fire = controls.firing();
  const pressed = fire && !fireWas;
  fireWas = fire;
  const act = controls.takeAct();
  controls.takeSwap();
  controls.takeOrder();
  if (street) {
    stepStreet(street, dt, { move: dir, act, toss: pressed, aimYaw: camYaw });
    music.intensity(street.dogs.some((d) => d.mind === "chase") ? 1 : 0);
    for (const ev of street.events) reactStreet(street, ev);
  } else if (chase) {
    const wasRiding = chase.riding;
    stepChase(chase, dt, { move: dir, jump: fire, act, fire: hud.bazookaHeld(), aimYaw: camYaw });
    music.intensity(chase.mind === "flee" ? 1 : 0);
    if (chase.riding && !wasRiding) camYaw = chase.riding.yaw;
    for (const ev of chase.events) reactChase(chase, ev);
  }
}

// ---------------------------------------------------------------------------
// Drawing

const camLook = new THREE.Vector3();

function drawStreet(g: StreetGame, dt: number): void {
  drawBusy(g.traffic, g.walkers, g.street.halfW, dt);
  footsteps(g.moving, 0.32, false, dt);
  sounds.engine(null);
  mailman.root.position.set(g.x, 0, g.z);
  mailman.root.rotation.y = g.yaw;
  poseFigure(mailman, dt, { speed: g.moving ? WALK : 0 });
  // A letter held up for a moment as it goes in.
  letter.visible = clock - postedAt < 0.5;
  if (letter.visible) letter.position.set(g.x + Math.sin(g.yaw) * 0.6, 1.4, g.z + Math.cos(g.yaw) * 0.6);
  g.dogs.forEach((d, i) => {
    const m = dogs[i]!;
    m.root.position.set(d.x, 0, d.z);
    m.root.rotation.y = d.yaw;
    poseDog(m, clock + i, d.moving ? (d.mind === "chase" ? dogSpeed(g, d) : 2.5) : 0, d.mind === "nap", d.mind === "treat" ? 2 : 1);
    if (d.mind === "nap" && Math.random() < dt * 1.5) burst(d.x, 1, d.z, 0xffffff, 1, 0.6, 0.06);
  });
  g.street.houses.forEach((_, i) => {
    const up = g.wanted.has(i);
    boxes[i]!.flag.rotation.x += ((up ? 0 : -1.5) - boxes[i]!.flag.rotation.x) * Math.min(1, dt * 6);
  });
  // The treat: flying in an arc, then lying where it landed.
  if (tossT >= 0) {
    tossT = Math.min(1, tossT + dt / 0.5);
    bone.position.set(tossFrom.x + (tossFrom.toX - tossFrom.x) * tossT, 1 + Math.sin(tossT * Math.PI) * 3 - tossT * 0.9, tossFrom.z + (tossFrom.toZ - tossFrom.z) * tossT);
    bone.rotation.z = clock * 10;
    if (tossT >= 1) tossT = -1;
  } else if (g.treat) {
    bone.position.set(g.treat.x, 0.1, g.treat.z);
    bone.rotation.set(0, 0.5, 0);
  }
  bone.visible = tossT >= 0 || !!g.treat;

  const hearts = Array.from({ length: TRIES }, (_, i) => `<span class="ar-heart${i < g.tries ? "" : " is-empty"}">♥</span>`).join("");
  hud.setCorner(hearts, `📮 Round ${g.n + 1}`, `✉️ ${g.wanted.size} to post · 🦴 ${g.treats}`);
  const next = [...g.wanted].map((i) => g.street.houses[i]!).sort((a, b) => Math.hypot(a.mailbox.x - g.x, a.mailbox.z - g.z) - Math.hypot(b.mailbox.x - g.x, b.mailbox.z - g.z))[0];
  if (next) hud.setPointer(-wrap(yawTo(g.x, g.z, next.mailbox.x, next.mailbox.z) - camYaw), Math.hypot(next.mailbox.x - g.x, next.mailbox.z - g.z), "📬", false);
  const guard = next ? g.dogs.find((d) => d.house === g.street.houses.indexOf(next)) : undefined;
  hud.setGoal(!next ? "" : guard ? (guard.mind === "nap" ? "That dog is napping 💤 — tiptoe in now!" : "A dog guards this one: wait for a nap, or toss a treat 🦴") : "Post the letter in the mailbox with its flag up");
  controls.fireLabel("🦴 Treat");
  hud.showBazooka(false, true);
  controls.offer(phase === "play" && mailboxAt(g) >= 0 ? "📬 Post" : null);

  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  if (phase === "title") {
    const a = clock * 0.1;
    camera.position.set(Math.sin(a) * 20, 12, 16);
    camLook.set(0, 1, -6);
  } else {
    camera.position.set(g.x - fx * 5.6, 2.9, g.z - fz * 5.6);
    camLook.set(g.x + fx * 3, 1.2, g.z + fz * 3);
  }
}

function drawChase(g: ChaseGame, dt: number): void {
  drawBusy(g.traffic, g.walkers, g.town.halfW, dt);
  footsteps(!g.riding && g.dog.moving && g.dog.ground, 0.16, true, dt);
  sounds.engine(g.riding && phase === "play" ? g.riding.speed : null);
  const m = g.mailman;
  mailman.root.position.set(m.x, m.y, m.z);
  mailman.root.rotation.y = m.yaw;
  poseFigure(mailman, dt, { speed: m.moving ? g.rules.speed : 0 });
  if (m.climbing) {
    mailman.armL.rotation.set(-2.8 + Math.sin(clock * 12) * 0.3, 0, 0);
    mailman.armR.rotation.set(-2.8 - Math.sin(clock * 12) * 0.3, 0, 0);
  } else if (!m.ground) {
    mailman.armL.rotation.set(-2.4, 0, 0.3);
    mailman.armR.rotation.set(-2.4, 0, -0.3);
  }
  const d = g.dog;
  g.cars.forEach((c, i) => {
    const model = cars[i]!;
    model.root.position.set(c.car.x, 0, c.car.z);
    model.root.rotation.y = c.car.yaw;
    for (const w of model.wheels) w.rotation.x += (c.car.speed * dt) / 0.38;
  });
  if (g.riding) {
    // Sitting up in the driver's seat, head out over the top.
    const car = g.riding;
    hero.root.position.set(car.x - Math.cos(car.yaw) * 0.45, 0.85, car.z + Math.sin(car.yaw) * 0.45);
    hero.root.rotation.y = car.yaw;
    poseDog(hero, clock, 0, false, 2);
  } else {
    hero.root.position.set(d.x, d.y, d.z);
    hero.root.rotation.y = d.yaw;
    poseDog(hero, clock, d.moving ? 7 : 0, false);
    if (d.climbing) hero.body.rotation.x = -1.2;
    else hero.body.rotation.x = d.ground ? 0 : -0.3;
  }

  hud.setCorner(`<span class="ml-hunger">🍔 Hunger <i><b style="width:${Math.round(g.hunger * 100)}%"></b></i></span>`, `🐕 Round ${g.n + 1}`, g.mind === "flee" ? "🏃 He's running — that makes him hungry!" : g.mind === "eating" ? "🍽️ He's having his lunch somewhere" : g.mind === "lunch" ? "🚶 He's off to lunch" : "🚶 He's strolling about");
  // The arrow points at him while you can see him; otherwise at the nearest place he might be eating.
  const spotted = seen(g);
  const goal = spotted ? m : g.town.restaurants.reduce((a, b) => (Math.hypot(b.door.x - d.x, b.door.z - d.z) < Math.hypot(a.door.x - d.x, a.door.z - d.z) ? b : a)).door;
  hud.setPointer(-wrap(yawTo(d.x, d.z, goal.x, goal.z) - camYaw), Math.hypot(goal.x - d.x, goal.z - d.z), spotted ? "📮" : "🍔", spotted && m.y > 1);
  const what = chaseOffer(g);
  hud.setGoal(spotted ? (m.y > 1 && d.y < 1 && !g.riding ? "He's up on the roofs! Find a ladder 🪜" : "There he is! Splat him with the poop bazooka 💩") : g.mind === "eating" || g.mind === "lunch" ? "He's gone for lunch: check the Burger Barns 🍔 and Chicken Shacks 🍗!" : "Find the mailman! Chasing him makes him hungry.");
  hud.showBazooka(phase === "play", g.cool <= 0);

  // Poop in flight.
  for (const [s, mesh] of shells) {
    if (g.shells.includes(s)) continue;
    mesh.removeFromParent();
    shells.delete(s);
  }
  for (const s of g.shells) {
    let mesh = shells.get(s);
    if (!mesh) {
      mesh = poopModel(true);
      world.add(mesh);
      shells.set(s, mesh);
    }
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.y += dt * 12;
  }
  // Inside a restaurant its roof lifts off and its walls fade.
  for (const v of eateries) {
    const inside = insideOf(g.town, d.x, d.z) === v.r;
    v.roof.visible = !inside;
    for (const c of v.walls.children) {
      const mat = (c as THREE.Mesh).material as THREE.Material;
      mat.transparent = inside;
      mat.opacity = inside ? 0.3 : 1;
      mat.depthWrite = !inside;
    }
  }
  if (g.mind === "eating") {
    // Sat at the table with his lunch.
    poseFigure(mailman, dt, {});
    mailman.hipL.rotation.x = mailman.hipR.rotation.x = -1.5;
    mailman.kneeL.rotation.x = mailman.kneeR.rotation.x = 1.5;
    mailman.root.position.y = -0.45;
    mailman.armR.rotation.set(-1.9 + Math.sin(clock * 6) * 0.3, 0, 0);
  }
  controls.fireLabel(g.riding ? "Woof!" : "Jump");
  controls.offer(phase === "play" ? (what === "out" ? "Get out" : what === "car" ? "🚗 Drive" : what === "ladder" ? "🪜 Climb" : null) : null);

  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  if (g.riding) {
    const car = g.riding;
    camera.position.set(car.x - fx * 8.5, 3.6, car.z - fz * 8.5);
    camLook.set(car.x + fx * 6, 1.5, car.z + fz * 6);
  } else {
    camera.position.set(d.x - fx * 4.4, d.y + 2.2, d.z - fz * 4.4);
    camLook.set(d.x + fx * 3, d.y + 0.6, d.z + fz * 3);
  }
}

function draw(dt: number): void {
  if (street) drawStreet(street, dt);
  else if (chase) drawChase(chase, dt);
  camera.lookAt(camLook);
  sky.position.copy(camera.position);
  const texel = (SHADOW_REACH * 2) / sun.shadow.mapSize.x;
  const gx = Math.round(camLook.x / texel) * texel;
  const gz = Math.round(camLook.z / texel) * texel;
  sun.target.position.set(gx, 0, gz);
  sun.position.set(gx + SUN_OFFSET.x, SUN_OFFSET.y, gz + SUN_OFFSET.z);
  renderer.render(scene, camera);
}

// Dev server only: lets a recording script move things about and read the state.
if (import.meta.env.DEV) {
  Object.assign(window, {
    mail: {
      street: () => street,
      chase: () => chase,
      start(m: Mode, n = 0) {
        document.querySelectorAll(".ar-panel").forEach((x) => x.remove());
        start(m, n);
      },
      teleport(x: number, z: number, y = 0) {
        if (street) Object.assign(street, { x, z });
        if (chase) Object.assign(chase.dog, { x, z, y });
      },
      mailmanTo(x: number, z: number, y = 0) {
        if (chase) Object.assign(chase.mailman, { x, z, y });
      },
      look(yaw: number) {
        camYaw = yaw;
        lastDrag = clock;
      },
      post() {
        if (!street) return;
        stepStreet(street, 1 / 60, { move: { x: 0, z: 0 }, act: true, toss: false, aimYaw: camYaw });
        for (const ev of street.events) reactStreet(street, ev);
      },
    },
  });
}

showTitle();
let last = performance.now();
function frame(now: number): void {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  update(dt);
  draw(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
