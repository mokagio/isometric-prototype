import { BUILDINGS, canAfford, centreOf, emptyStock, footprint, gapTo, garrison, loot, pay, village, type Building, type BuildingKind, type Cost, type Stock } from "./buildings";
import { hash, Land, MATERIALS, NODES, REGION, siteAt, SITE_R, WATER, type Material, type NodeKind, type Site } from "./world";

/**
 * Everything that happens in Block Tribes, with no three.js in it: the hero
 * gathering and fighting, villagers fetching and carrying, soldiers following
 * orders, the villages' guards defending their homes, towers, and arrows.
 * `main.ts` turns the controls into an `Input`, draws the state, and reacts to
 * the events each tick leaves behind.
 */
export type Mode = "survival" | "creative";
export type Order = "follow" | "hold" | "charge";
export type UnitKind = "villager" | "sword" | "archer" | "knight";
export type SoldierKind = Exclude<UnitKind, "villager">;

export interface UnitDef {
  name: string;
  icon: string;
  cost: Cost;
  hearts: number;
  damage: number;
  /** How close it has to be to land a blow, or how far it shoots. */
  reach: number;
  speed: number;
  /** Seconds between blows or arrows. */
  every: number;
  ranged?: boolean;
  /** A building that must stand before the barracks can train it. */
  needs?: BuildingKind;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  villager: { name: "Villager", icon: "🧑‍🌾", cost: {}, hearts: 2, damage: 0, reach: 1, speed: 3.4, every: 1 },
  sword: { name: "Swordsman", icon: "🗡️", cost: { food: 3, iron: 1 }, hearts: 4, damage: 1, reach: 1.5, speed: 4.3, every: 0.9 },
  archer: { name: "Archer", icon: "🏹", cost: { food: 3, wood: 2 }, hearts: 3, damage: 1, reach: 11, speed: 4.1, every: 1.6, ranged: true },
  knight: { name: "Knight", icon: "🛡️", cost: { food: 4, iron: 3, gold: 1 }, hearts: 7, damage: 2, reach: 1.6, speed: 4.7, every: 1, needs: "forge" },
};
export const SOLDIERS: readonly SoldierKind[] = ["sword", "archer", "knight"];

export const HERO_SPEED = 5.6;
export const HERO_HEARTS = 10;
export const HERO_REACH = 1.9;
/** Seconds between the hero's swings, whether at a tree or a soldier. */
export const SWING = 0.42;
/** Blows a villager lands on a node before carrying the load home. */
export const LOAD = 3;
/** How far from the hall villagers go looking for something to gather. */
export const WORK_R = 40;
/** Seconds for a farm to grow one food. */
export const FARM_TIME = 8;
/** Seconds before a used-up tree, rock or bush grows back. */
export const REGROW = 240;
/** Each barracks can keep this many soldiers. */
export const PER_BARRACKS = 6;
/** Villages within this far of the hero are awake: built, guarded and fighting. */
export const AWAKE = 150;
/** Guards come for anyone this near them... */
export const AGGRO = 13;
/** ...but never chase further than this from their hall. */
export const LEASH = 30;
export const TOWER_RANGE = 15;
export const TOWER_EVERY = 1.6;
/** How far your soldiers look for a fight while following you, holding, or charging. */
export const SENSE: Record<Order, number> = { follow: 9, hold: 11, charge: 40 };
export const ARROW_SPEED = 20;
/** A village sends out its first raid this long after waking, give or take, and then one every so often. */
export const RAID_FIRST = 15;
export const RAID_EVERY: [number, number] = [50, 80];
/** How far a raid will march to a rival village. */
export const RAID_RANGE = 220;
/** Seconds after being hurt before the hero's hearts start coming back, and then one heart every so often. */
export const HEAL_WAIT = 5;
export const HEAL_EVERY = 4;
export const RESPAWN = 3;
/** In creative mode there is this much of everything, always. */
export const PLENTY = 9999;

export interface Hero {
  x: number;
  z: number;
  yaw: number;
  hp: number;
  max: number;
  cool: number;
  /** Seconds since last hurt. */
  calm: number;
  heal: number;
  /** Counting down to coming back at the hall, when knocked out. */
  down: number;
  swing: number;
}

export interface Unit {
  id: number;
  kind: UnitKind;
  /** The side it fights for: "you", or a tribe's home village id. */
  owner: string;
  /** The village a guard guards, or a raider set out from. */
  base?: string;
  /** The village a raider is marching on. */
  raid?: string;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  max: number;
  cool: number;
  moving: boolean;
  /** Seconds left flashing from a blow. */
  hurt: number;
  /** Seconds left in the swing or draw animation. */
  swing: number;
  /** Where a guard stands when there's nobody to fight. */
  post: { x: number; z: number };
  // Villagers only.
  house?: number;
  phase?: "seek" | "go" | "work" | "home" | "rest";
  job?: { i: number; j: number; mat: Material } | null;
  carry?: number;
  wait?: number;
}

export type Target = { t: "hero" } | { t: "unit"; id: number } | { t: "building"; id: number };

export interface Arrow {
  id: number;
  x: number;
  y: number;
  z: number;
  target: Target;
  owner: string;
  damage: number;
  life: number;
}

export type GameEvent =
  | { e: "gather"; mat: Material; x: number; z: number; by: "hero" | "villager" }
  | { e: "nodeGone"; x: number; z: number }
  | { e: "nodeBack"; x: number; z: number }
  | { e: "hit"; x: number; z: number; owner: string }
  | { e: "swing"; x: number; z: number }
  | { e: "kill"; x: number; z: number; owner: string; kind: UnitKind }
  | { e: "wreck"; x: number; z: number; kind: BuildingKind; owner: string }
  | { e: "beat"; site: Site; loot: Partial<Stock> }
  | { e: "conquer"; site: Site; by: Site }
  | { e: "raid"; from: Site; to: Site }
  | { e: "heroHurt" }
  | { e: "heroDown" }
  | { e: "heroUp" }
  | { e: "deposit"; mat: Material; n: number }
  | { e: "arrow" }
  | { e: "wake"; site: Site };

export interface Game {
  mode: Mode;
  seed: number;
  land: Land;
  stock: Stock;
  hero: Hero;
  buildings: Building[];
  units: Unit[];
  arrows: Arrow[];
  /** Villages you have beaten, by site id: yours now. */
  beaten: Set<string>;
  /** Villages a tribe has conquered from another, by site id: who rules each now. */
  rulers: Map<string, string>;
  /** Seconds until each awake village next sends out a raid. */
  raidClock: Map<string, number>;
  /** Villages awake now, by site id. */
  awake: Map<string, Site>;
  /** Nodes used up or built over: the time each grows back. */
  cleared: Map<number, number>;
  /** Blows taken by nodes not yet used up. */
  dents: Map<number, number>;
  order: Order;
  holdAt: { x: number; z: number };
  time: number;
  farmClock: number;
  towerClock: Map<number, number>;
  nextId: number;
  /** Bumped whenever a building comes or goes, so the screen and the walkers' maps know to redraw. */
  builtVersion: number;
  /** Bumped whenever a node is used up or grows back. */
  nodeVersion: number;
  occupied: Map<number, number>;
  occupiedVersion: number;
  flows: Map<string, Flow>;
}

