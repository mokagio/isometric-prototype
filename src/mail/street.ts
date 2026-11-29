import { turnToward, yawTo } from "../gods/bearing";
import { pushOut, rng } from "../army/missions";
import { carAt, makeTraffic, stepTraffic, stepWalkers, type Traffic, type Walker } from "./traffic";
import { layoutStreet, STREET_HALF, type House, type Street } from "./town";

/**
 * Playing the mailman: a street of houses, letters for the ones with their
 * flag up, and dogs in some of the gardens. A dog naps on and off; awake, it
 * chases a mailman inside its fence but can never leave its garden. Caught,
 * the mailman loses a try and starts again from the gate.
 */

export const WALK = 6;
export const REACH = 1.4;
export const TRIES = 3;
/** A sleeping dog wakes if the mailman comes this close. */
export const WAKE = 2.6;
export const BITE = 1.1;
/** A dog treat lands this far ahead; any awake dog whose garden it lands near goes to eat it. */
export const TOSS = 7;
export const TREAT_TIME = 4.5;
export const TREAT_SMELL = 4;

export interface Round {
  houses: number;
  letters: number;
  /** The share of houses wanting mail that keep a dog. */
  dogs: number;
  dogSpeed: number;
  /** Seconds a dog naps, and stays awake between naps. */
  nap: number;
  awake: number;
  treats: number;
}

export function roundAt(n: number): Round {
  const letters = Math.min(10, 3 + n);
  return {
    houses: letters + 2 + Math.min(4, Math.floor(n / 2)),
    letters,
    dogs: Math.min(1, 0.5 + n * 0.1),
    dogSpeed: Math.min(8, 6.6 + n * 0.12),
    nap: Math.max(2.5, 6 - n * 0.3),
    awake: Math.min(9, 4 + n * 0.4),
    treats: Math.min(5, 2 + Math.floor(n / 2)),
  };
}

export type DogMind = "nap" | "awake" | "chase" | "treat";

export interface Dog {
  house: number;
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  mind: DogMind;
  /** Seconds left in this nap, waking spell, or treat. */
  left: number;
  goal: { x: number; z: number } | null;
  /** Big and slow, or small and quick. */
  size: number;
}

export type StreetEvent =
  | { type: "deliver"; house: number; left: number }
  | { type: "woof"; dog: number }
  | { type: "bitten"; dog: number; tries: number }
  | { type: "toss"; x: number; z: number; toX: number; toZ: number }
  | { type: "munch"; dog: number }
  | { type: "noTreats" }
  | { type: "honk"; x: number; z: number }
  | { type: "gate"; house: number }
  | { type: "won" }
  | { type: "lost" };

export interface StreetGame {
  n: number;
  round: Round;
  street: Street;
  /** Which houses still want their letter. */
  wanted: Set<number>;
  dogs: Dog[];
  /** Cars up and down the street, and neighbours out walking. */
  traffic: Traffic[];
  walkers: Walker[];
  clock: number;
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  tries: number;
  treats: number;
  treat: { x: number; z: number; left: number } | null;
  /** Seconds left of not being bitten again, after a bite. */
  safe: number;
  done: "won" | "lost" | null;
  events: StreetEvent[];
}

export function newStreet(n: number): StreetGame {
  const round = roundAt(n);
  const street = layoutStreet(round.houses, 0x5713 + n * 7);
  const rnd = rng(0xd06 + n);
  // The houses wanting mail, spread along the street.
  const order = street.houses.map((_, i) => i).sort(() => rnd() - 0.5);
  const wanted = new Set(order.slice(0, round.letters));
  const dogs: Dog[] = [];
  street.houses.forEach((h, i) => {
    if (!(wanted.has(i) ? rnd() < round.dogs : rnd() < 0.25)) return;
    const size = rnd() < 0.3 ? 1.5 : rnd() < 0.5 ? 0.7 : 1;
    dogs.push({ house: i, x: h.kennel.x + 1.6, z: h.kennel.z, yaw: 0, moving: false, mind: rnd() < 0.5 ? "nap" : "awake", left: rnd() * round.nap, goal: null, size });
  });
  const walkers: Walker[] = Array.from({ length: 4 }, (_, i) => ({ block: null, lane: (i % 2 ? 1 : -1) * (STREET_HALF - 0.75), t: (rnd() * 2 - 1) * street.halfW, dir: (i < 2 ? 1 : -1) as 1 | -1, speed: 1.1 + rnd() * 0.5, scared: 0, seed: i + n }));
  return { n, round, street, wanted, dogs, traffic: makeTraffic([0], 4, 0x51 + n, ["ew"]), walkers, clock: 0, x: street.van.x + 7, z: 0, yaw: Math.PI / 2, moving: false, tries: TRIES, treats: round.treats, treat: null, safe: 0, done: null, events: [] };
}

