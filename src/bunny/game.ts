import { turnToward, wrap, yawTo } from "../gods/bearing";
import { clearShot, pushOut, solidAt } from "../army/missions";
import { makeDungeon, stepDungeon, dungeonOffer, type Dungeon } from "./dungeon";
import { layoutFarm, MISSIONS, type Farm, type Thing, type WeaponId } from "./farm";

/**
 * Everything that happens on the farm, with no three.js in it, so the tests
 * play whole levels headless. `step` is the only way the game moves on; it
 * leaves `events` behind for the screen to react to.
 */

export const LEVELS = 50;
export const HOP_SPEED = 7;
export const BUNNY_R = 0.35;
/** How close counts as beside a carrot, a hole, a weapon, or the thing to steal. */
export const REACH = 1.3;
/** Within this of home, the thing is safe. */
export const HOME_R = 3;
/** Seconds in a tunnel between diving into one hole and popping out of another. */
export const TUNNEL_TIME = 1.2;
/** Every carrot eaten makes this much poop, and a bunny can hold only so much. */
export const POOP_PER_CARROT = 3;
export const MAX_POOP = 30;

export const FARMER_R = 0.5;
/** A farmer's walk on his rounds, and his hurry to look at something. */
export const WALK = 2.6;
export const LOOK = 4.5;
export const HEAR = 12;
export const CATCH = 1.2;
/** Seconds a farmer hunts round where he last saw or heard you before going back to his rounds. */
export const SEARCH_TIME = 6;
/** The farmer's eyes, and how high a bunny stands, for what hides one from the other. */
export const EYE = 1.7;
export const BUNNY_H = 0.35;
/** Seconds a hit farmer flinches, wiping his face, before carrying on. */
export const FLINCH = 0.6;
/** A thrown carrot lands this far ahead; every farmer who hears it land goes to stare at it for a while. Poop only hurts a farmer who is busy staring. */
export const THROW = 14;
export const LURE_HEAR = 30;
export const DISTRACT_TIME = 7;
export const THROW_COOL = 3;

export interface Weapon {
  name: string;
  icon: string;
  /** Poop used per shot. */
  cost: number;
  damage: number;
  /** Everyone within this of where it lands is hit; 0 hits only who it touches. */
  splash: number;
  speed: number;
  range: number;
  /** Seconds between shots. */
  rate: number;
}

export const WEAPONS: Record<WeaponId, Weapon> = {
  pistol: { name: "Poop Pistol", icon: "🔫", cost: 1, damage: 1, splash: 0, speed: 24, range: 24, rate: 0.35 },
  bazooka: { name: "Poop Bazooka", icon: "🚀", cost: 4, damage: 4, splash: 3.5, speed: 15, range: 30, rate: 1.2 },
};
/** How wide a weapon looks either side of where the camera points for a farmer to aim at. */
export const AIM_ARC = 0.7;
/** How close a poop has to pass a farmer to hit him. */
export const POOP_HIT = 0.9;

/** How hard a level is: every dial moves a little each level, from level 1 (n = 0) to level 50. */
export interface Difficulty {
  farmers: number;
  /** How fast a farmer sprints at a bunny he has seen: quicker than it, so hedges and holes are the way out. */
  speed: number;
  /** Seconds he stands surprised, once he spots you, before the sprint. */
  surprise: number;
  hp: number;
  sight: number;
  /** Seconds a farmer stays knocked out once his health is gone. */
  knockout: number;
}

export function difficulty(n: number): Difficulty {
  return {
    farmers: Math.min(4, 1 + Math.floor(n / 12)),
    speed: Math.min(8.4, 7.4 + n * 0.02),
    surprise: Math.max(0.35, 0.9 - n * 0.012),
    hp: 4 + Math.floor(n / 2),
    sight: Math.min(34, 22 + n * 0.25),
    knockout: Math.max(5, 14 - n * 0.2),
  };
}

export type FarmerMind = "patrol" | "chase" | "search" | "distracted";