export function cellKey(i: number, j: number): number {
  return (i + 32768) * 65536 + (j + 32768);
}

export function newGame(mode: Mode, seed: number): Game {
  const g: Game = {
    mode,
    seed,
    land: new Land(seed),
    stock: mode === "creative" ? plenty() : { ...emptyStock(), food: 6 },
    hero: { x: 0.5, z: 5.5, yaw: 0, hp: HERO_HEARTS, max: HERO_HEARTS, cool: 0, calm: 99, heal: 0, down: 0, swing: 0 },
    buildings: [],
    units: [],
    arrows: [],
    beaten: new Set(),
    rulers: new Map(),
    raidClock: new Map(),
    awake: new Map(),
    cleared: new Map(),
    dents: new Map(),
    order: "follow",
    holdAt: { x: 0, z: 0 },
    time: 0,
    farmClock: 0,
    towerClock: new Map(),
    nextId: 1,
    builtVersion: 0,
    nodeVersion: 0,
    occupied: new Map(),
    occupiedVersion: -1,
    flows: new Map(),
  };
  g.buildings.push({ id: g.nextId++, kind: "hall", i: -2, j: -2, owner: "you", hp: BUILDINGS.hall.hp });
  g.builtVersion++;
  return g;
}

function plenty(): Stock {
  return { wood: PLENTY, stone: PLENTY, food: PLENTY, iron: PLENTY, gold: PLENTY };
}

export function hall(g: Game): Building {
  return g.buildings.find((b) => b.kind === "hall" && b.owner === "you")!;
}

// ---------------------------------------------------------------------------
// The ground underfoot

function occupancy(g: Game): Map<number, number> {
  if (g.occupiedVersion !== g.builtVersion) {
    g.occupied.clear();
    for (const b of g.buildings) {
      const f = footprint(b);
      for (let j = f.j0; j <= f.j1; j++) for (let i = f.i0; i <= f.i1; i++) g.occupied.set(cellKey(i, j), b.id);
    }
    g.occupiedVersion = g.builtVersion;
    g.flows.clear();
  }
  return g.occupied;
}

export function buildingAt(g: Game, i: number, j: number): Building | null {
  const id = occupancy(g).get(cellKey(i, j));
  return id === undefined ? null : (g.buildings.find((b) => b.id === id) ?? null);
}

/** What grows on a column now: the land's node, unless it's been used up or built over. */
export function liveNode(g: Game, i: number, j: number): NodeKind | null {
  const n = g.land.node(i, j);
  if (!n) return null;
  const until = g.cleared.get(cellKey(i, j));
  return until !== undefined && until > g.time ? null : n;
}

export function heightAt(g: Game, x: number, z: number): number {
  return g.land.height(Math.floor(x), Math.floor(z));
}

/** Whether a column can be stood on at all: not sea, no node, no building but a farm. */
export function open(g: Game, i: number, j: number): boolean {
  if (g.land.height(i, j) < WATER) return false;
  if (liveNode(g, i, j)) return false;
  const b = buildingAt(g, i, j);
  return !b || !!BUILDINGS[b.kind].walkable;
}

/** How much slower anyone goes climbing up a face more than one block high: nothing is too steep to climb, so nobody is ever stuck in a hollow. */
export const CLIMB = 0.4;

/** Move a body of radius `r` by (dx, dz), sliding along whatever stops it. */
export function slide(g: Game, x: number, z: number, dx: number, dz: number, r: number): { x: number; z: number; moved: boolean } {
  const h = heightAt(g, x, z);
  if (g.land.height(Math.floor(x + dx), Math.floor(z + dz)) - h > 1) {
    dx *= CLIMB;
    dz *= CLIMB;
  }
  const fits = (px: number, pz: number): boolean => {
    for (const [ox, oz] of [
      [0, 0],
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ] as const) {
      const i = Math.floor(px + ox);
      const j = Math.floor(pz + oz);
      if (i === Math.floor(x) && j === Math.floor(z)) continue;
      if (!open(g, i, j)) return false;
    }
    return true;
  };
  if (fits(x + dx, z + dz)) return { x: x + dx, z: z + dz, moved: true };
  if (dx && fits(x + dx, z)) return { x: x + dx, z, moved: true };
  if (dz && fits(x, z + dz)) return { x, z: z + dz, moved: true };
  return { x, z, moved: false };
}

// ---------------------------------------------------------------------------
// Finding the way: a breadth-first map, over a window round the goal, of steps to it.

export interface Flow {
  i0: number;
  j0: number;
  size: number;
  steps: Int16Array;
}

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** Steps to any of `goals`, for every column within `radius` of the first of them; -1 where it can't be reached. */
export function flowTo(g: Game, goals: Array<{ i: number; j: number }>, radius: number): Flow {
  occupancy(g);
  const size = radius * 2 + 1;
  const i0 = goals[0]!.i - radius;
  const j0 = goals[0]!.j - radius;
  const steps = new Int16Array(size * size).fill(-1);
  const queue: number[] = [];
  for (const c of goals) {
    const a = c.i - i0;
    const b = c.j - j0;
    if (a < 0 || b < 0 || a >= size || b >= size || !open(g, c.i, c.j)) continue;
    if (steps[a + b * size] !== -1) continue;
    steps[a + b * size] = 0;
    queue.push(a + b * size);
  }
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q]!;
    const a = k % size;
    const b = (k - a) / size;
    for (const [da, db] of NEIGHBOURS) {
      const na = a + da;
      const nb = b + db;
      if (na < 0 || nb < 0 || na >= size || nb >= size) continue;
      const nk = na + nb * size;
      if (steps[nk] !== -1) continue;
      if (!open(g, na + i0, nb + j0)) continue;
      steps[nk] = steps[k]! + 1;
      queue.push(nk);
    }
  }
  return { i0, j0, size, steps };
}

function stepsAt(f: Flow, i: number, j: number): number {
  const a = i - f.i0;
  const b = j - f.j0;
  if (a < 0 || b < 0 || a >= f.size || b >= f.size) return -1;
  return f.steps[a + b * f.size]!;
}

/** The middle of the neighbouring column fewest steps from the goal, or null off the map or already there. */
export function nextOnFlow(f: Flow, x: number, z: number): { x: number; z: number } | null {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const here = stepsAt(f, i, j);
  if (here <= 0) return null;
  let best: { x: number; z: number } | null = null;
  let bestD = here;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      if (di && dj && (stepsAt(f, i + di, j) < 0 || stepsAt(f, i, j + dj) < 0)) continue;
      const d = stepsAt(f, i + di, j + dj);
      if (d < 0 || d >= bestD) continue;
      bestD = d;
      best = { x: i + di + 0.5, z: j + dj + 0.5 };
    }
  }
  return best;
}

