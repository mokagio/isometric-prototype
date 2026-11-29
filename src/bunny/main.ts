import * as THREE from "three";
import { wrap, yawTo } from "../gods/bearing";
import { flash, poseFigure, type Figure } from "../gods/figure";
import { autoTurn, dragTurn, moveFromStick } from "../gods/follow";
import { createMusic, musicButton } from "../music";
import { createMenu } from "../ui";
import { createControls } from "../army/controls";
import { layoutFarm, type ThingId, type WeaponId } from "./farm";
import { LEVELS, MAX_POOP, newGame, offer, step, WALK, WEAPONS, type Game, type GameEvent, type Poop } from "./game";
import { createHud } from "./hud";
import { CARROT_CAPER, SNEAKY_CELLAR } from "./songs";
import { bunnyModel, carrotModel, farmerFigure, healthBar, poopModel, poseBunny, thingModel, weaponModel, type HealthBar } from "./models";
import { makeDungeon, roomHint } from "./dungeon";
import { buildDungeon, buildFarm, CELL, GRASS, SKY, type DungeonView, type FarmView } from "./scene";

/**
 * The screen and the speakers. Everything that happens on the farm happens in
 * `game.ts`; this file turns the controls into an `Input`, draws the farm, and
 * reacts to the events each tick leaves behind.
 */

const SAVE_KEY = "bunny:save";
interface Save {
  /** The level to play next, from 0. */
  level: number;
  arms: WeaponId[];
}
function loadSave(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Save>;
    const level = Math.min(LEVELS - 1, Math.max(0, Math.floor(Number(s.level) || 0)));
    const arms = Array.isArray(s.arms) ? s.arms.filter((a): a is WeaponId => a === "pistol" || a === "bazooka") : [];
    return { level, arms };
  } catch {
    return { level: 0, arms: [] };
  }
}
function storeSave(s: Save): void {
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
scene.fog = new THREE.Fog(SKY, 60, 190);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 700);
scene.add(new THREE.HemisphereLight(0xe8f4ff, GRASS, 1.6));
const sun = new THREE.DirectionalLight(0xfff4dc, 2.4);
const SUN_OFFSET = new THREE.Vector3(30, 60, 24);
const SHADOW_REACH = 30;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 5, far: 180 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
document.body.style.background = `#${SKY.toString(16).padStart(6, "0")}`;
// The torchlight in the dungeon, carried along with the bunny.
const torch = new THREE.PointLight(0xffa040, 40, 16);
scene.add(torch);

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
music.play(CARROT_CAPER);
const controls = createControls();
controls.orders(null);

createMenu("Carrot Thief", {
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
// Sound: a few quick tones, so nothing needs a file.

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

// ---------------------------------------------------------------------------
// The farm, and how it looks

type Phase = "title" | "play" | "over";
let phase: Phase = "title";
const save = loadSave();
const farm = layoutFarm();
let g: Game = newGame(save.level, farm, save.arms);
let view: FarmView = buildFarm(farm);
scene.add(view.root);
const bunny = bunnyModel();
scene.add(bunny.root);
/** Every thing to steal, standing in its place; the one this level wants glows and spins. */
const things = new Map<ThingId, THREE.Group>();
function thingHome(id: ThingId): THREE.Vector3 {
  const t = farm.things[id];
  return new THREE.Vector3(t.x, id === "pie" || id === "sandwich" || id === "keys" ? 0.9 : id === "hat" ? 2.25 : 0, t.z);
}
for (const t of Object.values(farm.things)) {
  const m = thingModel(t.id);
  m.position.copy(thingHome(t.id));
  scene.add(m);
  things.set(t.id, m);
}
/** The weapons lying on the farm, and the one in the bunny's paws. */
const lying = new Map<WeaponId, THREE.Group>();
for (const w of farm.weapons) {
  const m = weaponModel(w.id);
  m.scale.setScalar(2.2);
  scene.add(m);
  lying.set(w.id, m);
}
const inPaws = new Map<WeaponId, THREE.Group>();
for (const id of ["pistol", "bazooka"] as const) {
  const m = weaponModel(id);
  bunny.paws.add(m);
  inPaws.set(id, m);
}
const sparkle = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 6, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe060 }));
scene.add(sparkle);
/** The dungeon on screen, built each time the bunny is thrown into a new one. */
let jail: { view: DungeonView; of: NonNullable<Game["cell"]> } | null = null;
function fitDungeon(): void {
  if (jail && jail.of === g.cell) return;
  jail?.view.root.removeFromParent();
  jail = null;
  if (g.cell) {
    jail = { view: buildDungeon(g.cell), of: g.cell };
    scene.add(jail.view.root);
  }
}