export interface Bunny {
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  /** Holding the thing this level is for. */
  holding: boolean;
  /** Seconds left underground, or 0 above it. */
  under: number;
  /** The hole it will come out of. */
  exit: number;
  /** Poop in its tummy, which is what the weapons fire. */
  poop: number;
  /** The weapons found, and which is in hand. */
  arms: WeaponId[];
  held: number;
  cool: number;
  /** Seconds until another carrot can be thrown. */
  throwCool: number;
}

export interface Farmer {
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  mind: FarmerMind;
  goal: { x: number; z: number } | null;
  /** The patrol point he is walking to. */
  next: number;
  searching: number;
  hp: number;
  max: number;
  /** Seconds since knocked out, or -1 while standing. */
  down: number;
  /** Seconds left of flinching from a hit. */
  flinch: number;
  /** Seconds left standing surprised before the sprint, and staring at a thrown carrot. */
  surprise: number;
  distracted: number;
}

export interface Poop {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Metres it can still fly. */
  left: number;
  weapon: WeaponId;
}

export type GameEvent =
  | { type: "eat"; x: number; z: number }
  | { type: "stuffed" }
  | { type: "grab"; thing: Thing }
  | { type: "found"; weapon: WeaponId }
  | { type: "dive"; hole: number }
  | { type: "popup"; hole: number }
  | { type: "spotted" }
  | { type: "lost" }
  | { type: "caught"; farmer: number }
  | { type: "lever"; room: number }
  | { type: "key"; room: number }
  | { type: "gate"; room: number }
  | { type: "squeak"; room: number }
  | { type: "escaped"; hole: number }
  | { type: "shoot"; weapon: WeaponId; x: number; z: number }
  | { type: "empty" }
  | { type: "throw"; x: number; z: number; toX: number; toZ: number }
  | { type: "noticed"; farmer: number }
  | { type: "hit"; farmer: number }
  | { type: "knockout"; farmer: number }
  | { type: "wake"; farmer: number }
  | { type: "splash"; x: number; z: number; r: number }
  | { type: "level"; thing: Thing };

export interface Game {
  farm: Farm;
  /** Which level this is, from 0. */
  n: number;
  hard: Difficulty;
  thing: Thing;
  bunny: Bunny;
  farmers: Farmer[];
  poops: Poop[];
  /** The carrot thrown to distract the farmers, while it lies there. */
  lure: { x: number; z: number; left: number } | null;
  /** Indices into `farm.carrots` that have been eaten. */
  pulled: Set<number>;
  where: "farm" | "dungeon";
  /** The dungeon, while the bunny is in it. */
  cell: Dungeon | null;
  done: boolean;
  clock: number;
  events: GameEvent[];
}

export interface Input {
  move: { x: number; z: number };
  /** The action button was pressed this tick: eat, grab, dive, throw, or pull a lever. */
  act: boolean;
  /** A fire button is held, and which way the camera looks for the weapon to aim. */
  fire: boolean;
  /** Which weapon that button fires; without one, whichever is in hand. */
  use?: WeaponId;
  aimYaw: number;
  swap: boolean;
}

export const IDLE: Input = { move: { x: 0, z: 0 }, act: false, fire: false, aimYaw: Math.PI, swap: false };

export function levelThing(n: number, farm: Farm): Thing {
  return farm.things[MISSIONS[n % MISSIONS.length]!];
}