function cachedFlow(g: Game, key: string, goals: () => Array<{ i: number; j: number }>, radius: number): Flow {
  occupancy(g);
  let f = g.flows.get(key);
  if (!f) {
    if (g.flows.size > 40) g.flows.clear();
    f = flowTo(g, goals(), radius);
    g.flows.set(key, f);
  }
  return f;
}

/** The windows a map of steps can cover, nearest first: a goal further off than the last is walked toward through waypoints. */
const ROUTE_REACH = [52, 100, 148] as const;
/** How far ahead a waypoint is on a march past the furthest window, and the grid it snaps to so a whole army shares one map. */
const WAYPOINT_AHEAD = 120;
const WAYPOINT_GRID = 16;

/**
 * The way round whatever stands between a walker and a goal: a map of steps
 * back from the goal, over a window just big enough to reach the walker. Mapping
 * back from the goal is what keeps a march out of hollows it couldn't climb
 * out of again. Past the biggest window, the map is of a waypoint on the way.
 */
function routeTo(g: Game, from: { x: number; z: number }, to: { x: number; z: number }, key: string, goals: () => Array<{ i: number; j: number }>): Flow | null {
  const d = dist(from, to);
  const reach = ROUTE_REACH.find((r) => d < r - 4);
  if (reach) return cachedFlow(g, `${key}:${reach}`, goals, reach);
  const k = WAYPOINT_AHEAD / d;
  const wx = Math.round((from.x + (to.x - from.x) * k) / WAYPOINT_GRID) * WAYPOINT_GRID;
  const wz = Math.round((from.z + (to.z - from.z) * k) / WAYPOINT_GRID) * WAYPOINT_GRID;
  for (let r = 0; r <= 6; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r || !open(g, wx + dx, wz + dz)) continue;
        const i = wx + dx;
        const j = wz + dz;
        return cachedFlow(g, `w${i},${j}`, () => [{ i, j }], ROUTE_REACH[2]);
      }
    }
  }
  return null;
}

/** The columns round a building's edge, where someone stands to reach it. */
export function around(b: Building): Array<{ i: number; j: number }> {
  const f = footprint(b);
  const out: Array<{ i: number; j: number }> = [];
  const mid = centreOf(b);
  out.push({ i: Math.floor(mid.x), j: f.j1 + 1 });
  for (let i = f.i0 - 1; i <= f.i1 + 1; i++) out.push({ i, j: f.j0 - 1 }, { i, j: f.j1 + 1 });
  for (let j = f.j0; j <= f.j1; j++) out.push({ i: f.i0 - 1, j }, { i: f.i1 + 1, j });
  return out;
}

function ring8(i: number, j: number): Array<{ i: number; j: number }> {
  const out: Array<{ i: number; j: number }> = [];
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (di || dj) out.push({ i: i + di, j: j + dj });
  return out;
}

/** Walk a unit toward a point at `speed`, following `flow` when there's one and it knows the way, straight there otherwise. */
function walk(g: Game, u: { x: number; z: number; yaw: number; moving: boolean }, to: { x: number; z: number }, speed: number, dt: number, flow: Flow | null): void {
  const way = (flow && nextOnFlow(flow, u.x, u.z)) ?? to;
  const dx = way.x - u.x;
  const dz = way.z - u.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return;
  const want = Math.atan2(dx, dz);
  u.yaw = turn(u.yaw, want, 10 * dt);
  const step = Math.min(speed * dt, len);
  let moved = slide(g, u.x, u.z, (dx / len) * step, (dz / len) * step, 0.3);
  if (!moved.moved) {
    // Stuck on a corner: try a little to either side.
    for (const off of [0.8, -0.8, 1.6, -1.6]) {
      const a = want + off;
      moved = slide(g, u.x, u.z, Math.sin(a) * step, Math.cos(a) * step, 0.3);
      if (moved.moved) break;
    }
  }
  u.x = moved.x;
  u.z = moved.z;
  u.moving = moved.moved;
}

function turn(from: number, to: number, step: number): number {
  let d = to - from;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) <= step ? to : from + Math.sign(d) * step;
}

// ---------------------------------------------------------------------------
// Building

export interface Placement {
  ok: boolean;
  i: number;
  j: number;
  /** Where its floor sits: the highest column under it. */
  y: number;
  why: string | null;
}

export function placement(g: Game, kind: BuildingKind, i: number, j: number): Placement {
  const def = BUILDINGS[kind];
  let lo = Infinity;
  let hi = -Infinity;
  let why: string | null = null;
  const hx = Math.floor(g.hero.x);
  const hz = Math.floor(g.hero.z);
  for (let jj = j; jj < j + def.d; jj++) {
    for (let ii = i; ii < i + def.w; ii++) {
      const h = g.land.height(ii, jj);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
      if (h < WATER) why ??= "Not on the water!";
      if (buildingAt(g, ii, jj)) why ??= "Something's built there already";
      if (ii === hx && jj === hz) why ??= "You're standing in the way";
    }
  }
  if (hi - lo > 2) why ??= "Too bumpy — find flatter ground";
  const mid = { x: i + def.w / 2, z: j + def.d / 2 };
  const { rx, rz } = { rx: Math.floor(mid.x / REGION), rz: Math.floor(mid.z / REGION) };
  for (let dz = -1; dz <= 1 && !why; dz++) {
    for (let dx = -1; dx <= 1 && !why; dx++) {
      const s = siteAt(g.seed, rx + dx, rz + dz);
      if (!s || Math.hypot(mid.x - s.x, mid.z - s.z) >= SITE_R + 4) continue;
      // A village you've beaten is your land to build on.
      const side = ruler(g, s.id);
      if (side !== "you") why = `That's the ${(siteById(g, side) ?? s).name} tribe's land`;
    }
  }
  if (!why && g.mode === "survival" && !canAfford(g.stock, def.cost)) why = "Not enough materials";
  return { ok: !why, i, j, y: hi, why };
}

/** Put a building down, if it can go there; true if it did. Two villagers move into a new house. */
export function build(g: Game, kind: BuildingKind, i: number, j: number): boolean {
  const p = placement(g, kind, i, j);
  if (!p.ok) return false;
  const def = BUILDINGS[kind];
  if (g.mode === "survival") g.stock = pay(g.stock, def.cost);
  const b: Building = { id: g.nextId++, kind, i, j, owner: "you", hp: def.hp };
  g.buildings.push(b);
  for (let jj = j; jj < j + def.d; jj++) for (let ii = i; ii < i + def.w; ii++) if (g.land.node(ii, jj)) g.cleared.set(cellKey(ii, jj), Infinity);
  g.builtVersion++;
  g.nodeVersion++;
  if (kind === "house") for (let k = 0; k < 2; k++) spawnNear(g, "villager", "you", b, b.id);
  return true;
}

