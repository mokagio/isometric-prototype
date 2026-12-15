import { turnToward, wrap, yawTo } from "../gods/bearing";
import { clearShot, pushOut } from "../army/missions";
import { cellOf, distances, foodFor, HALF_L, layoutRestaurant, nextStep, openCells, type FoodKind, type HideSpot, type Restaurant } from "./restaurant";

/**
 * Playing the thief: creep about the restaurant after closing, steal enough
 * of the food to unlock the way out, and get out. Every grab is noisy and
 * makes the mascots angrier: quicker, sharper-eyed, and drawn to the noise.
 * Hide under a table, in a toilet stall or in the cupboard, and a mascot
 * walks on by, unless it saw you go in.
 */

export const LEVELS = 30;
export const RUN = 4.6;
export const REACH = 1.7;
export const CATCH = 1.05;
/** How wide a mascot sees either side of the way it faces, and how close it simply notices you anyway. */
export const FOV = 1.0;
export const FEEL = 2.2;
export const SEARCH_TIME = 6;
export const NOISE = 13;
export const PATROL = 1.5;
/** Seconds between the harmless scares, while nothing is chasing you. */
export const PEEK_MIN = 20;
export const PEEK_MAX = 36;

export const POINTS: Record<FoodKind, number> = { burger: 100, fries: 50, nuggets: 75, shake: 60, hotdog: 80, pizza: 90 };

export type MascotKind = "bun" | "cluck" | "frank" | "pete" | "vanilla" | "strawberry" | "chocolate" | "chips" | "cookie" | "senior" | "sundae" | "rumbles";
/** The everyday mascots, who take turns; Rumbles the clown only comes out on his own level. */
export const MASCOTS: MascotKind[] = ["bun", "cluck", "frank", "pete", "vanilla", "strawberry", "chocolate", "chips", "cookie", "senior", "sundae"];
/** Level 3 belongs to Rumbles, Rumble Burger's clown: just you and him. */
export const CLOWN_LEVEL = 2;

export interface Level {
  n: number;
  /** Rumbles' level. */
  clown: boolean;
  food: number;
  /** How many have to be stolen before the way out opens. */
  need: number;
  mascots: number;
  chase: number;
  sight: number;
}

export function levelAt(n: number): Level {
  const food = Math.min(12, 3 + Math.floor(n / 3));
  const clown = n === CLOWN_LEVEL;
  return {
    n,
    clown,
    food,
    need: Math.min(food, 2 + Math.floor(n / 2)),
    mascots: clown ? 1 : Math.min(4, 1 + Math.floor(n / 7)),
    // Rumbles is quicker and sharper-eyed than the others at this point, though you can still outrun him.
    chase: clown ? 3.6 : Math.min(3.9, 3 + n * 0.03),
    sight: clown ? 11 : Math.min(13, 7 + n * 0.2),
  };
}

export type Mind = "patrol" | "chase" | "search" | "listen";

export interface Mascot {
  kind: MascotKind;
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  mind: Mind;
  goal: { x: number; z: number } | null;
  next: number;
  searching: number;
  /** The hiding place it watched you go into. */
  sawHide: HideSpot | null;
}

export interface Food {
  x: number;
  y: number;
  z: number;
  kind: FoodKind;
  taken: boolean;
}

export type ThiefEvent =
  | { type: "grab"; food: Food; points: number }
  | { type: "hide"; spot: HideSpot }
  | { type: "leave" }
  | { type: "spotted"; mascot: number }
  | { type: "lost"; mascot: number }
  | { type: "angry"; anger: number }
  | { type: "exitOpen" }
  | { type: "caught"; mascot: number }
  | { type: "escaped" }
  | { type: "peek"; x: number; z: number; kind: MascotKind };

export interface ThiefGame {
  level: Level;
  place: Restaurant;
  open: boolean[];
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  hidden: HideSpot | null;
  mascots: Mascot[];
  food: Food[];
  stolen: number;
  points: number;
  /** 0 calm to 1 furious. */
  anger: number;
  exitOpen: boolean;
  peek: number;
  done: "caught" | "escaped" | null;
  events: ThiefEvent[];
  clock: number;
  /** Distance fields by goal cell, so a mascot does not search the whole building every tick. */
  fields: Map<number, Int16Array>;
}

export interface ThiefInput {
  move: { x: number; z: number };
  /** Where the player looks, in first person. */
  yaw: number;
  act: boolean;
}

