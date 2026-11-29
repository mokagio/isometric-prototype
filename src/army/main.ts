import * as THREE from "three";
import { wrap } from "../gods/bearing";
import { flash, poseFigure } from "../gods/figure";
import { autoTurn, dragTurn, moveFromStick } from "../gods/follow";
import { createMenu } from "../ui";
import { orderLabel } from "./brain";
import { createControls } from "./controls";
import { alive, type Entity, type GameEvent, type World } from "./ecs";
import { createHud } from "./hud";
import { missionAt, TOWER, type Era, type VehicleKind } from "./missions";
import type { Fire } from "./fire";
import { barrelModel, flagModel, scorch, trooper, vehicleModel, wave, type FlagModel, type Trooper, type VehicleModel } from "./models";
import { promotion } from "./ranks";
import { loadSave, SAVE_KEY, storeSave } from "./save";
import { buildMap, charred, insideRoom, type HangarView, type Look, type RoomView, type TowerView } from "./scene";
import { canLeave, getOut, hangarStatus, harm, HERO_HEARTS, HERO_SPEED, inHangar, launchFromHangar, nearestRide, setupWorld, shedAt, stepWorld, unlocked, upgradeVehicles, type PlayerInput } from "./systems";
import { SPECS, stats, vehicleName } from "./vehicles";
import { ROLES, WEAPONS } from "./weapons";

/**
 * The screen and the speakers. Everything that happens in a battle happens in
 * `systems.ts`; this file only reads the world to draw it, turns the controls
 * into a `PlayerInput`, and reacts to the events each tick leaves behind.
 */

// ---------------------------------------------------------------------------
// Stage

const canvas = document.getElementById("stage") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa8d4f0, 80, 260);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
const hemi = new THREE.HemisphereLight(0xe0f0ff, 0x6a8a3a, 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 2.3);
const SUN_OFFSET = new THREE.Vector3(30, 60, 24);
const SHADOW_REACH = 40;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -SHADOW_REACH, right: SHADOW_REACH, top: SHADOW_REACH, bottom: -SHADOW_REACH, near: 5, far: 180 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 72 : 58;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const save = loadSave();
const hud = createHud();
const controls = createControls();