/** Knock one of your own buildings down, for half what it cost; its villagers move out. Never the hall. */
export function knockDown(g: Game, id: number): boolean {
  const b = g.buildings.find((x) => x.id === id);
  if (!b || b.owner !== "you" || b.kind === "hall") return false;
  g.buildings = g.buildings.filter((x) => x !== b);
  if (g.mode === "survival") {
    for (const m of MATERIALS) g.stock[m] += Math.floor((BUILDINGS[b.kind].cost[m] ?? 0) / 2);
  }
  g.units = g.units.filter((u) => u.house !== b.id);
  const f = footprint(b);
  for (let j = f.j0; j <= f.j1; j++) for (let i = f.i0; i <= f.i1; i++) if (g.cleared.get(cellKey(i, j)) === Infinity) g.cleared.set(cellKey(i, j), g.time + REGROW);
  g.builtVersion++;
  return true;
}

export function armySize(g: Game): number {
  return g.units.filter((u) => u.owner === "you" && u.kind !== "villager").length;
}

export function armyCap(g: Game): number {
  return g.buildings.filter((b) => b.owner === "you" && b.kind === "barracks").length * PER_BARRACKS;
}

/** Why the barracks can't train one of these right now, or null if it can. */
export function trainBlocked(g: Game, kind: SoldierKind): string | null {
  const def = UNITS[kind];
  if (def.needs && !g.buildings.some((b) => b.owner === "you" && b.kind === def.needs)) return `Build a ${BUILDINGS[def.needs].name} first`;
  if (armySize(g) >= armyCap(g)) return "The barracks are full — build another";
  if (g.mode === "survival" && !canAfford(g.stock, def.cost)) return "Not enough materials";
  return null;
}

export function train(g: Game, kind: SoldierKind): Unit | null {
  if (trainBlocked(g, kind)) return null;
  if (g.mode === "survival") g.stock = pay(g.stock, UNITS[kind].cost);
  const near = g.buildings
    .filter((b) => b.owner === "you" && b.kind === "barracks")
    .sort((a, b) => dist(centreOf(a), g.hero) - dist(centreOf(b), g.hero))[0]!;
  return spawnNear(g, kind, "you", near);
}