/** Where level n starts in `MASCOTS`: each level deals on from where the one before stopped, so nobody comes back until everyone has had a turn. */
export function firstMascot(n: number): number {
  let dealt = 0;
  for (let k = 0; k < n; k++) if (!levelAt(k).clown) dealt += levelAt(k).mascots;
  return dealt;
}

export function newThief(n: number): ThiefGame {
  const level = levelAt(n);
  const place = layoutRestaurant();
  place.exit.h = 3.2;
  const first = firstMascot(n);
  const mascots: Mascot[] = Array.from({ length: level.mascots }, (_, i) => {
    const d = level.clown ? place.dens[3]! : place.dens[i % place.dens.length]!;
    return { kind: level.clown ? ("rumbles" as const) : MASCOTS[(first + i) % MASCOTS.length]!, x: d.x, z: d.z, yaw: 0, moving: false, mind: "patrol" as Mind, goal: null, next: (i * 3) % place.patrol.length, searching: 0, sawHide: null };
  });
  return {
    level,
    place,
    open: openCells(place),
    x: place.start.x,
    z: place.start.z,
    yaw: place.start.yaw,
    moving: false,
    hidden: null,
    mascots,
    food: foodFor(place, n, level.food).map((f) => ({ ...f, taken: false })),
    stolen: 0,
    points: 0,
    anger: 0,
    exitOpen: false,
    peek: PEEK_MIN,
    done: null,
    events: [],
    clock: 0,
    fields: new Map(),
  };
}

/** What the action button does here. */
export function thiefOffer(g: ThiefGame): "leave" | "hide" | "grab" | null {
  if (g.hidden) return "leave";
  if (hideNear(g)) return "hide";
  if (foodNear(g)) return "grab";
  return null;
}

function hideNear(g: ThiefGame): HideSpot | null {
  return g.place.hides.find((h) => Math.hypot(h.door.x - g.x, h.door.z - g.z) < REACH) ?? null;
}

function foodNear(g: ThiefGame): Food | null {
  return g.food.find((f) => !f.taken && Math.hypot(f.x - g.x, f.z - g.z) < REACH) ?? null;
}

export function stepThief(g: ThiefGame, dt: number, input: ThiefInput): void {
  g.events = [];
  if (g.done) return;
  g.clock += dt;
  g.yaw = input.yaw;
  if (input.act) act(g);
  if (!g.hidden) {
    const len = Math.hypot(input.move.x, input.move.z);
    g.moving = len > 0.1;
    if (g.moving) {
      const q = pushOut(g.place, g.x + input.move.x * RUN * dt, g.z + input.move.z * RUN * dt, 0.35);
      g.x = q.x;
      g.z = q.z;
    }
    if (g.exitOpen && g.z > HALF_L - 1 && Math.abs(g.x) < 1.6) {
      g.done = "escaped";
      g.events.push({ type: "escaped" });
      return;
    }
  } else g.moving = false;
  g.mascots.forEach((m, i) => mascotStep(g, m, i, dt));
  peekStep(g, dt);
}

function act(g: ThiefGame): void {
  const what = thiefOffer(g);
  if (what === "leave") {
    const h = g.hidden!;
    g.hidden = null;
    g.x = h.door.x;
    g.z = h.door.z;
    g.events.push({ type: "leave" });
  } else if (what === "hide") {
    const h = hideNear(g)!;
    // Anyone watching sees where you went.
    g.mascots.forEach((m) => {
      if (sees(g, m)) m.sawHide = h;
    });
    g.hidden = h;
    g.events.push({ type: "hide", spot: h });
  } else if (what === "grab") {
    const f = foodNear(g)!;
    f.taken = true;
    g.stolen++;
    const points = POINTS[f.kind];
    g.points += points;
    g.anger = Math.min(1, g.stolen / Math.max(1, g.level.food));
    g.events.push({ type: "grab", food: f, points }, { type: "angry", anger: g.anger });
    // The clatter brings anyone near enough to come and look.
    g.mascots.forEach((m) => {
      if (m.mind === "chase" || Math.hypot(m.x - f.x, m.z - f.z) > NOISE * (1 + g.anger)) return;
      m.mind = "listen";
      m.goal = { x: f.x, z: f.z };
      m.searching = 0;
    });
    if (!g.exitOpen && g.stolen >= g.level.need) {
      g.exitOpen = true;
      g.place.exit.h = 0;
      g.events.push({ type: "exitOpen" });
    }
  }
}