createMenu("Red vs Blue", {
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
// Sound: everything is a burst of filtered noise, so nothing needs a file.

let audio: AudioContext | null = null;
let noise: AudioBuffer | null = null;
function wakeAudio(): void {
  if (audio) return;
  try {
    audio = new AudioContext();
    noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch {
    audio = null;
  }
}
window.addEventListener("pointerdown", wakeAudio);
window.addEventListener("keydown", wakeAudio);

function bang(x: number, z: number, kind: "rifle" | "gun" | "boom" | "throw"): void {
  if (!audio || !noise) return;
  const d = Math.hypot(x - camera.position.x, z - camera.position.z);
  const vol = Math.min(1, 14 / (d + 6)) * (kind === "boom" ? 0.9 : kind === "throw" ? 0.12 : 0.35);
  if (vol < 0.02) return;
  const t = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noise;
  const filter = audio.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = kind === "boom" ? 380 : kind === "gun" ? 2400 : kind === "throw" ? 900 : 1600;
  const gain = audio.createGain();
  const len = kind === "boom" ? 0.9 : 0.12;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(filter).connect(gain).connect(audio.destination);
  src.start(t, Math.random() * 0.5, len);
}

// ---------------------------------------------------------------------------
// The battle, and how it looks

type Phase = "menu" | "brief" | "play" | "over";
let phase: Phase = "menu";
let era: Era = "ww2";
let w: World = setupWorld(missionAt("ww2", 0), 0);
let scenery = new THREE.Group();
let water: THREE.Mesh | null = null;
let look: Look | null = null;
let rooms: RoomView[] = [];
let towers: TowerView[] = [];
let sheds: HangarView[] = [];
/** How far open the hangar roof is drawn, 0 shut to 1 wide open. */
let roofOpen = 0;
let chosen: VehicleKind | null = null;
scene.add(scenery);
/** The supply panel is open, and the battle waits for it. */
let paused = false;
let picked: number | null = null;

/** What each entity looks like on screen, made the first time it is drawn. */
interface View {
  t?: Trooper;
  m?: VehicleModel;
  /** The mark it was built at, so an upgrade rebuilds it. */
  mark?: string;
  barrel?: THREE.Group;
  burnt: boolean;
}
const views = new Map<number, View>();
let flags: { blue: FlagModel; red: FlagModel } = { blue: flagModel("blue"), red: flagModel("red") };
let clock = 0;
let camYaw = Math.PI;
let lastDrag = -10;
const rnd = Math.random;

function load(e: Era, n: number): void {
  era = e;
  w = setupWorld(missionAt(e, n), save[e], save.found, save.upgrades);
  scene.remove(scenery);
  scenery.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
  scenery = new THREE.Group();
  scene.add(scenery);
  flames.clear();
  const map = buildMap(w.layout);
  scenery.add(map.root);
  water = map.water;
  look = map.look;
  rooms = map.rooms;
  towers = map.towers;
  sheds = map.sheds;
  roofOpen = 0;
  scene.background = new THREE.Color(map.look.sky);
  (scene.fog as THREE.Fog).color.setHex(map.look.sky);
  hemi.groundColor.setHex(map.look.ground);
  document.body.style.background = `#${map.look.sky.toString(16).padStart(6, "0")}`;
  flags = { blue: flagModel("blue"), red: flagModel("red") };
  scenery.add(flags.blue.root, flags.red.root);
  views.clear();
  puffs = [];
  tracers.clear();
  camYaw = w.layout.start.yaw;
}

function viewOf(e: Entity): View {
  let v = views.get(e.id);
  if (v) return v;
  if (e.kind === "barrel") v = { barrel: barrelModel(), burnt: false };
  else if (e.car) v = { m: vehicleModel(e.car.kind, e.team, era, e.car.mark, e.car.fire), burnt: false, mark: `${e.car.mark}${e.car.fire}` };
  else v = { t: trooper(e.team, era, e.id, e.kind === "hero", e.role), burnt: false };
  scenery.add(rootOf(v));
  views.set(e.id, v);
  return v;
}

function rootOf(v: View): THREE.Object3D {
  return v.t ? v.t.fig.root : v.m ? v.m.root : v.barrel!;
}

// ---------------------------------------------------------------------------
// Menus

function play(): void {
  phase = "play";
  hud.playing(true);
  controls.show(true);
  hud.banner(w.layout.mission.name, "Capture the red flag — and guard your own!", 3);
}

function showMenu(): void {
  if (phase !== "menu") load(era, save[era]);
  phase = "menu";
  hud.playing(false);
  controls.show(false);
  hud.pickEra(save, (e) => brief(e, save[e]));
}

function brief(e: Era, n: number): void {
  // The map shows behind the briefing, so you see where you are going.
  load(e, n);
  phase = "brief";
  hud.playing(false);
  controls.show(false);
  hud.brief(w.layout.mission, save[e], play, showMenu);
}

function finish(): void {
  const result = w.result!;
  phase = "over";
  controls.show(false);
  const mission = w.layout.mission;
  const lines = [result.why];
  if (result.won) {
    const before = save[era];
    if (mission.n === before) {
      const up = promotion(before);
      save[era] = before + 1;
      storeSave(save);
      if (up) lines.push(`Promoted to ${up.rank}! ${up.squad} soldier${up.squad === 1 ? "" : "s"} now follow${up.squad === 1 ? "s" : ""} your orders.`);
    }
    const hero = w.hero().place;
    burst(hero.x, 2, hero.z, 0xf2c230, 40, 7);
    hud.banner("Victory!", "", 2.2);
  } else {
    hud.banner("Mission failed", result.why, 2.2);
    lines.push("Keep some soldiers back to guard your flag, or bring a tank.");
  }
  window.setTimeout(() => hud.result(result.won, lines, () => brief(era, mission.n + (result.won ? 1 : 0)), showMenu), 1600);
}

hud.onMissions(() => {
  if (phase === "play") showMenu();
});

function openHangar(): void {
  const shed = shedAt(w, w.hero().place);
  if (!shed) return;
  paused = true;
  controls.show(false);
  const kinds = shed.kinds.map((kind) => {
    const s = hangarStatus(w, kind);
    const up = w.upgrades[kind] ?? { mark: 1, fire: false };
    return { kind, name: vehicleName({ kind, ...up }), wait: s.ready ? 0 : s.wait, locked: !unlocked(w, kind) };
  });
  hud.hangar(shed.name, kinds, (kind) => {
    paused = false;
    chosen = kind;
    controls.show(true);
  });
}

hud.onSupply(() => {
  if (phase !== "play" || paused) return;
  paused = true;
  controls.show(false);
  const arms = w.hero().arms!;
  hud.supply(arms.pack, arms.held, (i) => {
    paused = false;
    picked = i;
    controls.show(true);
  });
});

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
    const v = new THREE.Vector3(Math.sin(a) * speed * Math.random(), 1 + Math.random() * speed, Math.cos(a) * speed * Math.random());
    scenery.add(mesh);
    puffs.push({ mesh, v, life: 0.5 + Math.random() * 0.5, grow });
  }
}
/** Each fire's tongues of flame: a ring of cones, taller in the middle, in three colours. */
const flames = new Map<Fire, THREE.Group>();
const tongueGeo = new THREE.ConeGeometry(1, 1, 6);
const flameMats = [0xff5a14, 0xff9a24, 0xffd248].map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
function flameView(f: Fire): THREE.Group {
  let g = flames.get(f);
  if (g) return g;
  g = new THREE.Group();
  const n = Math.max(7, Math.round(f.r * 5));
  for (let i = 0; i < n; i++) {
    const inner = i < n / 3;
    const a = (i / n) * Math.PI * 2 * 3.1;
    const k = (i * 0.618) % 1;
    // Round the outside of whatever is burning, so a tree's crown does not hide them; some start partway up.
    const d = inner ? f.r * 0.2 : f.r * (0.7 + 0.25 * k);
    const c = new THREE.Mesh(tongueGeo, flameMats[inner ? 2 : i % 2]!);
    const w = inner ? f.r * 0.4 : f.r * 0.32;
    c.position.set(Math.sin(a) * d, 0, Math.cos(a) * d);
    c.scale.set(w, 1, w);
    c.userData.h = f.h * (inner ? 0.9 : 0.55 + 0.3 * ((i * 0.37) % 1));
    c.userData.base = inner ? 0 : f.h * 0.3 * ((i * 0.41) % 1);
    g.add(c);
  }
  scenery.add(g);
  flames.set(f, g);
  return g;
}

function boom(x: number, y: number, z: number, r: number): void {
  burst(x, y + 0.5, z, 0xffb030, Math.round(10 + r * 3), r * 1.6, r * 0.2, r * 0.5);
  burst(x, y + 0.5, z, 0xff5a1a, Math.round(6 + r * 2), r * 1.2, r * 0.18, r * 0.4);
  burst(x, y + 0.5, z, 0x4a4a48, Math.round(6 + r * 2), r * 0.8, r * 0.25, r * 0.8);
  bang(x, z, "boom");
}

// ---------------------------------------------------------------------------
// Reacting to what happened

const FLAG_NEWS: Record<"blue" | "red", Record<"taken" | "dropped" | "returned" | "captured", [string, string]>> = {
  blue: {
    taken: ["Red has your flag!", "Stop them before they get it home"],
    dropped: ["Your flag is down!", "Touch it to send it home"],
    returned: ["Your flag is safe", ""],
    captured: ["", ""],
  },
  red: {
    taken: ["You've got the flag!", "Bring it home to your blue flag"],
    dropped: ["You dropped the flag!", "Go back and pick it up"],
    returned: ["The red flag went home", ""],
    captured: ["", ""],
  },
};

function react(ev: GameEvent): void {
  const hero = w.hero();
  switch (ev.type) {
    case "shot":
      // A flamethrower roars rather than bangs: one hiss every few flames.
      if (ev.flame) {
        if (Math.random() < 0.3) bang(ev.x, ev.z, "throw");
      } else bang(ev.x, ev.z, ev.lob ? "throw" : ev.loud ? "boom" : "rifle");
      break;
    case "loot": {
      const spec = WEAPONS[ev.weapon];
      const more = ev.ammo === null ? "" : ` ×${ev.ammo}`;
      hud.banner(`${spec.icon} ${spec.name}${more}`, ev.isNew ? "New! Tap 🎒 Supplies to use it" : "More for your supplies", 2.6);
      burst(ev.x, 1.2, ev.z, 0xf2c230, 24, 4);
      if (!save.found.includes(ev.weapon)) {
        save.found.push(ev.weapon);
        storeSave(save);
      }
      break;
    }
    case "upgrade": {
      const label = SPECS[ev.kind].label;
      if (ev.up) {
        hud.banner(`🔧 ${vehicleName({ kind: ev.kind, ...ev.up })}!`, ev.up.fire && !(save.upgrades[ev.kind]?.fire ?? false) ? `Your ${label.toLowerCase()} shoots fire now` : `Your ${label.toLowerCase()} got an upgrade`, 2.8);
        save.upgrades[ev.kind] = ev.up;
        storeSave(save);
      } else hud.banner(`🔧 ${label} upgrade`, `Your ${label.toLowerCase()} is already the best it can be`, 2.4);
      burst(ev.x, 1.2, ev.z, 0x9ad0ff, 24, 4);
      break;
    }
    case "ignite": {
      const e = w.get(ev.id);
      if (e) burst(e.place.x, 1.2, e.place.z, 0xff8a1a, 10, 2.5, 0.12);
      break;
    }
    case "boom":
      boom(ev.x, ev.y, ev.z, ev.r);
      break;
    case "scorched":
      if (look) scenery.add(charred(look, ev.thing));
      break;
    case "spark":
      burst(ev.x, ev.y, ev.z, ev.hit ? 0xfff0a0 : 0xc8b890, 4, 2, 0.05);
      break;
    case "hurt": {
      if (ev.id === hero.id || ev.id === hero.riding?.id) hud.hit();
      const v = views.get(ev.id);
      if (v?.t && ev.id !== hero.id) flash(v.t.fig, 0.8);
      break;
    }
    case "down": {
      const e = w.get(ev.id);
      if (e) burst(e.place.x, 1.2, e.place.z, 0xf4f1e8, 8, 2.5, 0.07);
      break;
    }
    case "wreck": {
      const v = views.get(ev.id);
      if (v?.m && !v.burnt) {
        scorch(v.m);
        v.burnt = true;
      }
      break;
    }
    case "heal":
      burst(ev.x, 2, ev.z, 0xff6a7a, 6, 1.5, 0.08);
      break;
    case "raid":
      hud.banner("Red is attacking!", `${ev.size} red soldiers are going for your flag`, 3);
      break;
    case "flag": {
      const [title, sub] = FLAG_NEWS[ev.team][ev.what];
      if (title) hud.banner(title, sub, 2.6);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// The loop

function update(dt: number): void {
  clock += dt;
  hud.update(dt);
  if (phase !== "play" || paused) return;

  const turned = controls.takeTurn();
  if (turned !== 0) {
    camYaw = dragTurn(camYaw, turned);
    lastDrag = clock;
  }
  const stick = controls.stick();
  if (clock - lastDrag > 0.1) camYaw = autoTurn(camYaw, stick.x, dt);
  // Inside the hangar, the action button opens its choice rather than anything else.
  let act = controls.takeAct();
  const hero0 = w.hero();
  if (act && !hero0.riding && inHangar(w, hero0.place)) {
    act = false;
    openHangar();
    return;
  }
  const input: PlayerInput = {
    move: moveFromStick(stick.x, stick.y, camYaw),
    aimYaw: camYaw,
    firing: controls.firing(),
    act,
    hangar: chosen,
    swap: controls.takeSwap(),
    pick: picked,
    order: controls.takeOrder(),
  };
  picked = null;
  chosen = null;
  const hero = w.hero();
  const wasRiding = hero.riding;
  stepWorld(w, dt, input, rnd);
  if (input.order) hud.banner(orderLabel(input.order), "", 1.2);
  if (wasRiding !== hero.riding) {
    if (hero.riding) {
      const k = hero.riding.car!.kind;
      camYaw = hero.riding.place.yaw;
      hud.banner(vehicleName(hero.riding.car!), k === "plane" || k === "heli" ? "The roof is opening — up you go!" : k === "boat" ? "Sneak up on the red base from the sea" : k === "ship" ? "Shell the red base from the sea" : k === "sub" ? "Keep moving to stay under — firing brings you up" : "Drive out of the garage doors", 1.8);
    } else if (hero.chute) hud.banner("Parachute!", "Steer down to the ground", 1.6);
  }
  for (const ev of w.events) react(ev);
  if (w.result) finish();

  // Remove the look of anything no longer in the world.
  for (const [id, v] of views) {
    if (w.get(id)) continue;
    rootOf(v).removeFromParent();
    views.delete(id);
  }

  // Whoever is on fire burns.
  for (const e of w.entities) {
    if (e.burning && Math.random() < dt * 22) {
      burst(e.place.x + (Math.random() - 0.5) * 0.5, e.place.y + 0.6 + Math.random() * 1.2, e.place.z + (Math.random() - 0.5) * 0.5, Math.random() < 0.5 ? 0xff8a1a : 0xffd040, 1, 1.2, 0.16);
    }
  }

  // Fires: tongues of flame that flicker, sparks, and smoke above them.
  for (const f of w.fires) {
    const view = flameView(f);
    const fierce = Math.min(1, f.left / 3);
    view.position.set(f.x, f.y, f.z);
    view.children.forEach((c, i) => {
      const flick = 0.75 + 0.25 * Math.sin(clock * (9 + i * 2.3) + i * 1.7) + 0.1 * Math.sin(clock * 23 + i);
      c.scale.y = (c.userData.h as number) * flick * fierce;
      c.position.y = (c.userData.base as number) + c.scale.y / 2;
    });
    if (Math.random() < dt * 8 * fierce) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * f.r * 0.7;
      burst(f.x + Math.sin(a) * d, f.y + f.h * (0.3 + Math.random() * 0.5), f.z + Math.cos(a) * d, 0xffd040, 1, 1.4, 0.1, 0.01);
    }
    if (Math.random() < dt * 2.5 * fierce) burst(f.x, f.y + f.h * 0.9, f.z, 0x3a3a38, 1, 0.8, 0.45, 0.55);
  }
  for (const [f, view] of flames) {
    if (w.fires.includes(f)) continue;
    view.removeFromParent();
    flames.delete(f);
  }

  // Wrecks smoke.
  for (const e of w.with("car")) if (e.car.wreck >= 0 && Math.random() < dt * 6) burst(e.place.x, e.place.y + 1.5, e.place.z, 0x3a3a38, 1, 1, 0.5, 1.2);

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
const tracerMat = { blue: new THREE.MeshBasicMaterial({ color: 0xfff0a0 }), red: new THREE.MeshBasicMaterial({ color: 0xffa070 }) };
const bombGeo = new THREE.CapsuleGeometry(0.25, 0.8, 4, 8).rotateX(Math.PI / 2);
const grenadeGeo = new THREE.SphereGeometry(0.14, 8, 6);
const darkMat = new THREE.MeshBasicMaterial({ color: 0x2a2c30 });
const grenadeMat = new THREE.MeshBasicMaterial({ color: 0x3a4a2a });
const shellGeo = new THREE.SphereGeometry(0.22, 8, 6);
const flameGeo = new THREE.IcosahedronGeometry(1, 0);
const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.85 });
const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xffd040, transparent: true, opacity: 0.8 });