function dist(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** How many hearts your soldiers get: more with a castle. */
export function soldierHearts(g: Game, kind: UnitKind, owner: string, site?: Site): number {
  if (owner !== "you") return kind === "villager" ? UNITS.villager.hearts : garrison(site?.ring ?? 1).hearts + (kind === "archer" ? -1 : 0);
  const castle = kind !== "villager" && g.buildings.some((b) => b.owner === "you" && b.kind === "castle");
  return UNITS[kind].hearts + (castle ? 2 : 0);
}

function spawnNear(g: Game, kind: UnitKind, owner: string, b: Building, house?: number, site?: Site): Unit {
  const spots = around(b).filter((c) => open(g, c.i, c.j));
  const c = spots[(g.nextId * 7) % Math.max(1, spots.length)] ?? { i: Math.floor(centreOf(b).x), j: footprint(b).j1 + 1 };
  const hp = soldierHearts(g, kind, owner, site);
  const u: Unit = {
    id: g.nextId++,
    kind,
    owner,
    x: c.i + 0.5,
    z: c.j + 0.5,
    yaw: 0,
    hp,
    max: hp,
    cool: 0,
    moving: false,
    hurt: 0,
    swing: 0,
    post: { x: c.i + 0.5, z: c.j + 0.5 },
  };
  if (kind === "villager") Object.assign(u, { house, phase: "seek", job: null, carry: 0, wait: 0 });
  g.units.push(u);
  return u;
}

export function setOrder(g: Game, o: Order): void {
  g.order = o;
  g.holdAt = { x: g.hero.x, z: g.hero.z };
}

// ---------------------------------------------------------------------------
// The villages

/** Who rules a village now: you if you beat it, the tribe that conquered it, or the village itself. */
export function ruler(g: Game, id: string): string {
  if (id === "you") return "you";
  return g.beaten.has(id) ? "you" : (g.rulers.get(id) ?? id);
}

/** The side a building fights for. */
export function sideOf(g: Game, b: Building): string {
  return b.owner === "you" ? "you" : ruler(g, b.owner);
}

/** A village from its id, awake or not. */
export function siteById(g: Game, id: string): Site | null {
  const awake = g.awake.get(id);
  if (awake) return awake;
  const [rx, rz] = id.split(",").map(Number);
  return Number.isInteger(rx) && Number.isInteger(rz) ? siteAt(g.seed, rx!, rz!) : null;
}

function garrisonAt(g: Game, s: Site, side: string, share: number): void {
  const hallB = g.buildings.find((b) => b.owner === s.id && b.kind === "hall");
  if (!hallB) return;
  const gar = garrison(s.ring);
  const n = Math.max(1, Math.round((gar.soldiers + gar.archers) * share));
  const archers = Math.round((gar.archers / (gar.soldiers + gar.archers)) * n);
  for (let k = 0; k < n; k++) {
    const u = spawnNear(g, k < n - archers ? "sword" : "archer", side, hallB, undefined, siteById(g, side) ?? s);
    u.base = s.id;
    const a = (k / n) * Math.PI * 2;
    u.post = { x: s.x + Math.cos(a) * 6, z: s.z + Math.sin(a) * 6 };
  }
}

/** Wake the villages near the hero and let the far ones sleep, forgetting their guards. */
function wakeVillages(g: Game, events: GameEvent[]): void {
  if (g.mode === "creative") return;
  const { hero } = g;
  const rx0 = Math.floor((hero.x - AWAKE) / REGION);
  const rx1 = Math.floor((hero.x + AWAKE) / REGION);
  const rz0 = Math.floor((hero.z - AWAKE) / REGION);
  const rz1 = Math.floor((hero.z + AWAKE) / REGION);
  const near = new Set<string>();
  for (let rz = rz0; rz <= rz1; rz++) {
    for (let rx = rx0; rx <= rx1; rx++) {
      const s = siteAt(g.seed, rx, rz);
      if (!s || Math.hypot(s.x - hero.x, s.z - hero.z) > AWAKE) continue;
      near.add(s.id);
      if (g.awake.has(s.id)) continue;
      g.awake.set(s.id, s);
      for (const v of village(g.seed, s)) g.buildings.push({ id: g.nextId++, ...v, owner: s.id, hp: villageHp(v.kind, s) });
      g.builtVersion++;
      const side = ruler(g, s.id);
      // Your villages keep no guards; a conquered one keeps a few of its conquerors.
      if (side !== "you") garrisonAt(g, s, side, side === s.id ? 1 : 0.5);
      g.raidClock.set(s.id, RAID_FIRST + hash(g.seed, s.rx, s.rz, 51) * 20);
      events.push({ e: "wake", site: s });
    }
  }
  for (const [id] of g.awake) {
    if (near.has(id)) continue;
    const s = g.awake.get(id)!;
    if (Math.hypot(s.x - hero.x, s.z - hero.z) < AWAKE + 60) continue;
    g.awake.delete(id);
    g.raidClock.delete(id);
    g.buildings = g.buildings.filter((b) => b.owner !== id);
    g.units = g.units.filter((u) => u.base !== id);
    g.builtVersion++;
  }
}

function villageHp(kind: BuildingKind, s: Site): number {
  return BUILDINGS[kind].hp * (1 + s.ring * 0.5);
}

/**
 * Send a raid from one village at another: fresh soldiers of the raiding side
 * march out of its hall. Exported so the tests and the dev hooks can start one.
 */
export function raid(g: Game, fromId: string, toId: string, n: number): Unit[] {
  const from = g.awake.get(fromId);
  const to = g.awake.get(toId);
  const hallB = g.buildings.find((b) => b.owner === fromId && b.kind === "hall");
  if (!from || !to || !hallB) return [];
  const side = ruler(g, fromId);
  const out: Unit[] = [];
  for (let k = 0; k < n; k++) {
    const u = spawnNear(g, k % 3 === 2 ? "archer" : "sword", side, hallB, undefined, siteById(g, side) ?? from);
    u.base = fromId;
    u.raid = toId;
    out.push(u);
  }
  return out;
}

/** Every so often each tribe's village raids the nearest village of another tribe. You're left out of it. */
function raids(g: Game, dt: number, events: GameEvent[]): void {
  for (const [id, s] of g.awake) {
    const side = ruler(g, id);
    if (side === "you") continue;
    const t = (g.raidClock.get(id) ?? RAID_FIRST) - dt;
    g.raidClock.set(id, t);
    if (t > 0) continue;
    g.raidClock.set(id, RAID_EVERY[0] + hash(g.seed, s.rx, s.rz, Math.floor(g.time)) * (RAID_EVERY[1] - RAID_EVERY[0]));
    let target: Site | null = null;
    for (const [oid, o] of g.awake) {
      const os = ruler(g, oid);
      if (oid === id || os === "you" || os === side || Math.hypot(o.x - s.x, o.z - s.z) > RAID_RANGE) continue;
      if (!target || Math.hypot(o.x - s.x, o.z - s.z) < Math.hypot(target.x - s.x, target.z - s.z)) target = o;
    }
    if (!target) continue;
    raid(g, id, target.id, Math.min(2 + s.ring, 6));
    events.push({ e: "raid", from: siteById(g, side) ?? s, to: siteById(g, ruler(g, target.id)) ?? target });
  }
}

/** You knocked a village's hall down: it's yours, with its loot. */
function beat(g: Game, s: Site, events: GameEvent[]): void {
  g.beaten.add(s.id);
  g.rulers.delete(s.id);
  g.builtVersion++;
  g.units = g.units.filter((u) => u.base !== s.id);
  // One village at a time: the army falls back in behind you.
  if (g.order === "charge") setOrder(g, "follow");
  const prize = loot(s.ring);
  if (g.mode === "survival") for (const m of MATERIALS) g.stock[m] += prize[m] ?? 0;
  events.push({ e: "beat", site: s, loot: prize });
}

/** A tribe knocked another's hall down: the village is theirs now, and their raiders stay to guard it. */
function conquer(g: Game, s: Site, by: string, events: GameEvent[]): void {
  g.rulers.set(s.id, by);
  g.builtVersion++;
  g.units = g.units.filter((u) => u.base !== s.id || u.owner === by);
  for (const u of g.units) {
    if (u.raid !== s.id || u.owner !== by) continue;
    u.raid = undefined;
    u.base = s.id;
    const a = (u.id % 8) * (Math.PI / 4);
    u.post = { x: s.x + Math.cos(a) * 6, z: s.z + Math.sin(a) * 6 };
  }
  events.push({ e: "conquer", site: s, by: siteById(g, by) ?? s });
}

/** Whether a building belongs to someone `side` is fighting: for you, any village not yours. Nobody knocks down your town. */
function hostileTo(g: Game, b: Building, side: string): boolean {
  return side === "you" && hostile(g, b);
}

/** Whether a building is a village's that isn't yours. */
export function hostile(g: Game, b: Building): boolean {
  return sideOf(g, b) !== "you";
}

// ---------------------------------------------------------------------------
// Blows and arrows

function hurtHero(g: Game, n: number, events: GameEvent[]): void {
  if (g.mode === "creative" || g.hero.down > 0) return;
  g.hero.hp -= n;
  g.hero.calm = 0;
  events.push({ e: "heroHurt" });
  if (g.hero.hp <= 0) {
    g.hero.hp = 0;
    g.hero.down = RESPAWN;
    events.push({ e: "heroDown" });
  }
}

function hurtUnit(u: Unit, n: number, events: GameEvent[]): void {
  if (u.hp <= 0) return;
  u.hp -= n;
  u.hurt = 0.3;
  events.push({ e: "hit", x: u.x, z: u.z, owner: u.owner });
  if (u.hp <= 0) events.push({ e: "kill", x: u.x, z: u.z, owner: u.owner, kind: u.kind });
}

function hurtBuilding(g: Game, b: Building, n: number, by: string, events: GameEvent[]): void {
  if (sideOf(g, b) === by) return;
  b.hp -= n;
  const c = centreOf(b);
  events.push({ e: "hit", x: c.x, z: c.z, owner: b.owner });
  if (b.hp > 0) return;
  const site = g.awake.get(b.owner);
  if (b.kind === "hall" && site) {
    b.hp = villageHp("hall", site);
    if (by === "you") beat(g, site, events);
    else conquer(g, site, by, events);
    return;
  }
  g.buildings = g.buildings.filter((x) => x !== b);
  g.builtVersion++;
  events.push({ e: "wreck", x: c.x, z: c.z, kind: b.kind, owner: b.owner });
}

function strike(g: Game, target: Target, n: number, by: string, events: GameEvent[]): void {
  if (target.t === "hero") hurtHero(g, n, events);
  else if (target.t === "unit") {
    const u = g.units.find((x) => x.id === target.id);
    if (u) hurtUnit(u, n, events);
  } else {
    const b = g.buildings.find((x) => x.id === target.id);
    if (b) hurtBuilding(g, b, n, by, events);
  }
}

/** Where a target is now, or null if it's gone. */
export function whereIs(g: Game, t: Target): { x: number; z: number } | null {
  if (t.t === "hero") return g.hero.down > 0 ? null : g.hero;
  if (t.t === "unit") return g.units.find((u) => u.id === t.id) ?? null;
  const b = g.buildings.find((x) => x.id === t.id);
  return b ? centreOf(b) : null;
}

function shoot(g: Game, from: { x: number; z: number }, y: number, target: Target, owner: string, damage: number, events: GameEvent[]): void {
  g.arrows.push({ id: g.nextId++, x: from.x, y, z: from.z, target, owner, damage, life: 3 });
  events.push({ e: "arrow" });
}

function flyArrows(g: Game, dt: number, events: GameEvent[]): void {
  for (const a of g.arrows) {
    a.life -= dt;
    const to = whereIs(g, a.target);
    if (!to) {
      a.life = 0;
      continue;
    }
    const ty = heightAt(g, to.x, to.z) + 1.1;
    const dx = to.x - a.x;
    const dy = ty - a.y;
    const dz = to.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    const step = ARROW_SPEED * dt;
    if (len <= step + 0.3) {
      strike(g, a.target, a.damage, a.owner, events);
      a.life = 0;
      continue;
    }
    a.x += (dx / len) * step;
    a.y += (dy / len) * step;
    a.z += (dz / len) * step;
  }
  g.arrows = g.arrows.filter((a) => a.life > 0);
}

// ---------------------------------------------------------------------------
// Who fights whom

interface Foe {
  target: Target;
  x: number;
  z: number;
  d: number;
}

/** The nearest of anyone on another side within `range` of (x, z): you and your people, or any other tribe's soldiers. */
function nearestFoe(g: Game, side: string, x: number, z: number, range: number, also?: (p: { x: number; z: number }) => boolean): Foe | null {
  let best: Foe | null = null;
  const consider = (target: Target, p: { x: number; z: number }): void => {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > range || (best && d >= best.d) || (also && !also(p))) return;
    best = { target, x: p.x, z: p.z, d };
  };
  if (side !== "you" && g.hero.down <= 0) consider({ t: "hero" }, g.hero);
  for (const u of g.units) if (u.owner !== side && u.hp > 0 && u.kind !== "villager") consider({ t: "unit", id: u.id }, u);
  if (side !== "you") for (const u of g.units) if (u.owner === "you" && u.kind === "villager" && u.hp > 0) consider({ t: "unit", id: u.id }, u);
  return best;
}

