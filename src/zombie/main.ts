import * as THREE from "three";
import { wrap, yawTo } from "../gods/bearing";
import { flash, poseFigure } from "../gods/figure";
import { autoTurn, dragTurn, moveFromStick } from "../gods/follow";
import { createMenu } from "../ui";
import { createControls } from "../army/controls";
import { trooper, vehicleModel, type Trooper, type VehicleModel } from "../army/models";
import { stats } from "../army/vehicles";
import { levelAt } from "./city";
import { alive, type Entity, type GameEvent, type World } from "./ecs";
import { createHud } from "./hud";
import { burnCar, carModel, crateModel, reachOut, zombieFigure, type CarModel } from "./models";
import { buildCity, GROUND, insideShop, SKY, type ShopView } from "./scene";
import { getOut, HERO_HEARTS, HERO_SPEED, nearestCar, setupWorld, stepWorld, type PlayerInput } from "./systems";
import { WEAPONS } from "./weapons";
import { ZOMBIES } from "./zombies";

/**
 * The screen and the speakers. Everything that happens in the city happens in
 * `systems.ts`; this file turns the controls into a `PlayerInput`, draws the
 * world, and reacts to the events each tick leaves behind.
 */

const SAVE_KEY = "zombie:save";
function loadBest(): number {
  try {
    const n = Number(JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}").level);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}
function storeBest(level: number): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ level }));
  } catch {
    // private window: the run still plays, it just isn't remembered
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
scene.fog = new THREE.Fog(SKY, 40, 170);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 700);
scene.add(new THREE.HemisphereLight(0xc8cce0, GROUND, 1.3));
// A low orange sun: it is getting late, and nobody wants to be here after dark.
const sun = new THREE.DirectionalLight(0xffb070, 2.1);
const SUN_OFFSET = new THREE.Vector3(-50, 40, 30);
const SHADOW_REACH = 40;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 5, far: 180 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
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
const controls = createControls();
controls.orders(null);