/** A level, starting with whatever weapons were found on earlier ones. */
export function newGame(n: number, farm: Farm = layoutFarm(), arms: WeaponId[] = []): Game {
  const hard = difficulty(n);
  const farmers: Farmer[] = [];
  for (let i = 0; i < hard.farmers; i++) {
    const at = Math.floor((i * farm.patrol.length) / hard.farmers);
    const p = farm.patrol[at]!;
    farmers.push({ x: p.x, z: p.z, yaw: 0, moving: false, mind: "patrol", goal: null, next: (at + 1) % farm.patrol.length, searching: 0, hp: hard.hp, max: hard.hp, down: -1, flinch: 0, surprise: 0, distracted: 0 });
  }
  return {
    farm,
    n,
    hard,
    thing: levelThing(n, farm),
    bunny: { x: farm.home.x, z: farm.home.z - 5, yaw: Math.PI, moving: false, holding: false, under: 0, exit: 0, poop: 0, arms: [...arms], held: 0, cool: 0, throwCool: 0 },
    farmers,
    poops: [],
    lure: null,
    pulled: new Set(),
    where: "farm",
    cell: null,
    done: false,
    clock: 0,
    events: [],
  };
}

export function step(g: Game, dt: number, input: Input): void {
  g.events = [];
  if (g.done) return;
  g.clock += dt;
  if (g.where === "dungeon") {
    dungeonStep(g, dt, input);
    return;
  }
  bunnyStep(g, dt, input);
  if (g.lure) {
    g.lure.left -= dt;
    if (g.lure.left <= 0) g.lure = null;
  }
  poopStep(g, dt);
  g.farmers.forEach((f, i) => farmerStep(g, f, i, dt));
}

// ---------------------------------------------------------------------------
// The bunny

export function bunnySpeed(b: Bunny, thing: Thing): number {
  return HOP_SPEED * (b.holding ? thing.heavy : 1);
}

function bunnyStep(g: Game, dt: number, input: Input): void {
  const b = g.bunny;
  const farm = g.farm;
  b.cool -= dt;
  b.throwCool -= dt;
  if (b.under > 0) {
    b.under -= dt;
    b.moving = false;
    if (b.under <= 0) {
      b.under = 0;
      const h = farm.holes[b.exit]!;
      b.x = h.x;
      b.z = h.z;
      g.events.push({ type: "popup", hole: b.exit });
    }
    return;
  }

  const len = Math.hypot(input.move.x, input.move.z);
  b.moving = len > 0.1;
  if (b.moving) {
    const s = bunnySpeed(b, g.thing) * dt;
    const p = pushOut(farm, b.x + input.move.x * s, b.z + input.move.z * s, BUNNY_R);
    b.x = p.x;
    b.z = p.z;
    if (!input.fire || !b.arms.length) b.yaw = turnToward(b.yaw, Math.atan2(input.move.x, input.move.z), 14 * dt);
  }
  if (input.swap && b.arms.length > 1) b.held = (b.held + 1) % b.arms.length;
  if (input.act) act(g, input.aimYaw);
  const use = input.use ?? b.arms[b.held];
  if (input.fire && use && b.arms.includes(use) && b.cool <= 0) {
    b.held = b.arms.indexOf(use);
    shoot(g, input.aimYaw);
  }

  // Walking over a weapon picks it up.
  for (const w of farm.weapons) {
    if (b.arms.includes(w.id) || Math.hypot(w.x - b.x, w.z - b.z) > REACH) continue;
    b.arms.push(w.id);
    b.held = b.arms.length - 1;
    g.events.push({ type: "found", weapon: w.id });
  }

  if (b.holding && Math.hypot(b.x - farm.home.x, b.z - farm.home.z) < HOME_R) {
    b.holding = false;
    g.done = true;
    g.events.push({ type: "level", thing: g.thing });
  }
}

/** What the action button would do where the bunny stands, for the button's label. */
export function offer(g: Game): "lever" | "out" | "dive" | "grab" | "eat" | "stuffed" | "throw" | null {
  if (g.where === "dungeon") return g.cell ? dungeonOffer(g.cell, REACH) : null;
  const b = g.bunny;
  if (b.under > 0) return null;
  if (holeAt(g) >= 0) return "dive";
  if (!b.holding && Math.hypot(g.thing.x - b.x, g.thing.z - b.z) < REACH + 0.4) return "grab";
  if (carrotAt(g) >= 0) return b.poop + POOP_PER_CARROT > MAX_POOP ? "stuffed" : "eat";
  return b.throwCool <= 0 ? "throw" : null;
}