export interface StreetInput {
  move: { x: number; z: number };
  act: boolean;
  /** Toss a treat, toward where the camera looks. */
  toss: boolean;
  aimYaw: number;
}

export function inGarden(h: House, x: number, z: number, pad = 0): boolean {
  return x > h.garden.x0 - pad && x < h.garden.x1 + pad && z > h.garden.z0 - pad && z < h.garden.z1 + pad;
}

/** The mailbox in reach, if it still wants its letter. */
export function mailboxAt(g: StreetGame): number {
  return g.street.houses.findIndex((h, i) => g.wanted.has(i) && Math.hypot(h.mailbox.x - g.x, h.mailbox.z - g.z) < REACH);
}

export function stepStreet(g: StreetGame, dt: number, input: StreetInput): void {
  g.events = [];
  if (g.done) return;
  g.safe -= dt;
  g.clock += dt;
  const wasIn = g.street.houses.findIndex((h) => inGarden(h, g.x, g.z));
  const len = Math.hypot(input.move.x, input.move.z);
  g.moving = len > 0.1;
  if (g.moving) {
    const q = pushOut(g.street, g.x + input.move.x * WALK * dt, g.z + input.move.z * WALK * dt, 0.4);
    g.x = q.x;
    g.z = q.z;
    g.yaw = turnToward(g.yaw, Math.atan2(input.move.x, input.move.z), 14 * dt);
  }
  const isIn = g.street.houses.findIndex((h) => inGarden(h, g.x, g.z));
  if (isIn >= 0 && isIn !== wasIn) g.events.push({ type: "gate", house: isIn });
  for (const c of stepTraffic(g.traffic, { crossings: [], lights: null, half: g.street.halfW }, g.clock, dt, [g]).honks) {
    const at = carAt(c);
    g.events.push({ type: "honk", x: at.x, z: at.z });
  }
  stepWalkers(g.walkers, dt, g.street.halfW, []);
  for (const c of g.traffic) {
    const at = carAt(c);
    const dist = Math.hypot(g.x - at.x, g.z - at.z);
    if (dist < 1.6 && dist > 1e-3) {
      g.x = at.x + ((g.x - at.x) / dist) * 1.6;
      g.z = at.z + ((g.z - at.z) / dist) * 1.6;
    }
  }
  if (input.act) {
    const i = mailboxAt(g);
    if (i >= 0) {
      g.wanted.delete(i);
      g.events.push({ type: "deliver", house: i, left: g.wanted.size });
      if (g.wanted.size === 0) {
        g.done = "won";
        g.events.push({ type: "won" });
        return;
      }
    }
  }
  if (input.toss) toss(g, input.aimYaw);
  if (g.treat) {
    g.treat.left -= dt;
    if (g.treat.left <= 0) g.treat = null;
  }
  g.dogs.forEach((d, i) => dogStep(g, d, i, dt));
}