/** One figure and health bar per farmer, rebuilt when a level brings a different number of them. */
let farmers: Array<{ fig: Figure; bar: HealthBar }> = [];
function fitFarmers(): void {
  while (farmers.length > g.farmers.length) {
    const f = farmers.pop()!;
    f.fig.root.removeFromParent();
    f.bar.root.removeFromParent();
  }
  while (farmers.length < g.farmers.length) {
    const f = { fig: farmerFigure(), bar: healthBar() };
    scene.add(f.fig.root, f.bar.root);
    farmers.push(f);
  }
}
fitFarmers();
const poops = new Map<Poop, THREE.Group>();
/** The thrown carrot: arcing through the air, then lying where it landed while the farmers stare at it. */
const lure = carrotModel();
lure.scale.setScalar(2.4);
scene.add(lure);
let flight: { fromX: number; fromZ: number; toX: number; toZ: number; t: number } | null = null;
const FLIGHT_TIME = 0.6;

let clock = 0;
let camYaw = Math.PI;
let lastDrag = -10;
let hop = 0;
let fireWas = false;
let alarm = false;
/** Seconds since a farmer caught you, while he shouts before the dungeon; and which farmer. */
let caughtAt = -1;
let catcher = 0;

function reset(n: number): void {
  g = newGame(n, farm, save.arms);
  scene.remove(view.root);
  view = buildFarm(farm);
  scene.add(view.root);
  fitFarmers();
  camYaw = Math.PI;
  alarm = false;
  caughtAt = -1;
  flight = null;
}

function play(): void {
  phase = "play";
  music.play(CARROT_CAPER);
  hud.playing(true);
  controls.show(true);
  hud.banner(`Level ${g.n + 1}`, `You want the ${g.thing.name} ${g.thing.icon}!`, 3);
}

function showTitle(): void {
  phase = "title";
  hud.playing(false);
  controls.show(false);
  hud.title(save.level, LEVELS, play);
}