/** Go for a foe, and land a blow or loose an arrow when near enough. */
function fight(g: Game, u: Unit, foe: Foe, dt: number, events: GameEvent[], flow: Flow | null = null): void {
  const def = UNITS[u.kind];
  let reach = def.reach;
  let d = foe.d;
  if (foe.target.t === "building") {
    const b = g.buildings.find((x) => x.id === (foe.target as { id: number }).id);
    if (b) d = Math.max(0, gapTo(b, u.x, u.z));
    reach = def.ranged ? def.reach : 0.9;
  }
  if (d > reach) {
    // Round whatever is in the way, toward where the foe stands now.
    if (!flow && d > 2.5) {
      const fi = Math.floor(foe.x);
      const fj = Math.floor(foe.z);
      const b = foe.target.t === "building" ? g.buildings.find((x) => x.id === (foe.target as { id: number }).id) : null;
      flow = b ? routeTo(g, u, foe, `b${b.id}`, () => around(b)) : routeTo(g, u, foe, `u${fi},${fj}`, () => [{ i: fi, j: fj }, ...ring8(fi, fj)]);
    }
    walk(g, u, foe, def.speed, dt, flow);
    if (!u.moving && !def.ranged && u.cool <= 0) {
      // Still can't get there: knock down whatever of theirs is in the way.
      const wall = g.buildings.find((b) => hostileTo(g, b, u.owner) && gapTo(b, u.x, u.z) < 0.9);
      if (wall) {
        u.cool = def.every;
        u.swing = 0.35;
        strike(g, { t: "building", id: wall.id }, def.damage, u.owner, events);
      }
    }
  } else u.yaw = turn(u.yaw, Math.atan2(foe.x - u.x, foe.z - u.z), 10 * dt);
  if (d <= reach && u.cool <= 0) {
    u.cool = def.every;
    u.swing = 0.35;
    if (def.ranged) shoot(g, u, heightAt(g, u.x, u.z) + 1.3, foe.target, u.owner, def.damage, events);
    else strike(g, foe.target, def.damage, u.owner, events);
  }
}

function soldierYours(g: Game, u: Unit, index: number, dt: number, events: GameEvent[]): void {
  const { hero } = g;
  const sense = SENSE[g.order];
  const anchor = g.order === "hold" ? g.holdAt : g.order === "follow" ? hero : u;
  const foe = nearestFoe(g, "you", u.x, u.z, sense, (p) => g.order === "charge" || Math.hypot(p.x - anchor.x, p.z - anchor.z) < sense + 4);
  if (foe) return fight(g, u, foe, dt, events);
  if (g.order === "charge") {
    // Nobody in sight: go for the nearest village still standing up for itself.
    const halls = g.buildings.filter((b) => b.kind === "hall" && hostile(g, b));
    const target = halls.sort((a, b) => dist(centreOf(a), u) - dist(centreOf(b), u))[0];
    if (target) {
      const c = centreOf(target);
      return fight(g, u, { target: { t: "building", id: target.id }, x: c.x, z: c.z, d: dist(c, u) }, dt, events);
    }
  }
  // Fall in round the hero, or round where they were told to hold.
  const base = g.order === "hold" ? g.holdAt : hero;
  const a = (index / 6) * Math.PI * 2 + (g.order === "follow" ? hero.yaw + Math.PI : 0);
  const r = 2 + Math.floor(index / 6) * 1.3;
  const slot = { x: base.x + Math.sin(a) * r, z: base.z + Math.cos(a) * r };
  u.moving = false;
  if (dist(slot, u) > 0.6) walk(g, u, slot, UNITS[u.kind].speed * (dist(slot, u) > 8 ? 1.25 : 1), dt, null);
}

function guard(g: Game, u: Unit, dt: number, events: GameEvent[]): void {
  if (u.raid) return raider(g, u, dt, events);
  const site = g.awake.get(u.base ?? u.owner);
  if (!site) return;
  const foe = nearestFoe(g, u.owner, u.x, u.z, AGGRO, (p) => Math.hypot(p.x - site.x, p.z - site.z) < LEASH);
  if (foe) return fight(g, u, foe, dt, events);
  u.moving = false;
  if (dist(u.post, u) > 0.6) walk(g, u, u.post, UNITS[u.kind].speed * 0.6, dt, null);
}

/** A raider fights whoever gets in its way, and otherwise marches on the hall it was sent for. */
function raider(g: Game, u: Unit, dt: number, events: GameEvent[]): void {
  const foe = nearestFoe(g, u.owner, u.x, u.z, AGGRO);
  if (foe) return fight(g, u, foe, dt, events);
  const target = g.buildings.find((b) => b.owner === u.raid && b.kind === "hall");
  if (!target || sideOf(g, target) === u.owner) {
    // Nothing left to take: home again.
    u.raid = undefined;
    return;
  }
  const c = centreOf(target);
  fight(g, u, { target: { t: "building", id: target.id }, x: c.x, z: c.z, d: dist(c, u) }, dt, events);
}

// ---------------------------------------------------------------------------
// Villagers

/** The nearest node of a material within `WORK_R` of the hall that nobody else is working. */
function findWork(g: Game, mat: Material, taken: Set<number>): { i: number; j: number } | null {
  const h = centreOf(hall(g));
  const ci = Math.floor(h.x);
  const cj = Math.floor(h.z);
  for (let r = 1; r <= WORK_R; r++) {
    for (let k = -r; k <= r; k++) {
      for (const [i, j] of [
        [ci + k, cj - r],
        [ci + k, cj + r],
        [ci - r, cj + k],
        [ci + r, cj + k],
      ] as const) {
        const n = liveNode(g, i, j);
        if (!n || NODES[n].gives !== mat || taken.has(cellKey(i, j))) continue;
        return { i, j };
      }
    }
  }
  return null;
}

