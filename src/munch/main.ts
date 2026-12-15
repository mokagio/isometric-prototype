import * as THREE from "three";
import { yawTo } from "../gods/bearing";
import { poseFigure, type Figure } from "../gods/figure";
import { autoTurn, dragTurn, moveFromStick } from "../gods/follow";
import { createMusic, musicButton } from "../music";
import { createMenu } from "../ui";
import { createControls } from "../army/controls";
import { personFigure } from "../mail/models";
import { booAt, LEVELS as NIGHTS, MASCOT_SPEED, newCatch, stepCatch, type CatchEvent, type CatchGame } from "./catcher";
import { createHud, type Mode } from "./hud";
import { foodModel, mascotModel, poseMascot, type MascotModel } from "./models";
import type { HideSpot } from "./restaurant";
import { buildRestaurant, DARK, type RestaurantView } from "./scene";
import { CLOSING_TIME, RUN_FOR_IT } from "./songs";
import { createSounds } from "./sounds";
import { LEVELS, mascotSpeed, newThief, stepThief, thiefOffer, type MascotKind, type ThiefEvent, type ThiefGame } from "./thief";

/**
 * The screen and the speakers for both ways to play. The rules are in
 * `thief.ts` and `catcher.ts`; this file draws the restaurant in the dark,
 * stages the jump scares, and reacts to what the rules report.
 */