createMenu("Zombie City", {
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
// Sound: bursts of filtered noise, and two notes for the horn, so nothing needs a file.

let audio: AudioContext | null = null;
let hiss: AudioBuffer | null = null;
function wakeAudio(): void {
  if (audio) return;
  try {
    audio = new AudioContext();
    hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch {
    audio = null;
  }
}
window.addEventListener("pointerdown", wakeAudio);
window.addEventListener("keydown", wakeAudio);

function loudness(x: number, z: number, k: number): number {
  return Math.min(1, 14 / (Math.hypot(x - camera.position.x, z - camera.position.z) + 6)) * k;
}

function bang(x: number, z: number, kind: "gun" | "shotgun" | "boom" | "throw" | "bite"): void {
  if (!audio || !hiss) return;
  const vol = loudness(x, z, { gun: 0.35, shotgun: 0.5, boom: 0.9, throw: 0.12, bite: 0.25 }[kind]);
  if (vol < 0.02) return;
  const t = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = hiss;
  const filter = audio.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = { gun: 1800, shotgun: 1100, boom: 380, throw: 900, bite: 300 }[kind];
  const gain = audio.createGain();
  const len = kind === "boom" ? 0.9 : kind === "shotgun" ? 0.25 : kind === "bite" ? 0.18 : 0.12;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(filter).connect(gain).connect(audio.destination);
  src.start(t, Math.random() * 0.5, len);
}

function honk(): void {
  if (!audio) return;
  const t = audio.currentTime;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.12, t);
  gain.gain.setValueAtTime(0.12, t + 0.4);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
  gain.connect(audio.destination);
  for (const f of [392, 494]) {
    const o = audio.createOscillator();
    o.type = "square";
    o.frequency.value = f;
    o.connect(gain);
    o.start(t);
    o.stop(t + 0.5);
  }
}

// ---------------------------------------------------------------------------
// The city, and how it looks

type Phase = "title" | "play" | "over";
let phase: Phase = "title";
let best = loadBest();
let w: World = setupWorld(levelAt(best));
let scenery = new THREE.Group();
let shops: ShopView[] = [];
scene.add(scenery);
const heli: VehicleModel = vehicleModel("heli", "blue", "modern");
/** Seconds since the helicopter took off with you in it. */
let liftOff = -1;

interface View {
  t?: Trooper;
  z?: ReturnType<typeof zombieFigure>;
  car?: CarModel;
  crate?: THREE.Group;
  burnt: boolean;
}
const views = new Map<number, View>();
let clock = 0;
let camYaw = Math.PI;
let lastDrag = -10;
const rnd = Math.random;

function load(n: number): void {
  w = setupWorld(levelAt(n));
  scene.remove(scenery);
  scenery.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
  scenery = new THREE.Group();
  scene.add(scenery);
  const city = buildCity(w.city);
  scenery.add(city.root, heli.root);
  shops = city.shops;
  heli.root.position.set(w.city.pad.x, 0.2, w.city.pad.z);
  heli.root.rotation.set(0, Math.PI, 0);
  liftOff = -1;
  views.clear();
  puffs = [];
  tracers.clear();
  camYaw = w.city.start.yaw;
}

function viewOf(e: Entity): View {
  let v = views.get(e.id);
  if (v) return v;
  if (e.kind === "crate") v = { crate: crateModel(), burnt: false };
  else if (e.car) v = { car: carModel(e.paint ?? 0xe8e4da), burnt: false };
  else if (e.zombie) v = { z: zombieFigure(e.zombie.kind, e.id), burnt: false };
  else v = { t: trooper("blue", "modern", 3, true), burnt: false };
  scenery.add(rootOf(v));
  views.set(e.id, v);
  return v;
}

function rootOf(v: View): THREE.Object3D {
  return v.t ? v.t.fig.root : v.z ? v.z.root : v.car ? v.car.root : v.crate!;
}

// ---------------------------------------------------------------------------
// Title and result

function showTitle(): void {
  phase = "title";
  hud.playing(false);
  controls.show(false);
  hud.title(best, () => play(best));
}

function play(n: number): void {
  if (n !== w.city.level.n || w.clock > 0) load(n);
  phase = "play";
  hud.playing(true);
  controls.show(true);
  hud.banner(`City ${n + 1}: ${w.city.level.name}`, "Get to the helicopter at the north end!", 3.2);
}

function finish(): void {
  const result = w.result!;
  phase = "over";
  controls.show(false);
  const n = w.city.level.n;
  const lines = [result.why];
  if (result.won) {
    if (n === best) {
      best = n + 1;
      storeBest(best);
    }
    liftOff = 0;
    hud.banner("Rescued!", "", 2.4);
    lines.push(`Next: ${levelAt(n + 1).name}. ${levelAt(n + 1).runners > 0 && levelAt(n).runners === 0 ? "Watch out — runners from here on." : levelAt(n + 1).brutes > levelAt(n).brutes ? "Something big is waiting there." : "More of them this time."}`);
  } else {
    hud.banner("Bitten!", result.why, 2.2);
    lines.push("Tip: shooting is loud. Sometimes sneaking, or a car, is the better way through.");
  }
  window.setTimeout(() => hud.result(result.won, lines, () => play(result.won ? n + 1 : n)), result.won ? 3200 : 1600);
}

// ---------------------------------------------------------------------------
// Particles

interface Puff {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
  grow: number;
}
const puffGeo = new THREE.IcosahedronGeometry(1, 0);
const puffMats = new Map<number, THREE.MeshBasicMaterial>();
let puffs: Puff[] = [];
function burst(x: number, y: number, z: number, color: number, n: number, speed = 4, size = 0.08, grow = 0): void {
  let mat = puffMats.get(color);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    puffMats.set(color, mat);
  }
  for (let i = 0; i < n; i++) {
    const mesh = new THREE.Mesh(puffGeo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size);
    const a = Math.random() * Math.PI * 2;
    scenery.add(mesh);
    puffs.push({ mesh, v: new THREE.Vector3(Math.sin(a) * speed * Math.random(), 1 + Math.random() * speed, Math.cos(a) * speed * Math.random()), life: 0.5 + Math.random() * 0.5, grow });
  }
}

function boom(x: number, y: number, z: number, r: number): void {
  burst(x, y + 0.5, z, 0xffb030, Math.round(10 + r * 3), r * 1.6, r * 0.2, r * 0.5);
  burst(x, y + 0.5, z, 0xff5a1a, Math.round(6 + r * 2), r * 1.2, r * 0.18, r * 0.4);
  burst(x, y + 0.5, z, 0x4a4a48, Math.round(6 + r * 2), r * 0.8, r * 0.25, r * 0.8);
  bang(x, z, "boom");
}

// ---------------------------------------------------------------------------
// Reacting to what happened

function react(ev: GameEvent): void {
  const hero = w.hero();
  switch (ev.type) {
    case "shot":
      bang(ev.x, ev.z, ev.lob ? "throw" : ev.loud ? "shotgun" : "gun");
      break;
    case "horn":
      honk();
      break;
    case "bite":
      bang(ev.x, ev.z, "bite");
      break;
    case "boom":
      boom(ev.x, ev.y, ev.z, ev.r);
      break;
    case "spark":
      burst(ev.x, ev.y, ev.z, ev.hit ? 0x8a2a1a : 0xc8b890, ev.hit ? 6 : 3, 2, 0.06);
      break;
    case "hurt": {
      if (ev.id === hero.id || ev.id === hero.riding?.id) hud.hit();
      const v = views.get(ev.id);
      if (v?.z) flash(v.z, 0.8);
      break;
    }
    case "down": {
      const e = w.get(ev.id);
      if (e) burst(e.place.x, 1, e.place.z, 0x6a2a1a, ev.by === "car" ? 14 : 8, ev.by === "car" ? 5 : 2.5, 0.08);
      break;
    }
    case "wreck": {
      const v = views.get(ev.id);
      if (v?.car && !v.burnt) {
        burnCar(v.car);
        v.burnt = true;
      }
      hud.banner("Your car is wrecked!", "Run!", 2);
      break;
    }
    case "supply": {
      const spec = WEAPONS[ev.what.weapon];
      hud.banner(`${spec.icon} ${spec.name} ×${ev.what.ammo}`, spec.heals ? "Use it when you're hurt" : "Tap the switch button to change weapon", 2.6);
      burst(ev.x, 1, ev.z, 0xf2c230, 24, 4);
      break;
    }
    case "heal":
      burst(ev.x, 2, ev.z, 0xff6a7a, 10, 1.5, 0.08);
      hud.banner("♥ Healed", "", 1.4);
      break;
    case "horde":
      hud.banner("A horde is coming!", `${ev.size} more zombies heard you`, 2.6);
      break;
  }
}

// ---------------------------------------------------------------------------
// The loop

function update(dt: number): void {
  clock += dt;
  hud.update(dt);
  if (liftOff >= 0) liftOff += dt;
  if (phase !== "play") return;

  const turned = controls.takeTurn();
  if (turned !== 0) {
    camYaw = dragTurn(camYaw, turned);
    lastDrag = clock;
  }
  const stick = controls.stick();
  if (clock - lastDrag > 0.1) camYaw = autoTurn(camYaw, stick.x, dt);
  controls.takeOrder();
  const input: PlayerInput = {
    move: moveFromStick(stick.x, stick.y, camYaw),
    aimYaw: camYaw,
    firing: controls.firing(),
    act: controls.takeAct(),
    swap: controls.takeSwap(),
  };
  const hero = w.hero();
  const wasRiding = hero.riding;
  stepWorld(w, dt, input, rnd);
  if (wasRiding !== hero.riding && hero.riding) {
    camYaw = hero.riding.place.yaw;
    hud.banner("🚗 Drive!", "Run them over. Fire honks the horn.", 1.8);
  }
  for (const ev of w.events) react(ev);
  if (w.result) finish();

  for (const [id, v] of views) {
    if (w.get(id)) continue;
    rootOf(v).removeFromParent();
    views.delete(id);
  }

  for (const e of w.with("car")) if (e.car.wreck >= 0 && Math.random() < dt * 6) burst(e.place.x, 1.5, e.place.z, 0x3a3a38, 1, 1, 0.5, 1.2);
}

function stepPuffs(dt: number): void {
  for (const p of puffs) {
    p.life -= dt;
    p.v.y -= (p.grow > 0 ? 2 : 12) * dt;
    p.mesh.position.addScaledVector(p.v, dt);
    const s = p.mesh.scale.x + p.grow * dt;
    p.mesh.scale.setScalar(p.grow > 0 ? s : Math.max(0.01, s * (1 - dt * 1.5)));
  }
  for (const p of puffs) if (p.life <= 0) p.mesh.removeFromParent();
  puffs = puffs.filter((p) => p.life > 0);
}

// ---------------------------------------------------------------------------
// Drawing

const camLook = new THREE.Vector3();
const tracers = new Map<object, THREE.Mesh>();
const tracerGeo = new THREE.BoxGeometry(0.06, 0.06, 1.4);
const tracerMat = new THREE.MeshBasicMaterial({ color: 0xfff0a0 });
const grenadeGeo = new THREE.SphereGeometry(0.14, 8, 6);
const grenadeMat = new THREE.MeshBasicMaterial({ color: 0x3a4a2a });

function aimArms(t: Trooper, shot: number, lob: boolean): void {
  const f = t.fig;
  if (lob && shot < 0.5) {
    const k = shot / 0.5;
    f.armR.rotation.set(-2.8 + k * 2.2, 0, 0.2);
    f.elbowR.rotation.x = -0.6 + k * 0.5;
    t.rifle.visible = false;
    t.flash.visible = false;
    return;
  }
  t.rifle.visible = true;
  f.armR.rotation.set(-1.45, 0, 0.25);
  f.elbowR.rotation.x = -0.2;
  f.armL.rotation.set(-1.25, 0, -0.65);
  f.elbowL.rotation.x = -0.55;
  t.rifle.position.z = 0.28 - (shot < 0.07 ? 0.06 : 0);
  t.flash.visible = shot < 0.05;
  t.flash.rotation.z = shot * 40;
}

function drawHero(e: Entity, dt: number): void {
  const t = viewOf(e).t!;
  const f = t.fig;
  t.chute.visible = false;
  // In a car you are behind the glass; flown away, you are in the helicopter.
  f.root.visible = !e.riding && liftOff < 0;
  if (!f.root.visible) return;
  const p = e.place;
  f.root.position.set(p.x, 0, p.z);
  f.root.rotation.y = p.yaw;
  const arms = e.arms!;
  poseFigure(f, dt, { speed: e.moving ? HERO_SPEED : 0, fallen: e.health!.down });
  if (alive(e)) aimArms(t, arms.shot, WEAPONS[arms.pack[arms.held]!.weapon].lob);
  else t.flash.visible = false;
  flash(f, e.health!.shield > 0 && Math.sin(clock * 40) > 0 ? 0.3 : 0, 0xff3a2a);
}

function drawZombie(e: Entity, dt: number): void {
  const f = viewOf(e).z!;
  const p = e.place;
  const b = e.zombie!;
  const down = e.health!.down;
  f.root.position.set(p.x, 0, p.z);
  f.root.rotation.y = p.yaw;
  const s = ZOMBIES[b.kind];
  poseFigure(f, dt, { speed: e.moving ? (b.mind === "wander" ? s.wander : s.speed) : 0, fallen: down });
  if (down < 0) reachOut(f, clock + e.id, b.mind === "hunt" ? Math.max(0, b.cool) / s.rate : 0);
  const m = f.mats[0];
  if (m && m.emissive.r > 0) flash(f, Math.max(0, m.emissive.r - dt * 4));
}

function drawCar(e: Entity, dt: number): void {
  const v = e.car!;
  const m = viewOf(e).car!;
  m.root.position.set(v.x, 0, v.z);
  m.root.rotation.set(0, v.yaw, 0);
  for (const wh of m.wheels) wh.rotation.x += (v.speed * dt) / 0.38;
}

function draw(dt: number): void {
  stepPuffs(dt);
  for (const e of w.entities) {
    if (e.kind === "crate") {
      const c = viewOf(e).crate!;
      c.position.set(e.place.x, 0.1 + Math.sin(clock * 2 + e.id) * 0.05, e.place.z);
      c.rotation.y = clock * 0.5;
    } else if (e.car) drawCar(e, dt);
    else if (e.zombie) drawZombie(e, dt);
    else drawHero(e, dt);
  }

  // The helicopter idles on the pad, and lifts off once you are aboard.
  for (const sp of heli.spinners) sp.obj.rotation[sp.axis] += dt * (liftOff >= 0 ? 34 : 14);
  if (liftOff >= 0) {
    heli.root.position.y = 0.2 + liftOff * liftOff * 0.9;
    heli.root.rotation.x = Math.min(0.2, liftOff * 0.05);
    heli.root.position.z = w.city.pad.z - liftOff * liftOff * 0.6;
  }

  // Inside a shop the roof lifts off and the walls fade, so the camera can still see you.
  const hero = w.hero();
  const me = hero.place;
  for (const s of shops) {
    const inside = !hero.riding && insideShop(s.shop, me.x, me.z);
    s.roof.visible = !inside;
    for (const c of s.walls.children) {
      const m = (c as THREE.Mesh).material as THREE.Material;
      m.transparent = inside;
      m.opacity = inside ? 0.28 : 1;
      m.depthWrite = !inside;
    }
  }

  const flying = new Set<object>(w.bullets);
  for (const [b, mesh] of tracers) {
    if (flying.has(b)) continue;
    mesh.removeFromParent();
    tracers.delete(b);
  }
  for (const b of w.bullets) {
    let mesh = tracers.get(b);
    if (!mesh) {
      mesh = b.falls ? new THREE.Mesh(grenadeGeo, grenadeMat) : new THREE.Mesh(tracerGeo, tracerMat);
      scenery.add(mesh);
      tracers.set(b, mesh);
    }
    mesh.position.set(b.x, b.y, b.z);
    mesh.lookAt(b.x + b.vx, b.y + b.vy, b.z + b.vz);
  }

  // HUD.
  const ride = hero.riding?.car ?? null;
  const arms = hero.arms!;
  const slot = arms.pack[arms.held]!;
  const spec = WEAPONS[slot.weapon];
  hud.setHearts(hero.health!.hp, HERO_HEARTS);
  hud.setMetal(ride ? ride.hp : 0, ride ? stats(ride).hp : 0, !!ride);
  hud.setLevel(w.city.level);
  hud.setCount(w.entities.filter((e) => e.zombie && alive(e) && Math.hypot(e.place.x - me.x, e.place.z - me.z) < 40).length);
  const pad = w.city.pad;
  hud.setPointer(-wrap(yawTo(me.x, me.z, pad.x, pad.z) - camYaw), Math.hypot(pad.x - me.x, pad.z - me.z));
  const medkit = arms.pack.find((k) => k.weapon === "medkit" && (k.ammo ?? 0) > 0);
  hud.setGoal(
    hero.health!.hp <= 2 && !ride
      ? medkit
        ? "Hurt! Switch to the ✚ medkit and use it"
        : "Hurt! Look for 📦 crates — some have medkits"
      : ride
        ? "Drive north to the helicopter 🚁"
        : "Get to the helicopter 🚁 at the north end of the city",
  );
  controls.fireLabel(ride ? "Horn" : spec.heals ? "Heal" : spec.lob ? "Throw" : "Fire");
  const ammo = slot.ammo === null ? "" : ` ×${slot.ammo}`;
  controls.weapon(ride || arms.pack.length < 2 ? null : `${spec.icon} ${spec.name}${ammo}`);
  const offer = ride ? "Get out of the car" : nearestCar(w) ? "🚗 Get in the car" : null;
  controls.offer(phase === "play" ? offer : null);

  // The camera.
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  if (phase === "title") {
    // A slow look up the street toward the helicopter.
    const a = clock * 0.1;
    camera.position.set(w.city.start.x + Math.sin(a) * 14, 16, w.city.start.z + 10);
    camLook.set(0, 2, w.city.start.z - 50);
  } else if (liftOff >= 0) {
    camera.position.set(pad.x + 14, 6, pad.z + 22);
    camLook.copy(heli.root.position);
  } else if (ride) {
    camera.position.set(ride.x - fx * 8.5, 3.6, ride.z - fz * 8.5);
    camLook.set(ride.x + fx * 6, 1.5, ride.z + fz * 6);
  } else {
    const side = 0.8;
    camera.position.set(me.x - fx * 5.6 - fz * side, 2.9, me.z - fz * 5.6 + fx * side);
    camLook.set(me.x + fx * 3 - fz * side, 1.3, me.z + fz * 3 + fx * side);
  }
  camera.lookAt(camLook);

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
    zombie: {
      world: () => w,
      state: () => ({ phase, best, level: w.city.level, hero: w.hero(), result: w.result }),
      start(n = 0) {
        document.querySelectorAll(".ar-panel").forEach((x) => x.remove());
        load(n);
        play(n);
      },
      teleport(x: number, z: number, yaw = w.hero().place.yaw) {
        Object.assign(w.hero().place, { x, z, yaw });
        camYaw = yaw;
      },
      look(yaw: number) {
        camYaw = yaw;
        lastDrag = clock;
      },
      drive() {
        const car = w.entities.find((e) => e.car && e.car.wreck < 0);
        if (!car) return;
        w.hero().riding = car;
        car.car!.manned = true;
        camYaw = car.place.yaw;
      },
      out: () => getOut(w, w.hero()),
      heal() {
        w.hero().health!.hp = HERO_HEARTS;
      },
      hordeNow() {
        w.nextHorde = 0;
      },
      toPad() {
        Object.assign(w.hero().place, { x: w.city.pad.x, z: w.city.pad.z + 10 });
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