/** What each villager fetches first, in turn, so a few of them cover everything. */
const VILLAGER_ORDER: readonly Material[] = ["wood", "stone", "food", "wood", "iron", "stone", "gold", "food"];

function villager(g: Game, u: Unit, dt: number, events: GameEvent[], taken: Set<number>): void {
  u.moving = false;
  const home = hall(g);
  switch (u.phase) {
    case "rest":
      u.wait! -= dt;
      if (u.wait! <= 0) u.phase = "seek";
      return;
    case "seek": {
      const first = MATERIALS.indexOf(VILLAGER_ORDER[u.id % VILLAGER_ORDER.length]!);
      for (let k = 0; k < MATERIALS.length && !u.job; k++) {
        const mat = MATERIALS[(first + k) % MATERIALS.length]!;
        const spot = findWork(g, mat, taken);
        if (spot) u.job = { ...spot, mat };
      }
      if (u.job) {
        taken.add(cellKey(u.job.i, u.job.j));
        u.phase = "go";
      } else {
        u.phase = "rest";
        u.wait = 4;
      }
      return;
    }
    case "go": {
      const job = u.job!;
      if (!liveNode(g, job.i, job.j)) {
        u.job = null;
        u.phase = (u.carry ?? 0) > 0 ? "home" : "seek";
        return;
      }
      const at = { x: job.i + 0.5, z: job.j + 0.5 };
      if (dist(at, u) < 1.35) {
        u.phase = "work";
        u.wait = 1;
        return;
      }
      const flow = cachedFlow(g, `n${job.i},${job.j}`, () => ring8(job.i, job.j), WORK_R + 8);
      walk(g, u, at, UNITS.villager.speed, dt, flow);
      return;
    }
    case "work": {
      const job = u.job!;
      u.yaw = turn(u.yaw, Math.atan2(job.i + 0.5 - u.x, job.j + 0.5 - u.z), 8 * dt);
      u.wait! -= dt;
      if (u.wait! > 0) return;
      u.wait = 1;
      u.swing = 0.35;
      const got = harvest(g, job.i, job.j, events, "villager");
      if (got) u.carry = (u.carry ?? 0) + 1;
      if (!got || !liveNode(g, job.i, job.j) || (u.carry ?? 0) >= LOAD) u.phase = "home";
      return;
    }
    case "home": {
      if (gapTo(home, u.x, u.z) < 1.2) {
        if (u.job && u.carry) {
          if (g.mode === "survival") g.stock[u.job.mat] += u.carry;
          events.push({ e: "deposit", mat: u.job.mat, n: u.carry });
        }
        u.carry = 0;
        const keep = u.job && liveNode(g, u.job.i, u.job.j) ? u.job : null;
        u.job = keep;
        u.phase = keep ? "go" : "seek";
        return;
      }
      const flow = cachedFlow(g, `b${home.id}`, () => around(home), WORK_R + 16);
      walk(g, u, centreOf(home), UNITS.villager.speed, dt, flow);
      return;
    }
  }
}

/** One blow on a node: one of what it gives, and gone once it's taken all its blows. Null if there's nothing there. */
export function harvest(g: Game, i: number, j: number, events: GameEvent[], by: "hero" | "villager"): Material | null {
  const n = liveNode(g, i, j);
  if (!n) return null;
  const k = cellKey(i, j);
  const dents = (g.dents.get(k) ?? 0) + 1;
  const mat = NODES[n].gives;
  events.push({ e: "gather", mat, x: i + 0.5, z: j + 0.5, by });
  if (dents >= NODES[n].hits) {
    g.dents.delete(k);
    g.cleared.set(k, g.time + REGROW);
    // A used-up node only opens ground: every way already mapped still works.
    g.nodeVersion++;
    events.push({ e: "nodeGone", x: i + 0.5, z: j + 0.5 });
  } else g.dents.set(k, dents);
  return mat;
}

// ---------------------------------------------------------------------------
// The hero

/** What a swing in front of the hero would hit, nearest first: a guard, a village's building, or a node. */
export function swingTarget(g: Game): { kind: "foe"; target: Target } | { kind: "node"; i: number; j: number; node: NodeKind } | null {
  const { hero } = g;
  const fx = Math.sin(hero.yaw);
  const fz = Math.cos(hero.yaw);
  const inFront = (x: number, z: number): boolean => (x - hero.x) * fx + (z - hero.z) * fz > -0.2;
  const foe = nearestFoe(g, "you", hero.x, hero.z, HERO_REACH, (p) => inFront(p.x, p.z));
  if (foe) return { kind: "foe", target: foe.target };
  for (const b of g.buildings) {
    if (!hostile(g, b) || gapTo(b, hero.x, hero.z) > 1.2) continue;
    return { kind: "foe", target: { t: "building", id: b.id } };
  }
  let best: { i: number; j: number; node: NodeKind; d: number } | null = null;
  const ci = Math.floor(hero.x);
  const cj = Math.floor(hero.z);
  for (let dj = -2; dj <= 2; dj++) {
    for (let di = -2; di <= 2; di++) {
      const i = ci + di;
      const j = cj + dj;
      const node = liveNode(g, i, j);
      if (!node) continue;
      const d = Math.hypot(i + 0.5 - hero.x, j + 0.5 - hero.z);
      if (d > 1.7 || !inFront(i + 0.5, j + 0.5) || (best && d >= best.d)) continue;
      best = { i, j, node, d };
    }
  }
  return best ? { kind: "node", i: best.i, j: best.j, node: best.node } : null;
}

export interface Input {
  /** Which way to walk, in world terms, up to length 1. */
  move: { x: number; z: number };
  /** The swing button is held. */
  swing: boolean;
}

function heroStep(g: Game, input: Input, dt: number, events: GameEvent[]): void {
  const h = g.hero;
  h.cool = Math.max(0, h.cool - dt);
  h.swing = Math.max(0, h.swing - dt);
  if (h.down > 0) {
    h.down -= dt;
    if (h.down <= 0) {
      const c = centreOf(hall(g));
      h.x = c.x;
      h.z = footprint(hall(g)).j1 + 2;
      h.hp = h.max;
      events.push({ e: "heroUp" });
    }
    return;
  }
  const len = Math.hypot(input.move.x, input.move.z);
  if (len > 0.05) {
    const k = Math.min(1, len);
    h.yaw = turn(h.yaw, Math.atan2(input.move.x, input.move.z), 14 * dt);
    const p = slide(g, h.x, h.z, (input.move.x / len) * k * HERO_SPEED * dt, (input.move.z / len) * k * HERO_SPEED * dt, 0.3);
    h.x = p.x;
    h.z = p.z;
  }
  if (input.swing && h.cool <= 0) {
    h.cool = SWING;
    h.swing = 0.3;
    const t = swingTarget(g);
    if (!t) events.push({ e: "swing", x: h.x, z: h.z });
    else if (t.kind === "node") {
      const mat = harvest(g, t.i, t.j, events, "hero");
      if (mat && g.mode === "survival") g.stock[mat]++;
    } else {
      const forge = g.buildings.some((b) => b.owner === "you" && b.kind === "forge");
      strike(g, t.target, forge ? 2 : 1, "you", events);
    }
  }
  h.calm += dt;
  if (h.calm > HEAL_WAIT && h.hp < h.max) {
    h.heal += dt;
    if (h.heal >= HEAL_EVERY) {
      h.heal = 0;
      h.hp++;
    }
  }
}