function finish(): void {
  phase = "over";
  music.play(null);
  controls.show(false);
  tone([523, 659, 784, 1046], 0.14);
  const last = g.n >= LEVELS - 1;
  save.level = last ? 0 : g.n + 1;
  storeSave(save);
  if (last) {
    window.setTimeout(
      () =>
        hud.result("You beat all 50 levels!", [`You stole the ${g.thing.name} ${g.thing.icon} from four angry farmers.`, "You are the greatest carrot thief there ever was. 🐰👑"], "Play again from level 1", () => {
          reset(0);
          play();
        }),
      1200,
    );
    return;
  }
  const next = newGame(g.n + 1, farm).thing;
  const more = newGame(g.n + 1, farm).farmers.length > g.farmers.length;
  const lines = [`You stole the ${g.thing.name} ${g.thing.icon}!`, `Level ${g.n + 2}: you want the ${next.name} ${next.icon}. ${more ? "And another farmer has joined in!" : "The farmers are getting tougher…"}`];
  window.setTimeout(
    () =>
      hud.result(`Level ${g.n + 1} done!`, lines, `Level ${g.n + 2}`, () => {
        reset(g.n + 1);
        play();
      }),
    1200,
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
// Reacting to what happened

const DIRT = 0x7a5232;
const POOP = 0x6a3a1a;

function react(ev: GameEvent): void {
  const b = g.bunny;
  switch (ev.type) {
    case "eat": {
      const i = farm.carrots.findIndex((c) => c.x === ev.x && c.z === ev.z);
      if (i >= 0) view.pull(i);
      burst(ev.x, 0.3, ev.z, 0xf07a1a, 6, 2, 0.05);
      tone([660, 880], 0.06);
      break;
    }
    case "stuffed":
      hud.banner("Too full!", "Go and shoot some poop at the farmer 💩", 1.8);
      break;
    case "grab":
      hud.banner(`${ev.thing.icon} Got it!`, "Now bring it home to your burrow 🏠", 2.4);
      burst(b.x, 1, b.z, 0xffe060, 20, 3);
      tone([523, 784], 0.1);
      break;
    case "found": {
      const w = WEAPONS[ev.weapon];
      hud.banner(`${w.icon} ${w.name}!`, `Eat carrots for poop, then shoot it at the farmer. ${ev.weapon === "bazooka" ? `Each shot uses ${w.cost} poop.` : ""}`, 3);
      if (!save.arms.includes(ev.weapon)) {
        save.arms.push(ev.weapon);
        storeSave(save);
      }
      burst(b.x, 1, b.z, 0xffe060, 24, 3);
      tone([392, 523, 659, 784], 0.08);
      break;
    }
    case "dive":
      burst(b.x, 0.3, b.z, DIRT, 12, 2.5);
      tone([440, 330, 220], 0.07, "sine");
      break;
    case "popup":
      burst(b.x, 0.3, b.z, DIRT, 12, 2.5);
      tone([220, 330, 440], 0.07, "sine");
      break;
    case "spotted":
      tone([880, 880], 0.08, "square", 0.08);
      break;
    case "caught":
      caughtAt = 0;
      catcher = ev.farmer;
      hud.shout();
      tone([196, 147], 0.25, "sawtooth", 0.1);
      break;
    case "lever":
      tone([300, 450], 0.08, "square", 0.06);
      break;
    case "key":
      hud.banner("🔑 Got the key!", "Take it to the gate", 1.8);
      tone([660, 990], 0.08);
      break;
    case "gate":
      hud.banner("The gate is open!", "", 1.4);
      tone([200, 300, 400], 0.1, "square", 0.06);
      break;
    case "squeak":
      hud.banner("🐀 A rat got you!", "Back to the door — try again", 1.8);
      tone([1400, 1800, 1400], 0.05, "square", 0.06);
      break;
    case "escaped":
      hud.banner("You got out!", "Don't get caught again!", 2.2);
      burst(b.x, 0.3, b.z, DIRT, 16, 3);
      tone([330, 440, 660], 0.08);
      camYaw = yawTo(b.x, b.z, farm.home.x, farm.home.z);
      break;
    case "shoot":
      tone(ev.weapon === "bazooka" ? [110, 80] : [300, 180], ev.weapon === "bazooka" ? 0.12 : 0.05, "square", 0.07);
      break;
    case "empty":
      hud.banner("No poop!", "Eat carrots 🥕 to make more", 1.4);
      break;
    case "splash":
      burst(ev.x, 0.6, ev.z, POOP, ev.r > 0 ? 30 : 6, ev.r > 0 ? 5 : 2, ev.r > 0 ? 0.14 : 0.06);
      if (ev.r > 0) tone([90, 60], 0.15, "sawtooth", 0.1);
      break;
    case "hit": {
      const f = g.farmers[ev.farmer]!;
      flash(farmers[ev.farmer]!.fig, 0.7, POOP);
      burst(f.x, 1.9, f.z, POOP, 10, 2.5, 0.08);
      tone([240, 200], 0.06, "triangle", 0.1);
      break;
    }
    case "knockout":
      hud.banner("Farmer knocked out! 💫", "Quick — grab what you want while he's down!", 2.4);
      tone([400, 300, 200, 100], 0.1, "sawtooth", 0.08);
      break;
    case "wake":
      hud.banner("A farmer got back up!", "", 1.6);
      break;
    case "throw": {
      flight = { fromX: ev.x, fromZ: ev.z, toX: ev.toX, toZ: ev.toZ, t: 0 };
      tone([500, 700], 0.06);
      const n = g.farmers.filter((f) => f.mind === "distracted").length;
      if (n > 0) hud.banner(n > 1 ? "The farmers are distracted!" : "The farmer is distracted!", "Shoot him with poop now! 💩", 2.2);
      else hud.banner("🥕 Thrown", "Throw it closer to the farmer to distract him", 1.6);
      break;
    }
    case "noticed":
      hud.banner("He wasn't distracted!", "Throw a carrot 🥕 near him first — and run!", 2.2);
      break;
    case "level":
      burst(b.x, 1, b.z, 0xffe060, 40, 5);
      break;
    case "lost":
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
  // The pistol has the Fire button and the bazooka its own; the action button does the rest, and without the pistol Fire does it too.
  const pistol = g.bunny.arms.includes("pistol") && g.where === "farm";
  const fire = controls.firing();
  const pressed = controls.takeAct() || (!pistol && fire && !fireWas);
  fireWas = fire;
  controls.takeSwap();
  const bazooka = g.where === "farm" && hud.bazookaHeld();
  const use = bazooka ? "bazooka" : "pistol";
  controls.takeOrder();
  // The farmer shouts for a moment before you find yourself in the dungeon.
  if (caughtAt >= 0) {
    caughtAt += dt;
    if (caughtAt < 1.6) return;
    caughtAt = -1;
  }
  step(g, dt, { move: moveFromStick(stick.x, stick.y, camYaw), act: pressed, fire: bazooka || (pistol && fire), use, aimYaw: camYaw, swap: false });
  for (const ev of g.events) react(ev);
  if (g.events.some((e) => e.type === "spotted")) alarm = true;
  if (!g.farmers.some((f) => f.mind === "chase" && f.down < 0)) alarm = false;
  if (g.done) finish();
  music.play(g.where === "dungeon" ? SNEAKY_CELLAR : CARROT_CAPER);
  music.intensity(alarm ? 1 : 0);
}

// ---------------------------------------------------------------------------
// Drawing

const camLook = new THREE.Vector3();
const ACTION: Record<NonNullable<ReturnType<typeof offer>>, string> = { lever: "Pull", out: "🕳️ Out!", dive: "Dive", grab: "Grab", eat: "🥕 Eat", stuffed: "Full", throw: "🥕 Throw" };

function draw(dt: number): void {
  const b = g.bunny;
  const jailed = g.where === "dungeon" && caughtAt < 0;

  // The bunny.
  fitDungeon();
  const cell = jailed ? g.cell : null;
  if (b.moving || cell?.moving) hop += dt * 13;
  else hop += dt;
  bunny.root.visible = b.under <= 0;
  torch.visible = !!cell;
  if (cell && jail) {
    bunny.root.position.set(CELL.x + cell.x, 0, CELL.z + cell.z);
    bunny.root.rotation.y = cell.yaw;
    poseBunny(bunny, hop, cell.moving, true);
    torch.position.set(bunny.root.position.x, 2.6, bunny.root.position.z);
    drawDungeon(cell, jail.view, dt);
  } else {
    bunny.root.position.set(b.x, 0, b.z);
    bunny.root.rotation.y = b.yaw;
    poseBunny(bunny, hop, b.moving, alarm);
  }
  const heldWeapon = b.arms[b.held] ?? null;
  for (const [id, m] of inPaws) m.visible = id === heldWeapon && !jailed && !b.holding;
  for (const w of farm.weapons) {
    const m = lying.get(w.id)!;
    m.visible = !b.arms.includes(w.id);
    m.position.set(w.x, 0.5 + Math.sin(clock * 2) * 0.12, w.z);
    m.rotation.y = clock * 1.2;
  }

  // What is being stolen rides over the bunny's head; the rest stay where they are.
  for (const [id, m] of things) {
    const held = id === g.thing.id && b.holding;
    if (held && m.parent !== bunny.hands) bunny.hands.add(m);
    if (!held && m.parent === bunny.hands) {
      scene.add(m);
      m.position.copy(thingHome(id));
    }
    if (held) m.position.set(0, 0, 0);
    m.rotation.y = id === g.thing.id && !held ? clock * 1.5 : 0;
  }
  const goal = things.get(g.thing.id)!;
  sparkle.visible = !b.holding;
  sparkle.position.set(goal.position.x, goal.position.y + 0.15 + Math.sin(clock * 3) * 0.1, goal.position.z);

  // The farmers, each with his health over his head.
  g.farmers.forEach((f, i) => {
    const { fig, bar } = farmers[i]!;
    fig.root.position.set(f.x, 0, f.z);
    fig.root.rotation.y = f.yaw;
    poseFigure(fig, dt, { speed: f.moving ? (f.mind === "patrol" ? WALK : g.hard.speed) : 0, fallen: f.down });
    if (f.down < 0 && ((caughtAt >= 0 && i === catcher) || f.mind === "chase")) {
      // Shaking his fist.
      fig.armR.rotation.set(-2.6 + Math.sin(clock * 18) * 0.3, 0, 0.2);
      fig.elbowR.rotation.x = -0.8;
    }
    if (f.flinch > 0) {
      // Wiping poop off his face.
      fig.armL.rotation.set(-2.2 + Math.sin(clock * 30) * 0.3, 0, -0.3);
      fig.elbowL.rotation.x = -1.6;
    }
    const m = fig.mats[0];
    if (m && m.emissive.r > 0) flash(fig, Math.max(0, m.emissive.r - dt * 2), POOP);
    bar.root.visible = f.down < 0 && !jailed;
    bar.root.position.set(f.x, 3, f.z);
    bar.root.quaternion.copy(camera.quaternion);
    bar.fill.scale.x = Math.max(0.001, f.hp / f.max);
  });

  if (flight) {
    flight.t = Math.min(1, flight.t + dt / FLIGHT_TIME);
    const k = flight.t;
    lure.position.set(flight.fromX + (flight.toX - flight.fromX) * k, 0.5 + Math.sin(k * Math.PI) * 4, flight.fromZ + (flight.toZ - flight.fromZ) * k);
    lure.rotation.set(clock * 12, 0, 0);
    if (k >= 1) flight = null;
  } else if (g.lure) {
    lure.position.set(g.lure.x, 0.1, g.lure.z);
    lure.rotation.set(0, 0, Math.PI / 2);
  }
  lure.visible = !!flight || !!g.lure;

  // Poop in flight.
  for (const [p, m] of poops) {
    if (g.poops.includes(p)) continue;
    m.removeFromParent();
    poops.delete(p);
  }
  for (const p of g.poops) {
    let m = poops.get(p);
    if (!m) {
      m = poopModel(p.weapon === "bazooka");
      scene.add(m);
      poops.set(p, m);
    }
    m.position.set(p.x, 0.6, p.z);
    m.rotation.y += dt * 12;
  }

  // HUD.
  hud.setPoop(b.poop, MAX_POOP, heldWeapon ? `${WEAPONS[heldWeapon].icon} ${WEAPONS[heldWeapon].name}` : null);
  hud.setLevel(g.n, LEVELS, g.thing, b.holding);
  const to = b.holding ? farm.home : g.thing;
  hud.setPointer(-wrap(yawTo(b.x, b.z, to.x, to.z) - camYaw), Math.hypot(to.x - b.x, to.z - b.z), b.holding);
  hud.setAlarm(phase === "play" && alarm && !jailed);
  hud.setDungeon(phase === "play" && cell ? roomHint(cell) : null);
  const what = caughtAt >= 0 ? null : offer(g);
  const pistol = b.arms.includes("pistol") && !jailed;
  controls.fireLabel(pistol ? "🔫 Pistol" : what ? ACTION[what] : "—");
  controls.offer(phase === "play" && pistol && what ? ACTION[what] : null);
  controls.weapon(null);
  hud.showBazooka(phase === "play" && b.arms.includes("bazooka") && !jailed && caughtAt < 0);

  // The camera: low and close behind the bunny, since everything else on the farm is so much bigger.
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  const f = g.farmers[catcher] ?? g.farmers[0]!;
  if (phase === "title") {
    const a = clock * 0.08;
    camera.position.set(Math.sin(a) * 30, 14, farm.home.z - 4 + Math.cos(a) * 6);
    camLook.set(0, 1, 0);
  } else if (caughtAt >= 0) {
    camera.position.set(b.x + Math.sin(f.yaw) * 3.2 + 1, 1.2, b.z + Math.cos(f.yaw) * 3.2);
    camLook.set(f.x, 2.2, f.z);
  } else if (cell) {
    // Higher than on the farm, to see over the dungeon's walls into the next room.
    const at = bunny.root.position;
    camera.position.set(at.x - fx * 4.5, 4.2, at.z - fz * 4.5);
    camLook.set(at.x + fx * 3, 0.4, at.z + fz * 3);
  } else {
    camera.position.set(b.x - fx * 4.2, 1.9, b.z - fz * 4.2);
    camLook.set(b.x + fx * 3, 0.6, b.z + fz * 3);
  }
  camera.lookAt(camLook);

  const texel = (SHADOW_REACH * 2) / sun.shadow.mapSize.x;
  const gx = Math.round(camLook.x / texel) * texel;
  const gz = Math.round(camLook.z / texel) * texel;
  sun.target.position.set(gx, 0, gz);
  sun.position.set(gx + SUN_OFFSET.x, SUN_OFFSET.y, gz + SUN_OFFSET.z);
  renderer.render(scene, camera);
}

function drawDungeon(d: NonNullable<Game["cell"]>, v: DungeonView, dt: number): void {
  d.rooms.forEach((r, i) => {
    const gate = v.gates[i];
    if (gate && r.gate) gate.position.y += ((r.gate.h <= 0 ? 2.6 : 0) - gate.position.y) * Math.min(1, dt * 4);
    const item = v.items[i];
    if (item && r.opener === "lever") item.children[0]!.rotation.x += ((r.got ? -0.6 : 0.6) - item.children[0]!.rotation.x) * Math.min(1, dt * 8);
    if (item && r.opener === "key") {
      // Once picked up, the key bobs over the bunny's head until the gate opens.
      const carried = r.got && !!r.gate && r.gate.h > 0;
      item.visible = !r.got || carried;
      if (carried) item.position.set(d.x, 0.5, d.z);
      item.rotation.y = clock * 2;
    }
    r.rats.forEach((rat, k) => {
      const m = v.rats[i]![k]!;
      m.position.set(rat.x, 0, rat.z);
      m.rotation.y = rat.dir > 0 ? 0 : Math.PI;
      m.position.y = Math.abs(Math.sin(clock * 18 + k)) * 0.05;
    });
  });
}

// Dev server only: lets a recording script move things about and read the state.
if (import.meta.env.DEV) {
  Object.assign(window, {
    bunny: {
      game: () => g,
      state: () => ({ phase, save, where: g.where, bunny: g.bunny, farmers: g.farmers, thing: g.thing.id }),
      start(n = 0) {
        document.querySelectorAll(".ar-panel").forEach((x) => x.remove());
        reset(n);
        play();
      },
      teleport(x: number, z: number, yaw = g.bunny.yaw) {
        Object.assign(g.bunny, { x, z, yaw });
        camYaw = yaw;
      },
      farmerTo(x: number, z: number, i = 0) {
        Object.assign(g.farmers[i]!, { x, z });
      },
      look(yaw: number) {
        camYaw = yaw;
        lastDrag = clock;
      },
      arm(poop = MAX_POOP) {
        g.bunny.arms = ["pistol", "bazooka"];
        g.bunny.poop = poop;
      },
      jail() {
        g.where = "dungeon";
        g.cell = makeDungeon(g.n);
      },
      cellTo(x: number, z: number, yaw = Math.PI / 2) {
        Object.assign(g.cell!, { x, z, yaw });
        camYaw = yaw;
      },
      act() {
        step(g, 1 / 60, { move: { x: 0, z: 0 }, act: true, fire: false, aimYaw: camYaw, swap: false });
        for (const ev of g.events) react(ev);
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
