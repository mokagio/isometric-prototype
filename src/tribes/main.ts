import * as THREE from "three";
import { wrap, yawTo } from "../gods/bearing";
import { autoTurn, dragTurn, moveFromStick } from "../gods/follow";
import { createMusic, musicButton } from "../music";
import { createMenu } from "../ui";
import { createControls } from "../army/controls";
import { BUILDINGS, centreOf, cornerFor, footprint, gapTo, ICONS, type BuildingKind } from "./buildings";
import {
  armyCap,
  armySize,
  build,
  fromSave,
  hall,
  heightAt,
  knockDown,
  newGame,
  placement,
  raid,
  ruler,
  setOrder,
  siteById,
  step,
  swingTarget,
  toSave,
  train,
  trainBlocked,
  UNITS,
  type Game,
  type GameEvent,
  type Mode,
  type Order,
} from "./game";
import { createHud } from "./hud";
import { buildingsMesh, sideColour, CHUNK, chunkMesh, flashPerson, footing, ghostMesh, person, pose, SKY, VIEW, ARROW_GEO, type Person } from "./scene";
import { BUILDERS_MARCH } from "./songs";
import { NODES, REGION, siteAt, YOU } from "./world";

/**
 * The screen and the speakers. Everything that happens happens in `game.ts`;
 * this file turns the controls into an `Input`, draws the blocks, and reacts
 * to the events each tick leaves behind.
 */

const SAVE_KEYS: Record<Mode, string> = { survival: "tribes:survival", creative: "tribes:creative" };

