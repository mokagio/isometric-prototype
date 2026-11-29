import { turnToward, yawTo } from "../gods/bearing";
import { clearShot, pushOut, rng } from "../army/missions";
import { cellOf, distances, foodFor, HALF_L, layoutRestaurant, nextStep, openCells, type HideSpot, type Restaurant } from "./restaurant";
import { LEVELS, type Food, type MascotKind } from "./thief";

/**
 * Playing a mascot: kids keep sneaking in through the front door for the food.
 * Catch them before they get out with it. A kid who sees you runs: out of the
 * door if it has food, into a hiding place if not. A hiding place you watched
 * a kid go into, you can give a big BOO.
 */

export { LEVELS };
export const MASCOT_SPEED = 4.8;
export const TOUCH = 1.1;
export const BOO_REACH = 1.8;
export const KID_SIGHT = 9;
export const HIDE_TIME = 8;
export const CATCH_POINTS = 100;

export interface Night {
  n: number;
  kids: number;
  /** Seconds between kids coming in. */
  every: number;
  sneak: number;
  run: number;
  /** How many can get away with food before the night is lost. */
  allowed: number;
}

export function nightAt(n: number): Night {
  return {
    n,
    kids: Math.min(12, 2 + Math.floor(n / 3)),
    every: Math.max(4, 11 - n * 0.25),
    sneak: Math.min(3, 2.2 + n * 0.03),
    run: Math.min(4.5, 3.4 + n * 0.04),
    allowed: 2,
  };
}

export type KidMind = "sneak" | "flee" | "hiding" | "out" | "caught";

export interface Kid {
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  mind: KidMind;
  /** The food it is after. */
  target: Food | null;
  holding: Food | null;
  hide: HideSpot | null;
  /** The mascot saw it go into its hiding place. */
  watched: boolean;
  left: number;
  seed: number;
}

export type CatchEvent =
  | { type: "arrive"; kid: number }
  | { type: "grab"; kid: number }
  | { type: "spotted"; kid: number }
  | { type: "hide"; kid: number; watched: boolean }
  | { type: "caught"; kid: number; boo: boolean }
  | { type: "escaped"; kid: number; left: number }
  | { type: "won" }
  | { type: "lost" };

export interface CatchGame {
  night: Night;
  place: Restaurant;
  open: boolean[];
  fields: Map<number, Int16Array>;
  kind: MascotKind;
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  kids: Kid[];
  food: Food[];
  /** Kids still to come in, and seconds until the next. */
  coming: number;
  next: number;
  escaped: number;
  points: number;
  done: "won" | "lost" | null;
  events: CatchEvent[];
  rnd: () => number;
}

export interface CatchInput {
  move: { x: number; z: number };
  act: boolean;
}

export function newCatch(n: number, kind: MascotKind = "bun"): CatchGame {
  const night = nightAt(n);
  const place = layoutRestaurant();
  // The front door stands open all night.
  place.exit.h = 0;
  return {
    night,
    place,
    open: openCells(place, 0.35),
    fields: new Map(),
    kind,
    x: 0,
    z: -4.5,
    yaw: Math.PI,
    moving: false,
    kids: [],
    food: foodFor(place, n + 100, 12).map((f) => ({ ...f, taken: false })),
    coming: night.kids,
    next: 2,
    escaped: 0,
    points: 0,
    done: null,
    events: [],
    rnd: rng(0xb00 + n),
  };
}

export const DOOR = { x: 0, z: HALF_L - 0.6 };

/** The hiding place within reach that a watched kid is in, for the BOO. */
export function booAt(g: CatchGame): Kid | null {
  return g.kids.find((k) => k.mind === "hiding" && k.watched && k.hide && Math.hypot(k.hide.door.x - g.x, k.hide.door.z - g.z) < BOO_REACH) ?? null;
}

export function stepCatch(g: CatchGame, dt: number, input: CatchInput): void {
  g.events = [];
  if (g.done) return;
  const len = Math.hypot(input.move.x, input.move.z);
  g.moving = len > 0.1;
  if (g.moving) {
    const q = pushOut(g.place, g.x + input.move.x * MASCOT_SPEED * dt, g.z + input.move.z * MASCOT_SPEED * dt, 0.5);
    g.x = q.x;
    g.z = q.z;
    g.yaw = turnToward(g.yaw, Math.atan2(input.move.x, input.move.z), 12 * dt);
  }
  if (input.act) {
    const k = booAt(g);
    if (k) catchKid(g, g.kids.indexOf(k), true);
  }
  g.next -= dt;
  if (g.coming > 0 && g.next <= 0) {
    g.coming--;
    g.next = g.night.every;
    const free = g.food.filter((f) => !f.taken && !g.kids.some((k) => k.target === f));
    g.kids.push({ x: DOOR.x + (g.rnd() - 0.5) * 2, z: DOOR.z, yaw: Math.PI, moving: false, mind: "sneak", target: free[Math.floor(g.rnd() * free.length)] ?? null, holding: null, hide: null, watched: false, left: 0, seed: g.kids.length });
    g.events.push({ type: "arrive", kid: g.kids.length - 1 });
  }
  g.kids.forEach((k, i) => kidStep(g, k, i, dt));
  const settled = g.kids.every((k) => k.mind === "caught" || k.mind === "out");
  if (g.escaped > g.night.allowed) {
    g.done = "lost";
    g.events.push({ type: "lost" });
  } else if (g.coming === 0 && settled) {
    g.done = "won";
    g.events.push({ type: "won" });
  }
}