function aimArms(t: Trooper, shot: number, lob: boolean): void {
  const f = t.fig;
  if (lob && shot < 0.5) {
    // Overarm, the rifle slung for the throw.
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

function drawPerson(e: Entity, dt: number): void {
  const t = viewOf(e).t!;
  const f = t.fig;
  const p = e.place;
  const arms = e.arms!;
  const held = WEAPONS[arms.pack[arms.held]!.weapon];
  const ride = e.riding;
  t.chute.visible = false;
  if (ride) {
    f.root.visible = ride.car!.kind === "jeep";
    if (!f.root.visible) return;
    // At the wheel: sitting, both hands forward.
    const v = viewOf(ride).m!;
    v.root.updateMatrixWorld();
    f.root.position.set(-0.45, 0.55, 0.2).applyMatrix4(v.root.matrixWorld);
    f.root.rotation.y = ride.place.yaw;
    poseFigure(f, dt, {});
    f.hipL.rotation.x = f.hipR.rotation.x = -1.5;
    f.kneeL.rotation.x = f.kneeR.rotation.x = 1.5;
    f.armL.rotation.set(-1.1, 0, 0);
    f.armR.rotation.set(-1.1, 0, 0);
    t.rifle.visible = false;
    return;
  }
  f.root.visible = true;
  f.root.position.set(p.x, p.y, p.z);
  f.root.rotation.y = p.yaw;
  t.chute.visible = !!e.chute;
  const down = e.health!.down;
  poseFigure(f, dt, { speed: e.moving ? (e.kind === "hero" ? HERO_SPEED : ROLES[e.role ?? "rifleman"].speed) : 0, fallen: down });
  if (down < 0) aimArms(t, arms.shot, held.lob);
  else t.flash.visible = false;
  if (e.kind === "hero") flash(f, e.health!.shield > 0 && Math.sin(clock * 40) > 0 ? 0.3 : 0, 0xff3a2a);
  else if (down < 0) {
    const m = f.mats[0];
    if (m && m.emissive.r > 0) flash(f, Math.max(0, m.emissive.r - dt * 4));
  }
}

function drawVehicle(e: Entity, dt: number): void {
  const v = e.car!;
  // An upgrade shows: the old model goes and the new mark is built in its place.
  const old = views.get(e.id);
  if (old && old.mark !== `${v.mark}${v.fire}`) {
    rootOf(old).removeFromParent();
    views.delete(e.id);
  }
  const m = viewOf(e).m!;
  m.root.position.set(v.x, v.y, v.z);
  m.root.rotation.set(0, v.yaw, 0, "YXZ");
  if (v.kind === "plane") m.root.rotation.z = -v.bank;
  if (v.kind === "heli") {
    m.root.rotation.x = (v.speed / SPECS.heli.speed) * 0.18;
    m.root.rotation.z = -v.bank;
  }
  if (m.turret) m.turret.rotation.y = wrap(v.turret - v.yaw);
  const running = v.wreck < 0 && (v.manned || v.y > 0.2);
  for (const sp of m.spinners) sp.obj.rotation[sp.axis] += dt * (running ? 30 : 0);
  for (const wh of m.wheels) wh.rotation.x += (v.speed * dt) / 0.45;
}

/** A flag on its pole, lying on the ground, or a small one on the back of whoever has it. */
function drawFlag(model: FlagModel, team: "red" | "blue"): void {
  const f = w.flags[team];
  const carrier = f.carrier === null ? null : w.get(f.carrier);
  if (carrier) {
    const p = carrier.riding ? carrier.riding.place : carrier.place;
    const lift = carrier.riding ? SPECS[carrier.riding.car!.kind].height - 0.6 : 0.6;
    model.root.scale.setScalar(0.38);
    model.root.position.set(p.x - Math.sin(p.yaw) * 0.3, p.y + lift, p.z - Math.cos(p.yaw) * 0.3);
    model.root.rotation.set(0, 0, 0);
  } else if (f.dropped >= 0) {
    model.root.scale.setScalar(0.5);
    model.root.position.set(f.x, 0.2, f.z);
    model.root.rotation.set(0, 0, 1.3);
  } else {
    model.root.scale.setScalar(1);
    model.root.position.set(f.home.x, 0, f.home.z);
    model.root.rotation.set(0, 0, 0);
  }
}

function draw(dt: number): void {
  for (const e of w.entities) {
    if (e.kind === "barrel") {
      const b = viewOf(e).barrel!;
      b.position.set(e.place.x, e.place.y, e.place.z);
      b.rotation.y = clock * 0.6;
    } else if (e.car) drawVehicle(e, dt);
    else drawPerson(e, dt);
  }

  // The hangar: its roof swings open for anything going up, and its walls fade while you are inside on foot.
  roofOpen += ((w.roof > 0 ? 1 : 0) - roofOpen) * Math.min(1, dt * 2.5);
  // On foot or still driving out, the walls fade so the camera can see; something rising through the roof is above them.
  const standingIn = shedAt(w, w.hero().place);
  for (const v of sheds) {
    const inside = standingIn === v.shed;
    // Only the hangar's roof opens: nothing in the garage needs to leave by it.
    const open = v.shed.name === "hangar" ? roofOpen : 0;
    v.roof.forEach((r, i) => {
      r.rotation.z = (i === 0 ? 1 : -1) * open * 2.2;
      r.visible = !inside;
    });
    for (const c of v.walls.children) {
      const m = (c as THREE.Mesh).material as THREE.Material;
      m.transparent = inside;
      m.opacity = inside ? 0.3 : 1;
      m.depthWrite = !inside;
    }
  }

  // Inside a building the roof lifts off and the walls fade, so the camera can still see you.
  const me = w.hero().place;
  for (const r of rooms) {
    const inside = !w.hero().riding && insideRoom(r.room, me.x, me.z);
    r.roof.visible = !inside;
    for (const c of r.walls.children) {
      const m = (c as THREE.Mesh).material as THREE.Material;
      m.transparent = inside;
      m.opacity = inside ? 0.28 : 1;
      m.depthWrite = !inside;
    }
  }
  // On a watchtower's ground floor its walls fade the same way.
  for (const t of towers) {
    const inside = !w.hero().riding && me.y < 2 && Math.abs(me.x - t.tower.x) < TOWER.w / 2 && Math.abs(me.z - t.tower.z) < TOWER.d / 2;
    for (const c of t.walls.children) {
      const m = (c as THREE.Mesh).material as THREE.Material;
      m.transparent = inside;
      m.opacity = inside ? 0.28 : 1;
      m.depthWrite = !inside;
    }
  }
  drawFlag(flags.blue, "blue");
  drawFlag(flags.red, "red");
  wave(flags.blue, clock);
  wave(flags.red, clock + 1);

  // Bullets, shells, grenades and bombs in flight.
  const flying = new Set<object>(w.bullets);
  for (const [b, mesh] of tracers) {
    if (flying.has(b)) continue;
    mesh.removeFromParent();
    tracers.delete(b);
  }
  for (const b of w.bullets) {
    let mesh = tracers.get(b);
    if (!mesh) {
      const grenade = b.falls && b.splash < 5;
      mesh =
        b.burn > 0
          ? new THREE.Mesh(flameGeo, Math.random() < 0.5 ? flameMat : flameMat2)
          : grenade
            ? new THREE.Mesh(grenadeGeo, grenadeMat)
            : b.falls
              ? new THREE.Mesh(bombGeo, darkMat)
              : b.splash
                ? new THREE.Mesh(shellGeo, darkMat)
                : new THREE.Mesh(tracerGeo, tracerMat[b.team]);
      scenery.add(mesh);
      tracers.set(b, mesh);
    }
    mesh.position.set(b.x, b.y, b.z);
    mesh.lookAt(b.x + b.vx, b.y + b.vy, b.z + b.vz);
    // A flame swells as it flies and dies out at the end of its reach.
    if (b.burn > 0) mesh.scale.setScalar(0.3 + Math.max(0, 0.55 - b.life) * 2.4);
  }
  if (water) water.position.y = -0.35 + Math.sin(clock * 0.8) * 0.06;

  // HUD.
  const hero = w.hero();
  const ride = hero.riding?.car ?? null;
  const arms = hero.arms!;
  const slot = arms.pack[arms.held]!;
  const spec = WEAPONS[slot.weapon];
  hud.setHearts(hero.health!.hp, HERO_HEARTS);
  hud.setMetal(ride ? vehicleName(ride) : null, ride ? ride.hp : 0, ride ? stats(ride).hp : 0);
  hud.setRank(save[era]);
  hud.setCount(w.entities.filter((e) => e.team === "red" && alive(e)).length, w.flags.red.carrier === hero.id);
  const blueFlag = w.flags.blue;
  hud.setGoal(
    blueFlag.carrier !== null
      ? "Red has your flag! Knock out whoever is carrying it"
      : blueFlag.dropped >= 0
        ? "Your flag is on the ground — touch it to send it home"
        : w.flags.red.carrier === hero.id
          ? "Bring the red flag home to your blue flag!"
          : hero.chute && !ride
            ? "Steer your parachute down"
            : ride?.kind === "plane"
              ? "Drop bombs on the red base, then jump out with a parachute"
              : !ride && hero.health!.hp <= 2
                ? "Hurt! Go back to the medic tent ✚ by your flag"
                : "Capture the red flag at the far end",
  );
  controls.fireLabel(ride ? (ride.kind === "plane" ? "Bomb" : ride.kind === "tank" ? "Cannon" : ride.kind === "sub" ? "Torpedo" : "Fire") : spec.heals ? "Heal" : spec.lob ? "Throw" : "Fire");
  const ammo = slot.ammo === null ? "" : ` ×${slot.ammo}`;
  controls.weapon(ride || arms.pack.length < 2 ? null : `${spec.icon} ${spec.name}${ammo}`);
  const near = hero.riding ? null : nearestRide(w);
  const offer = ride
    ? hero.riding!.launch
      ? null
      : !canLeave(w, hero.riding!)
        ? ride.y < -0.5
          ? "Stop to come up"
          : "Sail to the beach to get out"
      : ride.y > 2
        ? "Jump out"
        : `Get out of the ${SPECS[ride.kind].label.toLowerCase()}`
    : inHangar(w, hero.place)
      ? shedAt(w, hero.place)!.name === "hangar"
        ? "✈ Choose an aircraft"
        : "🛡️ Choose a vehicle"
      : near
        ? `Get in the ${SPECS[near.car!.kind].label.toLowerCase()}`
        : null;
  controls.offer(phase === "play" ? offer : null);
  controls.orders(phase === "play" && w.entities.some((e) => e.kind === "soldier" && e.team === "blue") ? w.order : null);

  // The camera.
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  const p = hero.place;
  if (phase === "brief" || phase === "menu") {
    // A slow look over the field from behind your base.
    const a = clock * 0.08;
    camera.position.set(w.layout.blue.x + Math.sin(a) * 30, 22, w.layout.blue.z + 28 + Math.cos(a) * 6);
    camLook.set(0, 0, w.layout.blue.z - 40);
  } else if (ride) {
    const back = { jeep: 8.5, tank: 11, heli: 14, plane: 19, boat: 10, ship: 26, sub: 12 }[ride.kind];
    const up = { jeep: 3.6, tank: 5.2, heli: 5.5, plane: 5.5, boat: 4.5, ship: 12, sub: 5 }[ride.kind];
    camera.position.set(ride.x - fx * back, Math.max(0.6, ride.y + up), ride.z - fz * back);
    camLook.set(ride.x + fx * 6, ride.y + 1.5, ride.z + fz * 6);
  } else {
    // Under a parachute, stand further off so the canopy is in the picture.
    const chute = !!hero.chute;
    // Under a watchtower's first floor there is no room to stand back, so the camera comes in close.
    const under = !chute && p.y < 2 && w.layout.towers.some((t) => Math.abs(p.x - t.x) < TOWER.w / 2 && Math.abs(p.z - t.z) < TOWER.d / 2);
    const back = chute ? 10 : under ? 3 : 5.6;
    const side = chute || under ? 0 : 0.8;
    camera.position.set(p.x - fx * back - fz * side, p.y + (chute ? 6 : under ? 2.3 : 2.9), p.z - fz * back + fx * side);
    // Up a watchtower, look down over the railing at the field below.
    const dip = !chute && p.y > 2 ? 2.6 : 0;
    camLook.set(p.x + fx * 3 - fz * side, p.y + 1.3 - dip, p.z + fz * 3 + fx * side);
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
    army: {
      world: () => w,
      state: () => ({ phase, era, mission: w.layout.mission, hero: w.hero(), save, result: w.result }),
      start(e: Era, n = 0) {
        document.querySelectorAll(".ar-panel").forEach((x) => x.remove());
        load(e, n);
        play();
      },
      teleport(x: number, z: number, yaw = w.hero().place.yaw) {
        Object.assign(w.hero().place, { x, z, yaw });
        camYaw = yaw;
      },
      board(kind: VehicleKind) {
        const existing = w.entities.find((e) => e.car?.kind === kind && e.team === "blue" && e.car.wreck < 0);
        const car = existing ?? launchFromHangar(w, kind);
        if (!car) return;
        w.hero().riding = car;
        car.car!.manned = true;
        camYaw = car.place.yaw;
      },
      hangar: () => openHangar(),
      upgrade(kind: VehicleKind) {
        upgradeVehicles(w, kind, w.hero().place);
        for (const ev of w.events) react(ev);
      },
      out: () => getOut(w, w.hero()),
      grab() {
        Object.assign(w.hero().place, { x: w.layout.red.x, z: w.layout.red.z + 1 });
      },
      heal() {
        w.hero().health!.hp = HERO_HEARTS;
      },
      look(yaw: number) {
        camYaw = yaw;
        lastDrag = clock;
      },
      hitRide(amount = 1) {
        const r = w.hero().riding;
        if (!r) return;
        harm(w, r, amount);
        for (const ev of w.events) react(ev);
      },
      raidNow() {
        w.nextRaid = 0;
      },
    },
  });
}

showMenu();
let last = performance.now();
function frame(now: number): void {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  update(dt);
  draw(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