/** A mascot sees you: in front of it, near enough, not hidden, with nothing in the way. */
export function sees(g: ThiefGame, m: Mascot): boolean {
  if (g.hidden) return false;
  const d = Math.hypot(g.x - m.x, g.z - m.z);
  if (d > g.level.sight * (1 + g.anger * 0.5)) return false;
  if (d > FEEL && Math.abs(wrap(yawTo(m.x, m.z, g.x, g.z) - m.yaw)) > FOV) return false;
  return clearShot(g.place, m.x, m.z, g.x, g.z, 1.4);
}

export function mascotSpeed(g: ThiefGame, m: Mascot): number {
  return m.mind === "patrol" ? PATROL : m.mind === "search" ? PATROL * 1.3 : g.level.chase + g.anger * 0.5;
}

function mascotStep(g: ThiefGame, m: Mascot, i: number, dt: number): void {
  m.moving = false;
  if (sees(g, m)) {
    if (m.mind !== "chase") g.events.push({ type: "spotted", mascot: i });
    m.mind = "chase";
    m.goal = { x: g.x, z: g.z };
    m.searching = 0;
  } else if (m.mind === "chase") {
    m.mind = "search";
    m.searching = 0;
    g.events.push({ type: "lost", mascot: i });
  }
  // It watched you hide: straight to the hiding place, and out you come.
  if (g.hidden && m.sawHide === g.hidden) {
    m.mind = "search";
    m.searching = 0;
    m.goal = g.hidden.door;
    if (Math.hypot(m.x - g.hidden.door.x, m.z - g.hidden.door.z) < 1.2) {
      caught(g, i);
      return;
    }
  } else if (m.mind === "search" || m.mind === "listen") {
    m.searching += dt;
    if (m.goal && Math.hypot(m.goal.x - m.x, m.goal.z - m.z) < 1) m.yaw += dt * 2;
    if (m.searching > SEARCH_TIME + (m.mind === "listen" ? 4 : 0)) {
      m.mind = "patrol";
      m.goal = null;
      m.sawHide = null;
    }
  }
  if (m.mind === "patrol") {
    const wp = g.place.patrol[m.next]!;
    if (Math.hypot(wp.x - m.x, wp.z - m.z) < 1) m.next = (m.next + 1) % g.place.patrol.length;
    m.goal = g.place.patrol[m.next]!;
  }
  if (m.goal) walkTo(g, m, m.goal, mascotSpeed(g, m) * dt);
  if (!g.hidden && Math.hypot(g.x - m.x, g.z - m.z) < CATCH) caught(g, i);
}

function walkTo(g: ThiefGame, m: Mascot, to: { x: number; z: number }, len: number): void {
  const d = Math.hypot(to.x - m.x, to.z - m.z);
  if (d < 0.2) return;
  let aim = to;
  // Close and in plain view, straight at it; otherwise along the grid.
  if (d > 1.5 || !clearShot(g.place, m.x, m.z, to.x, to.z, 0.5)) {
    const cell = cellOf(to.x, to.z);
    let field = g.fields.get(cell);
    if (!field) {
      field = distances(g.open, cell);
      g.fields.set(cell, field);
    }
    aim = nextStep(field, m.x, m.z) ?? to;
  }
  const yaw = yawTo(m.x, m.z, aim.x, aim.z);
  const q = pushOut(g.place, m.x + Math.sin(yaw) * Math.min(len, d), m.z + Math.cos(yaw) * Math.min(len, d), 0.45);
  m.x = q.x;
  m.z = q.z;
  m.yaw = turnToward(m.yaw, yaw, 0.25);
  m.moving = true;
}

function caught(g: ThiefGame, i: number): void {
  g.done = "caught";
  g.events.push({ type: "caught", mascot: i });
}

/**
 * Now and then, when nothing is after you, a face appears ahead in the dark
 * for a moment and is gone. It cannot hurt you; it is there to make you jump.
 */
function peekStep(g: ThiefGame, dt: number): void {
  if (g.hidden || g.mascots.some((m) => m.mind === "chase")) return;
  g.peek -= dt;
  if (g.peek > 0) return;
  g.peek = PEEK_MIN + ((g.clock * 7.31) % 1) * (PEEK_MAX - PEEK_MIN);
  for (const reach of [7, 5, 3.5]) {
    const x = g.x + Math.sin(g.yaw) * reach;
    const z = g.z + Math.cos(g.yaw) * reach;
    if (!clearShot(g.place, g.x, g.z, x, z, 1.4)) continue;
    g.events.push({ type: "peek", x, z, kind: g.level.clown ? "rumbles" : MASCOTS[Math.floor(g.clock) % MASCOTS.length]! });
    return;
  }
}