const SAVE_KEY = "munch:save";
interface Save {
  thief: number;
  mascot: number;
  points: number;
}
function loadSave(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}") as Partial<Save>;
    const n = (v: unknown, max: number): number => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
    return { thief: n(s.thief, LEVELS - 1), mascot: n(s.mascot, NIGHTS - 1), points: n(s.points, 1e9) };
  } catch {
    return { thief: 0, mascot: 0, points: 0 };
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
const scene = new THREE.Scene();
scene.background = new THREE.Color(DARK);
scene.fog = new THREE.Fog(DARK, 2.5, 20);
const camera = new THREE.PerspectiveCamera(68, 1, 0.05, 200);
scene.add(camera);
scene.add(new THREE.HemisphereLight(0x5a5a7a, 0x1a1410, 0.35));
// A torch in the thief's hand, pointing where they look.
const torch = new THREE.SpotLight(0xfff0d0, 25, 16, 0.42, 0.55, 1.2);
torch.position.set(0.2, -0.15, 0);
camera.add(torch, torch.target);
torch.target.position.set(0, -0.3, -4);
/** A few real lights, moved to whichever lamps are nearest. */
const LIGHTS = 5;
const lamps = Array.from({ length: LIGHTS }, () => {
  const l = new THREE.PointLight(0xffe0a0, 12, 11, 1.5);
  scene.add(l);
  return l;
});
document.body.style.background = "#07070a";

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.fov = camera.aspect < 1 ? 80 : 68;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const hud = createHud();
const controls = createControls();
controls.orders(null);
controls.weapon(null);
const music = createMusic();
musicButton(music);
music.play(CLOSING_TIME);
const sounds = createSounds();

createMenu("Midnight Munchies", {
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
// The games, and how they look

type Phase = "title" | "play" | "scare" | "over";
let phase: Phase = "title";
const save = loadSave();
let mode: Mode = "thief";
let thief: ThiefGame | null = null;
let catcher: CatchGame | null = null;
let view: RestaurantView | null = null;
let world = new THREE.Group();
scene.add(world);
let mascots: MascotModel[] = [];
let foods: THREE.Group[] = [];
let kids: Figure[] = [];
let kidFood: THREE.Group[] = [];
let me: MascotModel | null = null;

let clock = 0;
let camYaw = Math.PI;
let lastDrag = -10;
let fireWas = false;
let scareAt = -1;
let scarer: MascotModel | null = null;
let scarerKind: MascotKind = "bun";
/** How high each mascot's face is, so the scare puts it right in front of your eyes. */
const FACE: Record<MascotKind, number> = { bun: 1.95, cluck: 2.3, frank: 2.5, pete: 1.85, vanilla: 1.45, strawberry: 1.45, chocolate: 1.45, chips: 2.4, cookie: 1.75, senior: 2.75, sundae: 1.8, rumbles: 2.5 };
let peekModel: MascotModel | null = null;
let peekLeft = 0;
let flicker = 0;
const stepClocks: number[] = [];

function build(m: Mode, n: number): void {
  mode = m;
  scene.remove(world);
  world = new THREE.Group();
  scene.add(world);
  thief = null;
  catcher = null;
  if (m === "thief") {
    thief = newThief(n);
    view = buildRestaurant(thief.place);
    mascots = thief.mascots.map((x) => {
      const model = mascotModel(x.kind);
      world.add(model.root);
      return model;
    });
    foods = thief.food.map((f) => {
      const model = foodModel(f.kind);
      model.position.set(f.x, f.y, f.z);
      world.add(model);
      return model;
    });
    kids = [];
    me = null;
    camYaw = thief.yaw;
  } else {
    catcher = newCatch(n);
    view = buildRestaurant(catcher.place);
    me = mascotModel(catcher.kind);
    world.add(me.root);
    mascots = [];
    foods = catcher.food.map((f) => {
      const model = foodModel(f.kind);
      model.position.set(f.x, f.y, f.z);
      world.add(model);
      return model;
    });
    kids = [];
    kidFood = [];
    camYaw = catcher.yaw;
  }
  world.add(view.root);
}

function start(m: Mode, n: number): void {
  scarer?.root.removeFromParent();
  scarer = null;
  build(m, n);
  phase = "play";
  scareAt = -1;
  hud.playing(true);
  controls.show(true);
  sounds.hum(true);
  if (m === "thief" && thief!.level.clown) {
    hud.banner(`Level ${n + 1}: Rumbles`, "Rumble Burger's clown is here tonight. Just him. And you.", 4.5);
    window.setTimeout(() => sounds.laugh(0.5), 1500);
  } else if (m === "thief") hud.banner(`Level ${n + 1}`, `Steal ${thief!.level.need} things to unlock the way out. Don't get caught…`, 3.5);
  else hud.banner(`Night ${n + 1}`, `${catcher!.night.kids} kids are coming for the food. Catch them!`, 3.5);
}

function showTitle(): void {
  phase = "title";
  hud.playing(false);
  controls.show(false);
  music.play(CLOSING_TIME);
  sounds.heart(null);
  if (!thief && !catcher) build("thief", save.thief);
  hud.title({ thief: save.thief, mascot: save.mascot }, save.points, (m) => start(m, m === "thief" ? save.thief : save.mascot));
}

function finish(won: boolean, title: string, lines: string[], next: string, nextLevel: number): void {
  phase = "over";
  controls.show(false);
  sounds.heart(null);
  music.play(CLOSING_TIME);
  window.setTimeout(
    () =>
      hud.result(
        won,
        title,
        lines,
        next,
        () => start(mode, nextLevel),
        () => {
          thief = null;
          catcher = null;
          showTitle();
        },
      ),
    won ? 900 : 300,
  );
}

const NAMES: Record<MascotKind, string> = { bun: "Big Bun", cluck: "Cluck", frank: "Frank", pete: "Pizza Pete", vanilla: "Vanilla Shake", strawberry: "Strawberry Shake", chocolate: "Chocolate Shake", chips: "Chip Packet", cookie: "Big Fat Cookie", senior: "Big Bun Senior", sundae: "Sundae Bob", rumbles: "Rumbles" };

// ---------------------------------------------------------------------------
// Reacting

function reactThief(g: ThiefGame, ev: ThiefEvent): void {
  switch (ev.type) {
    case "grab":
      sounds.grab();
      foods[g.food.indexOf(ev.food)]!.visible = false;
      hud.banner(`+${ev.points}`, g.exitOpen ? "" : `${g.level.need - g.stolen} more to open the way out`, 1.2);
      break;
    case "angry":
      if (ev.anger > 0.6) hud.banner("The mascots are getting angry…", "", 1.6);
      break;
    case "exitOpen":
      sounds.door();
      hud.banner("The way out is open! 🚪", "Get to the front door — or steal more for points", 3);
      break;
    case "hide":
      sounds.rustle();
      break;
    case "leave":
      sounds.rustle();
      break;
    case "spotted":
      hud.banner(`${NAMES[g.mascots[ev.mascot]!.kind]} sees you!`, "Run! Hide!", 1.4);
      if (g.mascots[ev.mascot]!.kind === "rumbles") {
        sounds.honk();
        sounds.laugh(0.9);
      }
      break;
    case "peek":
      peek(ev.x, ev.z, ev.kind);
      break;
    case "caught": {
      const kind = g.mascots[ev.mascot]!.kind;
      // The one in the room steps aside: the scare is its face, right up close.
      mascots[ev.mascot]!.root.visible = false;
      jumpScare(kind);
      window.setTimeout(() => thief === g && finish(false, `${NAMES[kind]} got you!`, ["You'll start this level again. Your points from earlier levels are safe."], "Try again", g.level.n), 1500);
      break;
    }
    case "escaped": {
      const n = g.level.n;
      save.points += g.points;
      save.thief = Math.min(LEVELS - 1, n + 1);
      storeSave(save);
      const last = n === LEVELS - 1;
      finish(true, last ? "You beat all 30 levels! 🏆" : "You got out!", [`⭐ ${g.points} points this level, ${save.points} in all.`, last ? "The mascots will never forget you." : "The next level has more food, and angrier mascots."], last ? "Play the last level again" : "Next level", save.thief);
      break;
    }
    case "lost":
      break;
  }
}

function reactCatch(g: CatchGame, ev: CatchEvent): void {
  switch (ev.type) {
    case "arrive":
      hud.banner("Someone's come in…", "", 1.2);
      break;
    case "grab":
      hud.banner("A kid has grabbed some food!", "Catch them before they get out!", 1.6);
      break;
    case "caught":
      sounds.boo();
      sounds.scream(1);
      hud.banner(ev.boo ? "BOO! 👻" : "Caught!", `+${ev.boo ? 200 : 100}`, 1.2);
      break;
    case "escaped":
      hud.banner("One got away!", ev.left >= 0 ? `${ev.left + 1} more and the night is lost` : "", 1.8);
      break;
    case "hide":
      if (ev.watched) hud.banner("You saw where it hid!", "Go and BOO it out", 1.6);
      break;
    case "won": {
      const n = g.night.n;
      save.points += g.points;
      save.mascot = Math.min(NIGHTS - 1, n + 1);
      storeSave(save);
      finish(true, "Night over! 🍔", [`You caught ${g.kids.filter((k) => k.mind === "caught").length} kids. ⭐ ${g.points} points.`], "Next night", save.mascot);
      break;
    }
    case "lost":
      finish(false, "Too many got away!", ["Kids hide when they see you coming. Watch where they go, then BOO!"], "Try again", g.night.n);
      break;
    case "spotted":
      sounds.scream(0.6);
      break;
  }
}

/** The mascot that caught you lunges up at the screen. */
function jumpScare(kind: MascotKind): void {
  phase = "scare";
  scareAt = clock;
  controls.show(false);
  music.play(null);
  sounds.heart(null);
  sounds.scare();
  if (kind === "rumbles") window.setTimeout(() => sounds.laugh(1), 250);
  hud.scare();
  scarer = mascotModel(kind);
  scarerKind = kind;
  scarer.eyes.color.setScalar(1.6);
  camera.add(scarer.root);
}

/** A face in the dark ahead, gone a moment later. */
function peek(x: number, z: number, kind: MascotKind): void {
  peekModel?.root.removeFromParent();
  peekModel = mascotModel(kind);
  peekModel.root.position.set(x, 0, z);
  peekModel.root.rotation.y = yawTo(x, z, thief!.x, thief!.z);
  world.add(peekModel.root);
  peekLeft = 0.7;
  flicker = 0.7;
  sounds.peek();
}

// ---------------------------------------------------------------------------
// The loop

function update(dt: number): void {
  clock += dt;
  hud.update(dt);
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
  const act = controls.takeAct() || (fire && !fireWas);
  fireWas = fire;
  controls.takeSwap();
  controls.takeOrder();
  if (thief) {
    stepThief(thief, dt, { move: dir, yaw: camYaw, act });
    for (const ev of thief.events) reactThief(thief, ev);
    const chasing = thief.mascots.some((m) => m.mind === "chase");
    if (phase === "play") music.play(chasing ? RUN_FOR_IT : CLOSING_TIME);
    if (thief.level.clown && !chasing && Math.random() < dt / 14) {
      const m = thief.mascots[0]!;
      sounds.laugh(Math.min(0.7, 5 / (Math.hypot(m.x - thief.x, m.z - thief.z) + 3)));
    }
  } else if (catcher) {
    stepCatch(catcher, dt, { move: dir, act });
    for (const ev of catcher.events) reactCatch(catcher, ev);
  }
}

// ---------------------------------------------------------------------------
// Drawing

function lightUp(x: number, z: number, dt: number): void {
  if (!view) return;
  const near = [...(thief ?? catcher)!.place.lamps].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  flicker = Math.max(0, flicker - dt);
  lamps.forEach((l, i) => {
    const at = near[i]!;
    l.position.set(at.x, 2.5, at.z);
    // Every lamp buzzes a little; during a peek they all nearly go out.
    const buzz = Math.sin(clock * 37 + i * 5) > 0.88 ? 0.2 : 1;
    l.intensity = flicker > 0 ? (Math.random() < 0.5 ? 0.5 : 2) : 12 * buzz;
  });
  view.lampBulbs.forEach((m, i) => m.color.setHex(flicker > 0 && (i + Math.floor(clock * 20)) % 3 ? 0x302820 : 0xfff0c0));
}

function drawThief(g: ThiefGame, dt: number): void {
  lightUp(g.x, g.z, dt);
  torch.visible = true;
  g.mascots.forEach((m, i) => {
    const model = mascots[i]!;
    model.root.position.set(m.x, 0, m.z);
    model.root.rotation.y = m.yaw;
    poseMascot(model, clock + i * 3, m.moving ? mascotSpeed(g, m) : 0, m.mind === "chase");
    // Heavy footsteps, louder the nearer it is.
    if (m.moving) {
      stepClocks[i] = (stepClocks[i] ?? 0) - dt;
      if (stepClocks[i]! <= 0) {
        stepClocks[i] = 1.3 / Math.max(1, mascotSpeed(g, m));
        sounds.step(Math.min(1, 6 / (Math.hypot(m.x - g.x, m.z - g.z) + 2)));
      }
    }
  });
  foods.forEach((f, i) => {
    if (!g.food[i]!.taken) f.rotation.y = clock * 0.8 + i;
  });
  // The front door swings open once it unlocks.
  if (view) view.exit.rotation.y += ((g.exitOpen ? -1.6 : 0) - view.exit.rotation.y) * Math.min(1, dt * 3);
  // A heartbeat when one is near and after you.
  const near = Math.min(...g.mascots.map((m) => Math.hypot(m.x - g.x, m.z - g.z)));
  const chasing = g.mascots.some((m) => m.mind === "chase");
  sounds.heart(phase === "play" && (chasing || near < 8) ? Math.round(150 - Math.min(near, 12) * 6) : null);
  if (peekLeft > 0) {
    peekLeft -= dt;
    if (peekLeft <= 0) {
      peekModel?.root.removeFromParent();
      peekModel = null;
    }
  }

  hud.hiding(!!g.hidden);
  hud.setCorner(save.points + g.points, `🌙 Level ${g.level.n + 1} of ${LEVELS}`, `🍟 ${g.stolen} of ${g.level.need} stolen`, g.anger);
  const what = thiefOffer(g);
  hud.setHint(g.hidden ? "Hiding. Press the button to come out when it's safe." : g.exitOpen ? "The front door is open! Get out!" : what === "hide" ? "A place to hide…" : what === "grab" ? "Grab it — but they'll hear you!" : "Steal the food. Stay out of sight.");
  const label = what === "leave" ? "Come out" : what === "hide" ? "🙈 Hide" : what === "grab" ? "✋ Grab" : "—";
  controls.fireLabel(label);
  controls.offer(null);

  // First person: eyes at head height, crouched low under a table.
  const h: HideSpot | null = g.hidden;
  const eye = h ? (h.kind === "table" || h.kind === "tunnel" ? 0.55 : h.kind === "ballpit" ? 0.38 : h.kind === "playhouse" ? 0.95 : 1.35) : 1.55 + (g.moving ? Math.abs(Math.sin(clock * 9)) * 0.04 : 0);
  camera.position.set(h ? h.x : g.x, eye, h ? h.z : g.z);
  camera.rotation.set(-0.05, camYaw + Math.PI, 0, "YXZ");
}

function drawCatch(g: CatchGame, dt: number): void {
  lightUp(g.x, g.z, dt);
  torch.visible = false;
  if (me) {
    me.root.position.set(g.x, 0, g.z);
    me.root.rotation.y = g.yaw;
    poseMascot(me, clock, g.moving ? MASCOT_SPEED : 0, g.moving);
  }
  while (kids.length < g.kids.length) {
    const k = g.kids[kids.length]!;
    const fig = personFigure(k.seed + 3);
    fig.root.scale.setScalar(0.72);
    world.add(fig.root);
    kids.push(fig);
    const food = foodModel("burger");
    world.add(food);
    kidFood.push(food);
  }
  g.kids.forEach((k, i) => {
    const fig = kids[i]!;
    const gone = k.mind === "out" || k.mind === "caught" || k.mind === "hiding";
    fig.root.visible = !gone;
    kidFood[i]!.visible = !gone && !!k.holding;
    if (gone) return;
    fig.root.position.set(k.x, 0, k.z);
    fig.root.rotation.y = k.yaw;
    poseFigure(fig, dt, { speed: k.moving ? (k.mind === "flee" || k.holding ? 4 : 2.4) : 0 });
    if (k.holding) kidFood[i]!.position.set(k.x, 1.45, k.z);
  });
  foods.forEach((f, i) => {
    f.visible = !g.food[i]!.taken;
    f.rotation.y = clock * 0.8 + i;
  });
  hud.hiding(false);
  sounds.heart(null);
  hud.setCorner(save.points + g.points, `🌙 Night ${g.night.n + 1} of ${NIGHTS}`, `🧒 ${g.kids.filter((k) => k.mind === "caught").length} caught · ${g.escaped} of ${g.night.allowed + 1} got away`, null);
  const boo = booAt(g);
  hud.setHint(boo ? "It's hiding right here… BOO!" : "Catch the kids before they get out with the food!");
  controls.fireLabel(boo ? "👻 BOO!" : "👻 Boo");
  controls.offer(null);
  const fx = Math.sin(camYaw);
  const fz = Math.cos(camYaw);
  // Under the ceiling, a little to one side of the mascot so it does not fill the view.
  camera.position.set(g.x - fx * 5 - fz * 1.2, 2.85, g.z - fz * 5 + fx * 1.2);
  camera.lookAt(g.x + fx * 4, 0.9, g.z + fz * 4);
}

function draw(dt: number): void {
  if (thief) drawThief(thief, dt);
  else if (catcher) drawCatch(catcher, dt);
  if (phase === "title") {
    // Drifting slowly across the dining hall, toward the counter.
    const a = clock * 0.06;
    camera.position.set(Math.sin(a) * 8, 1.6, 10);
    camera.rotation.set(-0.05, Math.PI + Math.sin(a) * 0.3, 0, "YXZ");
  }
  if (phase === "scare" && scarer) {
    // A lunge from the dark into your face, with a shake.
    const t = clock - scareAt;
    const k = Math.min(1, t / 0.22);
    const kind = scarer;
    kind.root.position.set((Math.random() - 0.5) * 0.08, -FACE[scarerKind] + 0.05, -3.4 + k * 1.5);
    kind.root.rotation.set(0.1, 0, Math.sin(t * 40) * 0.08);
    poseMascot(kind, clock * 3, 0, true);
    camera.rotation.z = Math.sin(t * 60) * 0.03 * Math.max(0, 1 - t);
    if (t > 1.4) {
      scarer.root.removeFromParent();
      scarer = null;
    }
  }
  renderer.render(scene, camera);
}

// Dev server only: lets a recording script move things about and read the state.
if (import.meta.env.DEV) {
  Object.assign(window, {
    munch: {
      thief: () => thief,
      catcher: () => catcher,
      start(m: Mode, n = 0) {
        document.querySelectorAll(".ar-panel").forEach((x) => x.remove());
        start(m, n);
      },
      teleport(x: number, z: number) {
        if (thief) Object.assign(thief, { x, z });
        if (catcher) Object.assign(catcher, { x, z });
      },
      look(yaw: number) {
        camYaw = yaw;
        lastDrag = clock;
      },
      mascotTo(i: number, x: number, z: number, yaw = 0) {
        if (thief) Object.assign(thief.mascots[i]!, { x, z, yaw });
      },
      peekNow() {
        if (thief) thief.peek = 0.01;
      },
      act() {
        if (thief) {
          stepThief(thief, 1 / 60, { move: { x: 0, z: 0 }, yaw: camYaw, act: true });
          for (const ev of thief.events) reactThief(thief, ev);
        }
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