/** The kid sees the mascot: near enough, nothing in the way. Kids look every way; they are nervous. */
export function kidSees(g: CatchGame, k: Kid): boolean {
  return Math.hypot(g.x - k.x, g.z - k.z) < KID_SIGHT && clearShot(g.place, k.x, k.z, g.x, g.z, 1.2);
}

function kidStep(g: CatchGame, k: Kid, i: number, dt: number): void {
  k.moving = false;
  if (k.mind === "caught" || k.mind === "out") return;
  if (k.mind === "hiding") {
    k.left -= dt;
    if (k.left <= 0 && !kidSees(g, k)) {
      k.mind = "sneak";
      k.x = k.hide!.door.x;
      k.z = k.hide!.door.z;
      k.hide = null;
      k.watched = false;
    }
    return;
  }
  if (k.mind === "sneak" && kidSees(g, k)) {
    k.mind = "flee";
    g.events.push({ type: "spotted", kid: i });
  }
  let goal: { x: number; z: number } | null = null;
  let speed = g.night.sneak;
  if (k.mind === "flee") {
    speed = g.night.run;
    if (k.holding || !kidSees(g, k)) {
      if (!k.holding) k.mind = "sneak";
      goal = DOOR;
    } else {
      // Nothing in hand: into the nearest hiding place that is not past the mascot.
      const spot = [...g.place.hides]
        .filter((h) => !g.kids.some((o) => o !== k && o.hide === h) && Math.hypot(h.door.x - g.x, h.door.z - g.z) > Math.hypot(h.door.x - k.x, h.door.z - k.z))
        .sort((a, b) => Math.hypot(a.door.x - k.x, a.door.z - k.z) - Math.hypot(b.door.x - k.x, b.door.z - k.z))[0];
      goal = spot ? spot.door : DOOR;
      if (spot && Math.hypot(spot.door.x - k.x, spot.door.z - k.z) < 0.8) {
        k.mind = "hiding";
        k.hide = spot;
        k.left = HIDE_TIME;
        k.watched = kidSees(g, k);
        k.x = spot.x;
        k.z = spot.z;
        g.events.push({ type: "hide", kid: i, watched: k.watched });
        return;
      }
    }
  } else if (k.holding) {
    goal = DOOR;
    speed = g.night.run;
  } else {
    if (!k.target || k.target.taken) {
      const free = g.food.filter((f) => !f.taken);
      k.target = free.sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z))[0] ?? null;
    }
    goal = k.target ?? DOOR;
    if (k.target && Math.hypot(k.target.x - k.x, k.target.z - k.z) < 1.6) {
      k.target.taken = true;
      k.holding = k.target;
      k.target = null;
      g.events.push({ type: "grab", kid: i });
    }
  }
  if (goal) kidWalk(g, k, goal, speed * dt);
  if ((k.holding || k.mind === "flee") && Math.hypot(k.x - DOOR.x, k.z - DOOR.z) < 1) {
    k.mind = "out";
    if (k.holding) {
      g.escaped++;
      g.events.push({ type: "escaped", kid: i, left: g.night.allowed - g.escaped });
    }
    return;
  }
  if (Math.hypot(g.x - k.x, g.z - k.z) < TOUCH) catchKid(g, i, false);
}

function kidWalk(g: CatchGame, k: Kid, to: { x: number; z: number }, len: number): void {
  const d = Math.hypot(to.x - k.x, to.z - k.z);
  if (d < 0.1) return;
  let aim = to;
  if (d > 1.5 || !clearShot(g.place, k.x, k.z, to.x, to.z, 0.5)) {
    const cell = cellOf(to.x, to.z);
    let field = g.fields.get(cell);
    if (!field) {
      field = distances(g.open, cell);
      g.fields.set(cell, field);
    }
    aim = nextStep(field, k.x, k.z) ?? to;
  }
  const yaw = yawTo(k.x, k.z, aim.x, aim.z);
  const q = pushOut(g.place, k.x + Math.sin(yaw) * Math.min(len, d), k.z + Math.cos(yaw) * Math.min(len, d), 0.3);
  k.x = q.x;
  k.z = q.z;
  k.yaw = turnToward(k.yaw, yaw, 0.3);
  k.moving = true;
}

function catchKid(g: CatchGame, i: number, boo: boolean): void {
  const k = g.kids[i]!;
  if (k.holding) {
    // The food goes back where it was.
    k.holding.taken = false;
    k.holding = null;
  }
  k.mind = "caught";
  if (k.hide) {
    k.x = k.hide.door.x;
    k.z = k.hide.door.z;
  }
  g.points += CATCH_POINTS * (boo ? 2 : 1);
  g.events.push({ type: "caught", kid: i, boo });
}