function toss(g: StreetGame, yaw: number): void {
  if (g.treats <= 0) {
    g.events.push({ type: "noTreats" });
    return;
  }
  g.treats--;
  const x = g.x + Math.sin(yaw) * TOSS;
  const z = g.z + Math.cos(yaw) * TOSS;
  g.treat = { x, z, left: TREAT_TIME + 1 };
  g.events.push({ type: "toss", x: g.x, z: g.z, toX: x, toZ: z });
  g.dogs.forEach((d, i) => {
    if (d.mind === "nap") return;
    const h = g.street.houses[d.house]!;
    if (!inGarden(h, x, z, TREAT_SMELL)) return;
    d.mind = "treat";
    d.left = TREAT_TIME;
    d.goal = clampToGarden(h, x, z);
    g.events.push({ type: "munch", dog: i });
  });
}

function clampToGarden(h: House, x: number, z: number): { x: number; z: number } {
  return { x: Math.max(h.garden.x0 + 0.6, Math.min(h.garden.x1 - 0.6, x)), z: Math.max(h.garden.z0 + 0.6, Math.min(h.garden.z1 - 0.6, z)) };
}

export function dogSpeed(g: StreetGame, d: Dog): number {
  return g.round.dogSpeed / Math.sqrt(d.size);
}

function dogStep(g: StreetGame, d: Dog, i: number, dt: number): void {
  const h = g.street.houses[d.house]!;
  const inside = inGarden(h, g.x, g.z);
  d.left -= dt;
  d.moving = false;
  if (d.mind === "nap") {
    if (d.left <= 0 || Math.hypot(g.x - d.x, g.z - d.z) < WAKE) {
      d.mind = "awake";
      d.left = g.round.awake;
    }
    if (d.mind === "nap") return;
  }
  if (d.mind === "treat") {
    if (d.left <= 0) {
      d.mind = "awake";
      d.left = g.round.awake;
    }
  } else if (inside && d.mind !== "chase") {
    d.mind = "chase";
    g.events.push({ type: "woof", dog: i });
  } else if (!inside && d.mind === "chase") {
    d.mind = "awake";
    d.left = g.round.awake;
  } else if (d.mind === "awake" && d.left <= 0) {
    // Back to the kennel for a nap.
    d.mind = "nap";
    d.left = g.round.nap;
    d.goal = null;
    return;
  }
  if (d.mind === "chase") d.goal = clampToGarden(h, g.x, g.z);
  else if (d.mind === "awake" && (!d.goal || Math.hypot(d.goal.x - d.x, d.goal.z - d.z) < 0.5)) {
    // Trot about the garden.
    const t = (g.n * 13 + i * 7 + Math.floor(d.left * 3)) % 10;
    d.goal = clampToGarden(h, h.garden.x0 + ((t * 0.37) % 1) * (h.garden.x1 - h.garden.x0), h.garden.z0 + ((t * 0.61) % 1) * (h.garden.z1 - h.garden.z0));
  }
  if (d.goal) {
    const dist = Math.hypot(d.goal.x - d.x, d.goal.z - d.z);
    const speed = d.mind === "chase" ? dogSpeed(g, d) : 2.5;
    if (dist > 0.2) {
      const yaw = yawTo(d.x, d.z, d.goal.x, d.goal.z);
      const step = Math.min(dist, speed * dt);
      const q = clampToGarden(h, d.x + Math.sin(yaw) * step, d.z + Math.cos(yaw) * step);
      d.x = q.x;
      d.z = q.z;
      d.yaw = turnToward(d.yaw, yaw, 12 * dt);
      d.moving = true;
    }
  }
  if (d.mind === "chase" && g.safe <= 0 && Math.hypot(g.x - d.x, g.z - d.z) < BITE * Math.sqrt(d.size)) bitten(g, d, i);
}

function bitten(g: StreetGame, d: Dog, i: number): void {
  g.tries--;
  g.safe = 1.5;
  g.events.push({ type: "bitten", dog: i, tries: g.tries });
  const h = g.street.houses[d.house]!;
  // Out of the gate, onto the pavement.
  g.x = h.gate.x;
  g.z = h.gate.z - h.side * 2.2;
  d.mind = "awake";
  d.left = g.round.awake;
  d.goal = { x: h.kennel.x + 1.6, z: h.kennel.z };
  if (g.tries <= 0) {
    g.done = "lost";
    g.events.push({ type: "lost" });
  }
}