function act(g: Game, aimYaw: number): void {
  const b = g.bunny;
  const what = offer(g);
  if (what === "dive") {
    const from = holeAt(g);
    b.exit = escapeHole(g, from);
    b.under = TUNNEL_TIME;
    g.events.push({ type: "dive", hole: from });
  } else if (what === "grab") {
    b.holding = true;
    g.events.push({ type: "grab", thing: g.thing });
  } else if (what === "eat") {
    const i = carrotAt(g);
    g.pulled.add(i);
    b.poop += POOP_PER_CARROT;
    const c = g.farm.carrots[i]!;
    g.events.push({ type: "eat", x: c.x, z: c.z });
    for (const f of g.farmers) hear(f, c.x, c.z);
  } else if (what === "stuffed") g.events.push({ type: "stuffed" });
  else if (what === "throw") throwCarrot(g, aimYaw);
}

/** Throw a carrot ahead: every farmer near where it lands, and not already after you, goes to stare at it. */
function throwCarrot(g: Game, aimYaw: number): void {
  const b = g.bunny;
  const h = g.farm.halfW - 1;
  const x = Math.max(-h, Math.min(h, b.x + Math.sin(aimYaw) * THROW));
  const z = Math.max(-h, Math.min(h, b.z + Math.cos(aimYaw) * THROW));
  b.throwCool = THROW_COOL;
  g.lure = { x, z, left: DISTRACT_TIME };
  g.events.push({ type: "throw", x: b.x, z: b.z, toX: x, toZ: z });
  for (const f of g.farmers) {
    if (f.down >= 0 || f.mind === "chase" || Math.hypot(f.x - x, f.z - z) > LURE_HEAR) continue;
    f.mind = "distracted";
    f.distracted = DISTRACT_TIME;
    f.goal = { x, z };
  }
}

function holeAt(g: Game): number {
  const b = g.bunny;
  return g.farm.holes.findIndex((h) => Math.hypot(h.x - b.x, h.z - b.z) < REACH);
}