// ---------------------------------------------------------------------------
// The tick

export function step(g: Game, input: Input, dt: number): GameEvent[] {
  const events: GameEvent[] = [];
  g.time += dt;
  wakeVillages(g, events);
  if (g.mode === "survival") raids(g, dt, events);
  heroStep(g, input, dt, events);

  if (g.mode === "survival") {
    g.farmClock += dt;
    if (g.farmClock >= FARM_TIME) {
      g.farmClock = 0;
      g.stock.food += g.buildings.filter((b) => b.owner === "you" && b.kind === "farm").length;
    }
  }

  const taken = new Set<number>();
  for (const u of g.units) if (u.job) taken.add(cellKey(u.job.i, u.job.j));
  let index = 0;
  for (const u of g.units) {
    u.cool = Math.max(0, u.cool - dt);
    u.hurt = Math.max(0, u.hurt - dt);
    u.swing = Math.max(0, u.swing - dt);
    if (u.hp <= 0) continue;
    if (u.kind === "villager") villager(g, u, dt, events, taken);
    else if (u.owner === "you") soldierYours(g, u, index++, dt, events);
    else guard(g, u, dt, events);
  }

  // Towers shoot at whoever is the other side's.
  for (const b of g.buildings) {
    if (b.kind !== "tower") continue;
    const t = (g.towerClock.get(b.id) ?? 0) - dt;
    g.towerClock.set(b.id, t);
    if (t > 0) continue;
    const c = centreOf(b);
    const side = sideOf(g, b);
    const foe = nearestFoe(g, side, c.x, c.z, TOWER_RANGE);
    if (!foe) continue;
    g.towerClock.set(b.id, TOWER_EVERY);
    shoot(g, c, heightAt(g, c.x, c.z) + 5.5, foe.target, side, 1, events);
  }

  flyArrows(g, dt, events);
  g.units = g.units.filter((u) => u.hp > 0);
  spread(g);

  // Used-up nodes grow back.
  for (const [k, until] of g.cleared) {
    if (until <= g.time) {
      g.cleared.delete(k);
      events.push({ e: "nodeBack", x: Math.floor(k / 65536) - 32768 + 0.5, z: (k % 65536) - 32768 + 0.5 });
      // Mapped ways may now cross it; walkers step round a single block on their own.
      g.nodeVersion++;
    }
  }
  return events;
}

/** Nobody stands inside anybody else. */
function spread(g: Game): void {
  const people = [...g.units, ...(g.hero.down > 0 ? [] : [g.hero])];
  for (let a = 0; a < people.length; a++) {
    for (let b = a + 1; b < people.length; b++) {
      const p = people[a]!;
      const q = people[b]!;
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d >= 0.6 || d < 1e-4) continue;
      const push = (0.6 - d) / 2;
      for (const [who, s] of [
        [p, -1],
        [q, 1],
      ] as const) {
        if (who === g.hero) continue;
        const m = slide(g, who.x, who.z, (dx / d) * push * s, (dz / d) * push * s, 0.3);
        who.x = m.x;
        who.z = m.z;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Saving

export interface Save {
  v: 1;
  seed: number;
  stock: Stock;
  buildings: Array<{ kind: BuildingKind; i: number; j: number }>;
  beaten: string[];
  /** Villages one tribe has taken from another: who rules each. */
  rulers?: Record<string, string>;
  army: Record<SoldierKind, number>;
  hero: { x: number; z: number };
}

export function toSave(g: Game): Save {
  const army = { sword: 0, archer: 0, knight: 0 };
  for (const u of g.units) if (u.owner === "you" && u.kind !== "villager") army[u.kind]++;
  return {
    v: 1,
    seed: g.seed,
    stock: { ...g.stock },
    buildings: g.buildings.filter((b) => b.owner === "you" && b.kind !== "hall").map((b) => ({ kind: b.kind, i: b.i, j: b.j })),
    beaten: [...g.beaten],
    rulers: Object.fromEntries(g.rulers),
    army,
    hero: { x: g.hero.x, z: g.hero.z },
  };
}

/** A game back from a save: the town rebuilt, the villagers moved back in, the army at the hall. Anything broken starts afresh. */
export function fromSave(mode: Mode, raw: unknown, fallbackSeed: number): Game {
  const s = raw as Partial<Save> | null;
  if (!s || typeof s !== "object" || s.v !== 1 || !Number.isInteger(s.seed)) return newGame(mode, fallbackSeed);
  const g = newGame(mode, s.seed!);
  if (mode === "survival" && s.stock) for (const m of MATERIALS) g.stock[m] = Math.max(0, Math.floor(Number(s.stock[m]) || 0));
  for (const b of Array.isArray(s.buildings) ? s.buildings : []) {
    if (!b || !(b.kind in BUILDINGS) || b.kind === "hall" || !Number.isInteger(b.i) || !Number.isInteger(b.j)) continue;
    const def = BUILDINGS[b.kind];
    const built: Building = { id: g.nextId++, kind: b.kind, i: b.i, j: b.j, owner: "you", hp: def.hp };
    g.buildings.push(built);
    for (let jj = b.j; jj < b.j + def.d; jj++) for (let ii = b.i; ii < b.i + def.w; ii++) if (g.land.node(ii, jj)) g.cleared.set(cellKey(ii, jj), Infinity);
    g.builtVersion++;
    if (b.kind === "house") for (let k = 0; k < 2; k++) spawnNear(g, "villager", "you", built, built.id);
  }
  for (const id of Array.isArray(s.beaten) ? s.beaten : []) if (typeof id === "string") g.beaten.add(id);
  if (s.rulers && typeof s.rulers === "object") for (const [id, by] of Object.entries(s.rulers)) if (typeof by === "string" && !g.beaten.has(id)) g.rulers.set(id, by);
  const barracksCap = armyCap(g);
  let n = 0;
  for (const kind of SOLDIERS) {
    const count = Math.max(0, Math.floor(Number(s.army?.[kind]) || 0));
    for (let k = 0; k < count && n < barracksCap; k++, n++) spawnNear(g, kind, "you", hall(g));
  }
  if (s.hero && Number.isFinite(s.hero.x) && Number.isFinite(s.hero.z) && open(g, Math.floor(s.hero.x), Math.floor(s.hero.z))) {
    g.hero.x = s.hero.x;
    g.hero.z = s.hero.z;
  }
  return g;
}