function readSave(mode: Mode): unknown {
  try {
    const raw = localStorage.getItem(SAVE_KEYS[mode]);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeSave(g: Game): void {
  try {
    localStorage.setItem(SAVE_KEYS[g.mode], JSON.stringify(toSave(g)));
  } catch {
    // private window: the world still plays, it just isn't remembered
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
scene.fog = new THREE.Fog(SKY, CHUNK * (VIEW - 2.5), CHUNK * (VIEW - 0.5));
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
scene.add(new THREE.HemisphereLight(0xeaf6ff, 0x5a7a3a, 1.7));
const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);
const SUN_OFFSET = new THREE.Vector3(24, 50, 16);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 5, far: 150 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.05;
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
const music = createMusic();
musicButton(music);
music.play(BUILDERS_MARCH);
const controls = createControls();
controls.orders(null);
controls.show(false);

createMenu("Block Tribes", {
  onRestart: () => {
    try {
      for (const k of Object.values(SAVE_KEYS)) localStorage.removeItem(k);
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

function tone(freqs: number[], len: number, type: OscillatorType = "triangle", vol = 0.1): void {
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
const SOUND = {
  wood: () => tone([220, 180], 0.06, "square", 0.05),
  stone: () => tone([660, 520], 0.05, "square", 0.04),
  food: () => tone([520, 780], 0.06, "triangle", 0.08),
  iron: () => tone([880, 990], 0.06, "square", 0.04),
  gold: () => tone([1046, 1318, 1568], 0.06, "triangle", 0.08),
};

// ---------------------------------------------------------------------------
// The world, and how it looks

let g: Game | null = null;
let playing = false;
let paused = false;
let camYaw = Math.PI;
let clock = 0;
let saveClock = 0;
/** The last tribe whose village you came near, so each is announced once as you arrive. */
let announced = "";

const chunks = new Map<string, THREE.Group>();
const dirty = new Set<string>();
let buildingsDrawn: THREE.Mesh | null = null;
let drawnVersion = -1;
const people = new Map<number, { p: Person; y: number }>();
const arrows = new Map<number, THREE.Mesh>();
const arrowMat = new THREE.MeshLambertMaterial({ color: 0x5a3a1e });
let heroP = person("hero", YOU.colour, 0);
scene.add(heroP.root);
let heroY = 0;

/** Bits flying off whatever was struck: chips of wood, sparks of stone, gold glints. */
interface Chip {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
}
const chipGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
let chips: Chip[] = [];
function burst(x: number, y: number, z: number, colour: number, n: number, speed = 3): void {
  const mat = new THREE.MeshLambertMaterial({ color: colour });
  for (let k = 0; k < n; k++) {
    const mesh = new THREE.Mesh(chipGeo, mat);
    mesh.position.set(x, y, z);
    const a = Math.random() * Math.PI * 2;
    scene.add(mesh);
    chips.push({ mesh, v: new THREE.Vector3(Math.sin(a) * speed * Math.random(), 2 + Math.random() * speed, Math.cos(a) * speed * Math.random()), life: 0.5 + Math.random() * 0.4 });
  }
}
const CHIP_COLOURS = { wood: 0xa0703a, stone: 0x9a9aa2, food: 0xd82a3a, iron: 0xc07a4a, gold: 0xf2c230 };

function chunkKey(ci: number, cj: number): string {
  return `${ci},${cj}`;
}

function markDirty(x: number, z: number): void {
  // A tree's crown hangs over the next chunk, so its neighbours are remeshed too.
  for (const [dx, dz] of [
    [0, 0],
    [2, 0],
    [-2, 0],
    [0, 2],
    [0, -2],
  ] as const) {
    dirty.add(chunkKey(Math.floor((x + dx) / CHUNK), Math.floor((z + dz) / CHUNK)));
  }
}

/** Mesh the chunks round the hero, nearest first and a few a frame, and drop the far ones. */
function streamChunks(budget: number): void {
  if (!g) return;
  const hi = Math.floor(g.hero.x / CHUNK);
  const hj = Math.floor(g.hero.z / CHUNK);
  const want: Array<{ key: string; ci: number; cj: number; d: number }> = [];
  for (let dj = -VIEW; dj <= VIEW; dj++) {
    for (let di = -VIEW; di <= VIEW; di++) {
      const d = Math.hypot(di, dj);
      if (d > VIEW + 0.5) continue;
      want.push({ key: chunkKey(hi + di, hj + dj), ci: hi + di, cj: hj + dj, d });
    }
  }
  want.sort((a, b) => a.d - b.d);
  let made = 0;
  for (const w of want) {
    const have = chunks.get(w.key);
    if (have && !dirty.has(w.key)) continue;
    if (made >= budget && have) continue;
    if (made >= budget * 2) break;
    if (have) {
      scene.remove(have);
      disposeGroup(have);
    }
    const mesh = chunkMesh(g, w.ci, w.cj);
    chunks.set(w.key, mesh);
    scene.add(mesh);
    dirty.delete(w.key);
    made++;
  }
  for (const [key, mesh] of chunks) {
    const [ci, cj] = key.split(",").map(Number) as [number, number];
    if (Math.hypot(ci - hi, cj - hj) <= VIEW + 2) continue;
    scene.remove(mesh);
    disposeGroup(mesh);
    chunks.delete(key);
  }
}

function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}

function syncBuildings(): void {
  if (!g || drawnVersion === g.builtVersion) return;
  drawnVersion = g.builtVersion;
  if (buildingsDrawn) {
    scene.remove(buildingsDrawn);
    buildingsDrawn.geometry.dispose();
  }
  buildingsDrawn = buildingsMesh(g);
  scene.add(buildingsDrawn);
}

function syncPeople(dt: number): void {
  if (!g) return;
  const seen = new Set<number>();
  for (const u of g.units) {
    seen.add(u.id);
    let entry = people.get(u.id);
    if (!entry) {
      const colour = sideColour(g, u.owner);
      entry = { p: person(u.kind, colour, u.id), y: heightAt(g, u.x, u.z) };
      scene.add(entry.p.root);
      people.set(u.id, entry);
    }
    const ground = heightAt(g, u.x, u.z);
    entry.y += (ground - entry.y) * Math.min(1, dt * 12);
    entry.p.root.position.set(u.x, entry.y, u.z);
    entry.p.root.rotation.y = u.yaw;
    pose(entry.p, dt, u.moving, u.swing, UNITS[u.kind].speed);
    flashPerson(entry.p, u.hurt > 0);
  }
  for (const [id, entry] of people) {
    if (seen.has(id)) continue;
    scene.remove(entry.p.root);
    people.delete(id);
  }
  const live = new Set<number>();
  for (const a of g.arrows) {
    live.add(a.id);
    let m = arrows.get(a.id);
    if (!m) {
      m = new THREE.Mesh(ARROW_GEO, arrowMat);
      scene.add(m);
      arrows.set(a.id, m);
    }
    const to = new THREE.Vector3(a.x, a.y, a.z);
    m.lookAt(to.clone().add(to.clone().sub(m.position)));
    m.position.copy(to);
  }
  for (const [id, m] of arrows) {
    if (live.has(id)) continue;
    scene.remove(m);
    arrows.delete(id);
  }
}

function clearWorld(): void {
  for (const [, mesh] of chunks) {
    scene.remove(mesh);
    disposeGroup(mesh);
  }
  chunks.clear();
  for (const [, e] of people) scene.remove(e.p.root);
  people.clear();
  for (const [, m] of arrows) scene.remove(m);
  arrows.clear();
  if (buildingsDrawn) scene.remove(buildingsDrawn);
  buildingsDrawn = null;
  drawnVersion = -1;
}

// ---------------------------------------------------------------------------
// Building mode: a ghost of the building in front of you, green where it can go.

let placing: { kind: BuildingKind; mesh: THREE.Mesh; i: number; j: number; ok: boolean; why: string | null } | null = null;

function startPlacing(kind: BuildingKind): void {
  stopPlacing();
  const mesh = ghostMesh(kind);
  scene.add(mesh);
  placing = { kind, mesh, i: 0, j: 0, ok: false, why: null };
  hud.banner(`${BUILDINGS[kind].icon} ${BUILDINGS[kind].name}`, "Walk to where it should go, then press Build here", 2.4);
}

function stopPlacing(): void {
  if (placing) scene.remove(placing.mesh);
  placing = null;
}

function updatePlacing(): void {
  if (!g || !placing) return;
  const def = BUILDINGS[placing.kind];
  const ahead = Math.max(def.w, def.d) / 2 + 1.6;
  const at = cornerFor(placing.kind, g.hero.x + Math.sin(g.hero.yaw) * ahead, g.hero.z + Math.cos(g.hero.yaw) * ahead);
  const p = placement(g, placing.kind, at.i, at.j);
  Object.assign(placing, { i: at.i, j: at.j, ok: p.ok, why: p.why });
  placing.mesh.position.set(at.i, footing(g, { kind: placing.kind, i: at.i, j: at.j }).y, at.j);
  (placing.mesh.material as THREE.MeshBasicMaterial).color.setHex(p.ok ? 0x5ad85a : 0xe84a3a);
}

// ---------------------------------------------------------------------------
// Starting

function begin(mode: Mode, fresh: boolean, seed = Math.floor(Math.random() * 1e9)): void {
  clearWorld();
  stopPlacing();
  g = fresh ? newGame(mode, seed) : fromSave(mode, readSave(mode), seed);
  camYaw = Math.PI;
  heroY = heightAt(g, g.hero.x, g.hero.z);
  scene.remove(heroP.root);
  heroP = person("hero", YOU.colour, 0);
  scene.add(heroP.root);
  streamChunks(400);
  playing = true;
  paused = false;
  controls.show(true);
  hud.playing(true);
  writeSave(g);
  hud.banner(mode === "creative" ? "Creative" : "Block Tribes", mode === "creative" ? "Everything's free — build anything!" : "Chop a tree to get started", 3);
}

function title(): void {
  playing = false;
  controls.show(false);
  hud.playing(false);
  hud.title({ survival: !!readSave("survival"), creative: !!readSave("creative") }, begin);
}
title();

// ---------------------------------------------------------------------------
// What the buttons offer

function nearestOwn(kind?: BuildingKind): { id: number; kind: BuildingKind } | null {
  if (!g) return null;
  let best: { id: number; kind: BuildingKind; d: number } | null = null;
  for (const b of g.buildings) {
    if (b.owner !== "you" || (kind && b.kind !== kind)) continue;
    const d = gapTo(b, g.hero.x, g.hero.z);
    if (d > 1.4 || (best && d >= best.d)) continue;
    best = { id: b.id, kind: b.kind, d };
  }
  return best;
}

function interaction(): { label: string; act: () => void } | null {
  if (!g) return null;
  const game = g;
  if (placing) {
    const p = placing;
    if (!p.ok) return { label: `✖ ${p.why ?? "Can't build here"}`, act: () => tone([200, 150], 0.08, "square", 0.05) };
    return {
      label: `Build ${BUILDINGS[p.kind].name} here`,
      act: () => {
        if (!build(game, p.kind, p.i, p.j)) return;
        const f = footprint({ kind: p.kind, i: p.i, j: p.j });
        for (let j = f.j0; j <= f.j1; j += 4) for (let i = f.i0; i <= f.i1; i += 4) markDirty(i, j);
        markDirty(f.i1, f.j1);
        const c = centreOf({ kind: p.kind, i: p.i, j: p.j });
        burst(c.x, heightAt(game, c.x, c.z) + 1, c.z, 0xc8955a, 20, 4);
        tone([392, 523, 659], 0.08, "triangle", 0.1);
        if (p.kind === "house") hud.banner("🏠 Two villagers moved in!", "They'll gather for you", 2.4);
        writeSave(game);
        // Walls go up in rows: stay in building mode while there's stone for another.
        if (p.kind !== "wall" || placement(game, "wall", p.i, p.j).why === "Not enough materials") stopPlacing();
      },
    };
  }
  const barracks = nearestOwn("barracks");
  if (barracks) {
    return {
      label: "⚔️ Train soldiers",
      act: () => {
        paused = true;
        controls.show(false);
        hud.barracks(
          (k) => trainBlocked(game, k),
          (k) => {
            const u = train(game, k);
            if (u) {
              tone([330, 440], 0.08, "square", 0.06);
              writeSave(game);
            }
          },
          () => {
            paused = false;
            controls.show(true);
          },
          () => `Your army: ${armySize(game)} of ${armyCap(game)}. Each barracks keeps ${6}.`,
        );
      },
    };
  }
  const own = nearestOwn();
  if (own && own.kind !== "hall") {
    return {
      label: `Knock down ${BUILDINGS[own.kind].icon} ${BUILDINGS[own.kind].name}`,
      act: () => {
        const b = game.buildings.find((x) => x.id === own.id);
        if (!b || !knockDown(game, own.id)) return;
        const f = footprint(b);
        markDirty(f.i0, f.j0);
        markDirty(f.i1, f.j1);
        const c = centreOf(b);
        burst(c.x, heightAt(game, c.x, c.z) + 1, c.z, 0x9a9aa2, 20, 4);
        writeSave(game);
      },
    };
  }
  return null;
}

function openBuildMenu(): void {
  if (!g) return;
  paused = true;
  controls.show(false);
  hud.buildMenu(g.stock, g.mode, (kind) => {
    paused = false;
    controls.show(true);
    if (kind) startPlacing(kind);
  });
}

/** What to do next, for someone just starting out. */
function hintText(game: Game): string {
  if (placing) return placing.ok ? `Press "Build here" — or ✖ Cancel` : (placing.why ?? "");
  if (game.mode === "creative") return "Everything's free — build anything, anywhere!";
  const has = (k: BuildingKind): boolean => game.buildings.some((b) => b.owner === "you" && b.kind === k);
  if (!has("house")) return game.stock.wood < 8 ? `Chop trees for wood: 🪵 ${game.stock.wood} of 8 for a House` : "🔨 Build a House — villagers will move in!";
  if (!has("barracks")) return "Gather 🪵 12 and 🪨 6, then 🔨 build a Barracks";
  if (armySize(game) === 0) return "Train soldiers at the barracks (they need 🍖 food — build a Farm!)";
  return "Charge! Follow the arrow to the nearest tribe";
}

// ---------------------------------------------------------------------------
// Reacting

function react(events: GameEvent[]): void {
  if (!g) return;
  for (const e of events) {
    switch (e.e) {
      case "gather":
        if (e.by === "hero") {
          SOUND[e.mat]();
          burst(e.x, heightAt(g, e.x, e.z) + 1, e.z, CHIP_COLOURS[e.mat], 5, 2.5);
        }
        break;
      case "nodeGone":
      case "nodeBack":
        markDirty(e.x, e.z);
        break;
      case "hit":
        burst(e.x, heightAt(g, e.x, e.z) + 1.1, e.z, 0xff5a3a, 4, 2);
        if (Math.hypot(e.x - g.hero.x, e.z - g.hero.z) < 25) tone([180], 0.05, "sawtooth", 0.04);
        break;
      case "kill":
        burst(e.x, heightAt(g, e.x, e.z) + 1, e.z, 0xffffff, 12, 3);
        break;
      case "wreck":
        burst(e.x, heightAt(g, e.x, e.z) + 1.5, e.z, 0x9a9aa2, 24, 5);
        tone([150, 110], 0.12, "sawtooth", 0.06);
        break;
      case "beat": {
        const prize = (Object.keys(e.loot) as Array<keyof typeof e.loot>).map((m) => `${ICONS[m]} ${e.loot[m]}`).join(" · ");
        hud.banner(`The ${e.site.name} village is yours!`, `It's blue now, and you won ${prize}`, 4);
        tone([523, 659, 784, 1046], 0.12, "triangle", 0.12);
        writeSave(g);
        break;
      }
      case "heroHurt":
        hud.hurt();
        tone([140], 0.08, "square", 0.06);
        break;
      case "heroDown":
        hud.banner("Knocked out!", "Back to your town hall...", 3);
        break;
      case "heroUp":
        heroY = heightAt(g, g.hero.x, g.hero.z);
        break;
      case "conquer":
        if (Math.hypot(e.site.x - g.hero.x, e.site.z - g.hero.z) < 140) {
          hud.banner(`The ${e.by.name} tribe took the ${e.site.name} village!`, "", 3.5);
          tone([330, 262, 196], 0.14, "sawtooth", 0.06);
        }
        break;
      case "raid":
        if (Math.hypot(e.to.x - g.hero.x, e.to.z - g.hero.z) < 70 || Math.hypot(e.from.x - g.hero.x, e.from.z - g.hero.z) < 50) hud.banner(`⚔️ The ${e.from.name} tribe is raiding the ${e.to.name} tribe!`, "", 3);
        break;
      case "wake":
      case "deposit":
      case "arrow":
      case "swing":
        break;
    }
  }
}

// ---------------------------------------------------------------------------
// The loop

const camLook = new THREE.Vector3();
const camAt = new THREE.Vector3();

function update(dt: number): void {
  clock += dt;
  hud.update(dt);
  if (!g || !playing || paused) return;
  const game = g;

  const turned = controls.takeTurn();
  if (turned !== 0) camYaw = dragTurn(camYaw, turned);
  const stick = controls.stick();
  camYaw = autoTurn(camYaw, stick.x, dt);

  if (controls.takeSwap()) {
    if (placing) stopPlacing();
    else openBuildMenu();
    if (paused) return;
  }
  const o: Order | null = controls.takeOrder();
  if (o && armySize(game) > 0) {
    setOrder(game, o);
    hud.banner(o === "follow" ? "Follow me!" : o === "hold" ? "Hold here!" : "Charge!", o === "charge" ? "Your army goes for the nearest tribe" : "", 1.6);
    tone(o === "charge" ? [392, 523, 659, 784] : [523, 659], 0.08, "square", 0.07);
  }

  const swing = controls.firing() && !placing;
  react(step(game, { move: moveFromStick(stick.x, stick.y, camYaw), swing }, dt));
  updatePlacing();

  const offer = interaction();
  controls.offer(offer?.label ?? null);
  if (controls.takeAct() && offer) offer.act();

  saveClock += dt;
  if (saveClock > 5) {
    saveClock = 0;
    writeSave(game);
  }

  for (const c of chips) {
    c.life -= dt;
    c.v.y -= 14 * dt;
    c.mesh.position.addScaledVector(c.v, dt);
    c.mesh.rotation.x += dt * 6;
  }
  for (const c of chips.filter((x) => x.life <= 0)) scene.remove(c.mesh);
  chips = chips.filter((x) => x.life > 0);
}

/** The nearest village still standing, out to a few regions away. */
function nearestTribe(game: Game): ReturnType<typeof siteAt> {
  const rx = Math.floor(game.hero.x / REGION);
  const rz = Math.floor(game.hero.z / REGION);
  let best: ReturnType<typeof siteAt> = null;
  let bestD = Infinity;
  for (let dz = -3; dz <= 3; dz++) {
    for (let dx = -3; dx <= 3; dx++) {
      const s = siteAt(game.seed, rx + dx, rz + dz);
      if (!s || game.beaten.has(s.id)) continue;
      const d = Math.hypot(s.x - game.hero.x, s.z - game.hero.z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
  }
  return best;
}

function draw(dt: number): void {
  if (g) {
    const game = g;
    streamChunks(3);
    syncBuildings();
    syncPeople(dt);
    const h = game.hero;
    heroY += (heightAt(game, h.x, h.z) - heroY) * Math.min(1, dt * 14);
    heroP.root.visible = h.down <= 0;
    heroP.root.position.set(h.x, heroY, h.z);
    heroP.root.rotation.y = h.yaw;
    const moving = Math.hypot(controls.stick().x, controls.stick().y) > 0.1 && playing && !paused;
    pose(heroP, dt, moving, h.swing, 5.6);
    flashPerson(heroP, h.calm < 0.2);

    hud.setStock(game.stock, game.mode);
    hud.setHearts(game.mode === "creative" ? h.max : h.hp, h.max);
    hud.setArmy(armySize(game), armyCap(game), game.units.filter((u) => u.owner === "you" && u.kind === "villager").length);
    const tribe = game.mode === "survival" ? nearestTribe(game) : null;
    if (tribe && tribe.id !== announced && Math.hypot(tribe.x - h.x, tribe.z - h.z) < 48) {
      announced = tribe.id;
      hud.banner(`⚠️ The ${(siteById(game, ruler(game, tribe.id)) ?? tribe).name} tribe`, "Their soldiers guard their village", 2.4);
    }
    const rulers = tribe ? (siteById(game, ruler(game, tribe.id)) ?? tribe) : null;
    if (tribe && rulers) hud.setPointer(-wrap(yawTo(h.x, h.z, tribe.x, tribe.z) - camYaw), Math.hypot(tribe.x - h.x, tribe.z - h.z), rulers.name, rulers.colour);
    else hud.setPointer(null, 0, "", 0);
    hud.setHint(playing ? hintText(game) : null);
    controls.orders(armySize(game) > 0 && playing && !paused ? game.order : null);
    controls.weapon(playing && !paused ? (placing ? "✖ Cancel" : "🔨 Build") : null);
    const t = playing ? swingTarget(game) : null;
    controls.fireLabel(!t ? "Swing" : t.kind === "foe" ? "Hit!" : t.node === "tree" ? "Chop" : t.node === "bush" ? "Pick" : "Mine");

    // The camera rides behind and above, pulled in rather than through a hill.
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    let back = 9;
    for (let d = 2; d <= 9; d += 0.5) {
      if (heightAt(game, h.x - fx * d, h.z - fz * d) > heroY + 3 + d * 0.45) {
        back = Math.max(2, d - 0.5);
        break;
      }
    }
    camAt.set(h.x - fx * back, heroY + 3 + back * 0.45, h.z - fz * back);
    camera.position.lerp(camAt, Math.min(1, dt * 8));
    camLook.set(h.x + fx * 2, heroY + 1.4, h.z + fz * 2);
    camera.lookAt(camLook);
    sun.position.set(h.x + SUN_OFFSET.x, heroY + SUN_OFFSET.y, h.z + SUN_OFFSET.z);
    sun.target.position.set(h.x, heroY, h.z);
  } else {
    camera.position.set(Math.sin(clock * 0.1) * 30, 30, Math.cos(clock * 0.1) * 30);
    camera.lookAt(0, 0, 0);
  }
  renderer.render(scene, camera);
}

// Dev server only: lets a recording script move things about and read the state.
if (import.meta.env.DEV) {
  Object.assign(window, {
    tribes: {
      state: () => g,
      start: (mode: Mode, seed?: number) => begin(mode, true, seed),
      teleport(x: number, z: number, yaw = g?.hero.yaw ?? 0) {
        if (!g) return;
        g.hero.x = x;
        g.hero.z = z;
        g.hero.yaw = yaw;
        camYaw = yaw;
        heroY = heightAt(g, x, z);
        camera.position.set(x - Math.sin(yaw) * 9, heroY + 7, z - Math.cos(yaw) * 9);
      },
      give(n = 200) {
        if (g) for (const m of Object.keys(NODES).map((k) => NODES[k as keyof typeof NODES].gives)) g.stock[m] = Math.max(g.stock[m], n);
      },
      build(kind: BuildingKind, x: number, z: number) {
        if (!g) return false;
        const c = cornerFor(kind, x, z);
        const ok = build(g, kind, c.i, c.j);
        if (ok) for (let k = -1; k <= 1; k++) markDirty(x + k * 4, z + k * 4);
        return ok;
      },
      train: (kind: "sword" | "archer" | "knight") => (g ? train(g, kind) : null),
      order: (o: Order) => g && setOrder(g, o),
      hall: () => (g ? centreOf(hall(g)) : null),
      camYaw: (yaw: number) => (camYaw = yaw),
      raid: (from: string, to: string, n = 6) => (g ? raid(g, from, to, n) : []),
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