function carrotAt(g: Game): number {
  const b = g.bunny;
  let best = -1;
  let bestD = REACH;
  g.farm.carrots.forEach((c, i) => {
    if (g.pulled.has(i)) return;
    const d = Math.hypot(c.x - b.x, c.z - b.z);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/** The hole furthest from every farmer still standing, other than the one you went down. */
export function escapeHole(g: Game, not: number): number {
  const up = g.farmers.filter((f) => f.down < 0);
  let best = -1;
  let bestD = -1;
  g.farm.holes.forEach((h, i) => {
    if (i === not) return;
    const d = up.length ? Math.min(...up.map((f) => Math.hypot(f.x - h.x, f.z - h.z))) : 0;
    if (d > bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

// ---------------------------------------------------------------------------
// Shooting poop

/** Fire whatever is in hand at the nearest farmer in front of the camera, or straight ahead if there is none. */
function shoot(g: Game, aimYaw: number): void {
  const b = g.bunny;
  const id = b.arms[b.held]!;
  const w = WEAPONS[id];
  b.cool = w.rate;
  if (b.poop < w.cost) {
    g.events.push({ type: "empty" });
    return;
  }
  let yaw = aimYaw;
  let best = w.range;
  for (const f of g.farmers) {
    if (f.down >= 0) continue;
    const d = Math.hypot(f.x - b.x, f.z - b.z);
    const to = yawTo(b.x, b.z, f.x, f.z);
    if (d < best && Math.abs(wrap(to - aimYaw)) < AIM_ARC && clearShot(g.farm, b.x, b.z, f.x, f.z, 0.6)) {
      best = d;
      yaw = to;
    }
  }
  b.yaw = yaw;
  b.poop -= w.cost;
  g.poops.push({ x: b.x + Math.sin(yaw) * 0.4, z: b.z + Math.cos(yaw) * 0.4, vx: Math.sin(yaw) * w.speed, vz: Math.cos(yaw) * w.speed, left: w.range, weapon: id });
  g.events.push({ type: "shoot", weapon: id, x: b.x, z: b.z });
}

function poopStep(g: Game, dt: number): void {
  for (const p of g.poops) {
    const len = Math.hypot(p.vx, p.vz) * dt;
    const steps = Math.ceil(len / 0.3);
    for (let s = 0; s < steps && p.left > 0; s++) {
      p.x += (p.vx * dt) / steps;
      p.z += (p.vz * dt) / steps;
      p.left -= len / steps;
      const hit = g.farmers.findIndex((f) => f.down < 0 && Math.hypot(f.x - p.x, f.z - p.z) < POOP_HIT);
      const blocked = p.left <= 0 || solidAt(g.farm, p.x, p.z, 0.6) || Math.abs(p.x) > g.farm.halfW || Math.abs(p.z) > g.farm.halfL;
      if (hit < 0 && !blocked) continue;
      p.left = 0;
      const w = WEAPONS[p.weapon];
      if (w.splash > 0) {
        g.events.push({ type: "splash", x: p.x, z: p.z, r: w.splash });
        g.farmers.forEach((f, i) => {
          if (Math.hypot(f.x - p.x, f.z - p.z) < w.splash + FARMER_R) harm(g, i, w.damage);
        });
      } else if (hit >= 0) harm(g, hit, w.damage);
      else g.events.push({ type: "splash", x: p.x, z: p.z, r: 0 });
    }
  }
  g.poops = g.poops.filter((p) => p.left > 0);
}

/**
 * Poop only hurts a farmer busy staring at a thrown carrot: he flinches, and
 * keeps staring. One who is not distracted takes no harm, turns round, and
 * comes for you.
 */
export function harm(g: Game, i: number, amount: number): void {
  const f = g.farmers[i]!;
  if (f.down >= 0) return;
  if (f.mind !== "distracted") {
    g.events.push({ type: "noticed", farmer: i });
    spot(g, f);
    return;
  }
  f.hp = Math.max(0, f.hp - amount);
  f.flinch = FLINCH;
  f.moving = false;
  if (f.hp > 0) {
    g.events.push({ type: "hit", farmer: i });
    return;
  }
  f.down = 0;
  f.mind = "patrol";
  f.goal = null;
  f.distracted = 0;
  g.events.push({ type: "knockout", farmer: i });
}

// ---------------------------------------------------------------------------
// The farmers

/** A farmer staring at a carrot only notices a bunny this close. */
export const NOTICE = 3;

/** A farmer sees a bunny above ground, near enough, with nothing tall between them. */
export function sees(g: Game, f: Farmer = g.farmers[0]!): boolean {
  const b = g.bunny;
  if (b.under > 0 || g.where !== "farm" || f.down >= 0) return false;
  const d = Math.hypot(b.x - f.x, b.z - f.z);
  if (d > (f.mind === "distracted" ? NOTICE : g.hard.sight)) return false;
  return clearShot(g.farm, f.x, f.z, b.x, b.z, BUNNY_H, EYE);
}

/** He has seen you: a moment of surprise, then the sprint. */
function spot(g: Game, f: Farmer): void {
  const b = g.bunny;
  if (f.mind !== "chase") {
    g.events.push({ type: "spotted" });
    f.surprise = g.hard.surprise;
  }
  f.mind = "chase";
  f.distracted = 0;
  f.goal = { x: b.x, z: b.z };
  f.searching = 0;
}

function hear(f: Farmer, x: number, z: number): void {
  if (f.mind === "chase" || f.mind === "distracted" || f.down >= 0 || Math.hypot(x - f.x, z - f.z) > HEAR) return;
  f.mind = "search";
  f.goal = { x, z };
  f.searching = 0;
}

function farmerStep(g: Game, f: Farmer, i: number, dt: number): void {
  const b = g.bunny;
  const farm = g.farm;
  f.moving = false;
  if (f.down >= 0) {
    f.down += dt;
    if (f.down > g.hard.knockout) {
      f.down = -1;
      f.hp = f.max;
      g.events.push({ type: "wake", farmer: i });
    }
    return;
  }
  if (f.flinch > 0) {
    f.flinch -= dt;
    return;
  }
  if (sees(g, f)) spot(g, f);
  else if (f.mind === "chase") {
    // Lost you: he goes to where he last saw you and looks about.
    f.mind = "search";
    f.searching = 0;
    g.events.push({ type: "lost" });
  }
  if (f.mind === "distracted") {
    f.distracted -= dt;
    if (f.distracted <= 0) {
      f.mind = "patrol";
      f.goal = null;
    }
  }
  if (f.mind === "search") {
    f.searching += dt;
    if (f.searching > SEARCH_TIME) {
      f.mind = "patrol";
      f.goal = null;
    }
  }
  if (f.mind === "patrol") {
    const wp = farm.patrol[f.next]!;
    if (Math.hypot(wp.x - f.x, wp.z - f.z) < 1.5) f.next = (f.next + 1) % farm.patrol.length;
    f.goal = farm.patrol[f.next]!;
  }

  const goal = f.goal;
  if (f.mind === "chase" && f.surprise > 0) {
    f.surprise -= dt;
    f.yaw = turnToward(f.yaw, yawTo(f.x, f.z, b.x, b.z), 10 * dt);
  } else if (goal) {
    const d = Math.hypot(goal.x - f.x, goal.z - f.z);
    const speed = f.mind === "chase" ? g.hard.speed : f.mind === "patrol" ? WALK : LOOK;
    // A distracted farmer stops a stride short of the carrot and stares at it.
    const stop = f.mind === "distracted" ? 1.5 : 0.3;
    if (d > stop) walk(g, f, yawTo(f.x, f.z, goal.x, goal.z), Math.min(d - stop, speed * dt));
    else if (f.mind === "search") f.yaw += dt * 1.5;
    else if (f.mind === "distracted") f.yaw = turnToward(f.yaw, yawTo(f.x, f.z, goal.x, goal.z), 4 * dt);
  }

  if (b.under <= 0 && g.where === "farm" && Math.hypot(b.x - f.x, b.z - f.z) < CATCH) caught(g, i);
}

/** A stride toward a heading, edging round a fence or a hedge that is in the way. */
function walk(g: Game, f: Farmer, yaw: number, len: number): void {
  for (const turn of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
    const a = yaw + turn;
    const q = pushOut(g.farm, f.x + Math.sin(a) * len, f.z + Math.cos(a) * len, FARMER_R);
    if (Math.hypot(q.x - f.x, q.z - f.z) > len * 0.5) {
      f.x = q.x;
      f.z = q.z;
      f.yaw = turnToward(f.yaw, a, 0.35);
      f.moving = true;
      return;
    }
  }
}

/** "Get off my lawn!" Into the dungeon, and the thing goes back where it was. */
function caught(g: Game, i: number): void {
  const b = g.bunny;
  g.events.push({ type: "caught", farmer: i });
  b.holding = false;
  b.moving = false;
  g.poops = [];
  g.where = "dungeon";
  g.cell = makeDungeon(g.n);
  for (const f of g.farmers) {
    f.mind = "patrol";
    f.goal = null;
  }
}

function dungeonStep(g: Game, dt: number, input: Input): void {
  const d = g.cell!;
  for (const ev of stepDungeon(d, dt, input.move, input.act, HOP_SPEED, REACH)) {
    if (ev.type !== "out") {
      g.events.push(ev);
      continue;
    }
    // Out of the way-out hole, and up out of whichever burrow is furthest from the farmers.
    const b = g.bunny;
    const hole = escapeHole(g, -1);
    const h = g.farm.holes[hole]!;
    b.x = h.x;
    b.z = h.z;
    g.where = "farm";
    g.cell = null;
    g.events.push({ type: "escaped", hole });
    return;
  }
}
