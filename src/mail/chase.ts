import { turnToward, wrap, yawTo } from "../gods/bearing";
import { clearShot, rng, solidAt } from "../army/missions";
import { canBoard, drive, makeVehicle, SPECS, steerToward, type Vehicle } from "../army/vehicles";
import { body, climb, floorAt, ladderAt, move, type Body } from "./moves";
import { carAt, makeTraffic, makeWalkers, stepTraffic, stepWalkers, townRoads, walkerAt, type Traffic, type Walker } from "./traffic";
import { layoutTown, type Restaurant, type Town } from "./town";

/**
 * Playing the dog: find the mailman and splat him with the poop bazooka. He
 * strolls about town, runs from you when you are near (over the roofs, where
 * no car can follow), and when he gets hungry he goes for his lunch at one of
 * the Burger Barns or Chicken Shacks. Chasing him makes him hungry quicker.
 * There is no clock: it ends when the poop lands.
 */

export const DOG_SPEED = 7.6;
/** The mailman runs when the dog is this close, and strolls about otherwise. */
export const SCARED = 28;
export const STROLL = 2.2;
/** Hunger goes from 0 to 1 at this rate a second, and this many times quicker while he is running. */
export const HUNGER = 1 / 45;
export const RUN_HUNGER = 4;
/** Seconds he sits eating. */
export const EAT_TIME = 25;
/** How often he picks a Burger Barn over a Chicken Shack. */
export const BURGER_SHARE = 0.7;
/** While eating he only runs if the dog comes this close. */
export const EATING_SCARED = 5;

/** The poop bazooka: seconds between shots, how fast and far a poop flies, and how close one has to land. */
export const RELOAD = 1.4;
export const SHELL_SPEED = 18;
export const SHELL_RANGE = 34;
export const SPLASH = 3;
/** How wide it looks either side of where the camera points for the mailman to aim at. */
export const AIM_ARC = 0.6;

export interface Chase {
  /** How fast he runs from you, always a little slower than a dog. */
  speed: number;
  /** How far away he starts. */
  head: number;
}

export function chaseAt(n: number): Chase {
  return { speed: Math.min(7.2, 5.6 + n * 0.12), head: Math.min(90, 40 + n * 4) };
}

export type MailmanMind = "stroll" | "flee" | "lunch" | "eating";

export type ChaseEvent =
  | { type: "splat"; x: number; y: number; z: number }
  | { type: "miss"; x: number; y: number; z: number }
  | { type: "shoot" }
  | { type: "board" }
  | { type: "leave" }
  | { type: "climb"; who: "dog" | "mailman" }
  | { type: "jump"; who: "dog" | "mailman" }
  | { type: "bark" }
  | { type: "spooked" }
  | { type: "hungry"; food: Restaurant["kind"] }
  | { type: "eating" }
  | { type: "honk"; x: number; z: number }
  | { type: "eek"; x: number; z: number }
  | { type: "bump" }
  | { type: "door"; x: number; z: number };

export interface Shell {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  left: number;
}

export interface ChaseGame {
  n: number;
  rules: Chase;
  town: Town;
  dog: Body;
  mailman: Body;
  mind: MailmanMind;
  /** 0 just fed, 1 off to lunch. */
  hunger: number;
  /** Where he is walking to, and the turns of the roads on the way. */
  route: Array<{ x: number; z: number }>;
  /** The restaurant he is going to or eating in. */
  lunch: Restaurant | null;
  eating: number;
  cars: Array<{ car: Vehicle; paint: number }>;
  riding: Vehicle | null;
  /** The town going about its day: cars on the roads, people on the pavements. */
  traffic: Traffic[];
  walkers: Walker[];
  shells: Shell[];
  cool: number;
  done: boolean;
  events: ChaseEvent[];
  clock: number;
  rnd: () => number;
}

export interface ChaseInput {
  move: { x: number; z: number };
  jump: boolean;
  act: boolean;
  /** The bazooka button, and where the camera looks for it to aim. */
  fire: boolean;
  aimYaw: number;
}

export function newChase(n: number): ChaseGame {
  const rules = chaseAt(n);
  const town = layoutTown(0xc4a5e + n);
  const rnd = rng(0x3a11 + n);
  const dog = body(town.start.x, town.start.z, town.start.yaw);
  // He starts at the crossing nearest the head start, ahead of the dog.
  const spot = [...town.crossings].sort((a, b) => Math.abs(Math.hypot(a.x - dog.x, a.z - dog.z) - rules.head) - Math.abs(Math.hypot(b.x - dog.x, b.z - dog.z) - rules.head))[Math.floor(rnd() * 2)]!;
  const mailman = body(spot.x, spot.z, 0);
  const cars = town.cars.map((c, i) => ({ car: makeVehicle(i, "jeep", "blue", c.x, c.z, c.yaw, { mark: 2, fire: false }), paint: c.paint }));
  return { n, rules, town, dog, mailman, mind: "stroll", hunger: 0.3, route: [], lunch: null, eating: 0, cars, riding: null, traffic: makeTraffic(town.roads, 16, 0x7a + n), walkers: makeWalkers(town.blocks, 0x9e + n), shells: [], cool: 0, done: false, events: [], clock: 0, rnd };
}

/** The car close enough to jump into. */
export function carNear(g: ChaseGame): Vehicle | null {
  if (g.dog.y > 0.5) return null;
  return g.cars.find((c) => c.car.wreck < 0 && canBoard(c.car, g.dog))?.car ?? null;
}

/** What the action button does: get into or out of a car, or up a ladder. */
export function chaseOffer(g: ChaseGame): "out" | "car" | "ladder" | null {
  if (g.riding) return "out";
  if (g.dog.climbing) return null;
  if (carNear(g)) return "car";
  if (ladderAt(g.town, g.dog)) return "ladder";
  return null;
}

/** The restaurant a point is inside, if any. */
export function insideOf(town: Town, x: number, z: number): Restaurant | null {
  return town.restaurants.find((r) => Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2) ?? null;
}

/** The dog can see him: near enough, nothing in the way, and him not hidden behind a restaurant's walls. */
export function seen(g: ChaseGame): boolean {
  const m = g.mailman;
  const d = g.riding ?? g.dog;
  if (Math.hypot(m.x - d.x, m.z - d.z) > 45) return false;
  const inside = insideOf(g.town, m.x, m.z);
  if (inside && inside !== insideOf(g.town, d.x, d.z)) return false;
  return clearShot(g.town, d.x, d.z, m.x, m.z, Math.max(m.y, 0) + 1, (g.riding ? 0 : g.dog.y) + 1);
}

export function stepChase(g: ChaseGame, dt: number, input: ChaseInput): void {
  g.events = [];
  if (g.done) return;
  g.clock += dt;
  g.cool -= dt;
  const wasIn = insideOf(g.town, g.dog.x, g.dog.z);
  dogStep(g, dt, input);
  const isIn = g.riding ? null : insideOf(g.town, g.dog.x, g.dog.z);
  if (isIn && isIn !== wasIn) g.events.push({ type: "door", x: g.dog.x, z: g.dog.z });
  for (const c of g.cars) if (c.car !== g.riding) drive(c.car, { throttle: 0, steer: 0 }, dt, g.town);
  townStep(g, dt, input);
  if (input.fire && g.cool <= 0) shoot(g, input.aimYaw);
  shellStep(g, dt);
  if (!g.done) mailmanStep(g, dt);
}

function dogStep(g: ChaseGame, dt: number, input: ChaseInput): void {
  const dog = g.dog;
  if (g.riding) {
    const car = g.riding;
    drive(car, steerToward(car, input.move), dt, g.town);
    Object.assign(dog, { x: car.x, z: car.z, y: 0, yaw: car.yaw });
    if (input.jump) g.events.push({ type: "bark" });
    if (input.act) {
      g.riding = null;
      car.manned = false;
      const side = SPECS.jeep.radius + 0.8;
      dog.x = car.x - Math.cos(car.yaw) * side;
      dog.z = car.z + Math.sin(car.yaw) * side;
      g.events.push({ type: "leave" });
    }
    return;
  }
  if (input.act) {
    const what = chaseOffer(g);
    if (what === "car") {
      g.riding = carNear(g);
      g.riding!.manned = true;
      g.events.push({ type: "board" });
      return;
    }
    if (what === "ladder") {
      climb(dog, ladderAt(g.town, dog)!);
      g.events.push({ type: "climb", who: "dog" });
    }
  }
  if (input.jump && dog.ground && !dog.climbing) g.events.push({ type: "jump", who: "dog" });
  move(g.town, dog, input.move, DOG_SPEED, input.jump, dt);
}

/** The traffic and the people; cars stop for anyone in the road, and nobody walks through a car. */
function townStep(g: ChaseGame, dt: number, input: ChaseInput): void {
  const d = g.dog;
  const m = g.mailman;
  const inTheWay: Array<{ x: number; z: number }> = [];
  if (g.riding) inTheWay.push(g.riding);
  else if (d.y < 0.5) inTheWay.push(d);
  if (m.y < 0.5) inTheWay.push(m);
  for (const c of stepTraffic(g.traffic, townRoads(g.town.roads, g.town.halfW), g.clock, dt, inTheWay).honks) {
    const at = carAt(c);
    g.events.push({ type: "honk", x: at.x, z: at.z });
  }
  const charging = g.riding ? { x: g.riding.x, z: g.riding.z, speed: Math.abs(g.riding.speed) } : { x: d.x, z: d.z, speed: Math.hypot(input.move.x, input.move.z) > 0.1 && d.y < 0.5 ? DOG_SPEED : 0 };
  for (const w of stepWalkers(g.walkers, dt, g.town.halfW, [charging])) {
    const at = walkerAt(w, g.town.halfW);
    g.events.push({ type: "eek", x: at.x, z: at.z });
  }
  for (const c of g.traffic) {
    const at = carAt(c);
    if (g.riding) {
      const r = g.riding;
      const dist = Math.hypot(r.x - at.x, r.z - at.z);
      if (dist < 3.4 && dist > 1e-3) {
        r.x = at.x + ((r.x - at.x) / dist) * 3.4;
        r.z = at.z + ((r.z - at.z) / dist) * 3.4;
        if (Math.abs(r.speed) > 2) g.events.push({ type: "bump" });
        r.speed *= 0.3;
      }
    }
    for (const b of [d, m]) {
      if (b.y > 0.5 || (b === d && g.riding)) continue;
      const dist = Math.hypot(b.x - at.x, b.z - at.z);
      if (dist < 1.6 && dist > 1e-3) {
        b.x = at.x + ((b.x - at.x) / dist) * 1.6;
        b.z = at.z + ((b.z - at.z) / dist) * 1.6;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// The poop bazooka

function shoot(g: ChaseGame, aimYaw: number): void {
  const d = g.riding ?? g.dog;
  const y = (g.riding ? 1.2 : g.dog.y) + 0.7;
  const m = g.mailman;
  let yaw = aimYaw;
  const to = yawTo(d.x, d.z, m.x, m.z);
  if (seen(g) && Math.hypot(m.x - d.x, m.z - d.z) < SHELL_RANGE && Math.abs(wrap(to - aimYaw)) < AIM_ARC) yaw = to;
  g.cool = RELOAD;
  g.shells.push({ x: d.x + Math.sin(yaw) * 0.6, y, z: d.z + Math.cos(yaw) * 0.6, vx: Math.sin(yaw) * SHELL_SPEED, vz: Math.cos(yaw) * SHELL_SPEED, left: SHELL_RANGE });
  g.events.push({ type: "shoot" });
}

function shellStep(g: ChaseGame, dt: number): void {
  const m = g.mailman;
  for (const s of g.shells) {
    const steps = Math.ceil((SHELL_SPEED * dt) / 0.3);
    for (let k = 0; k < steps && s.left > 0; k++) {
      s.x += (s.vx * dt) / steps;
      s.z += (s.vz * dt) / steps;
      s.left -= (SHELL_SPEED * dt) / steps;
      // It drops a little as it goes, down to the roof or road under it.
      s.y = Math.max(floorAt(g.town, s.x, s.z, s.y) + 0.3, s.y - 0.4 * (dt / steps));
      const hitHim = Math.hypot(m.x - s.x, m.z - s.z) < 0.8 && Math.abs(m.y + 0.9 - s.y) < 1.2;
      const hitWall = solidAt(g.town, s.x, s.z, s.y) || Math.abs(s.x) > g.town.halfW || Math.abs(s.z) > g.town.halfL;
      if (!hitHim && !hitWall && s.left > 0) continue;
      s.left = 0;
      if (Math.hypot(m.x - s.x, m.z - s.z) < SPLASH && Math.abs(m.y - s.y) < 2.5) {
        g.done = true;
        g.events.push({ type: "splat", x: s.x, y: s.y, z: s.z });
      } else g.events.push({ type: "miss", x: s.x, y: s.y, z: s.z });
    }
  }
  g.shells = g.shells.filter((s) => s.left > 0);
}

// ---------------------------------------------------------------------------
// The mailman

const HEADINGS = 16;

function mailmanStep(g: ChaseGame, dt: number): void {
  const m = g.mailman;
  const d = g.riding ?? g.dog;
  const town = g.town;
  const dist = Math.hypot(m.x - d.x, m.z - d.z);
  if (m.climbing) {
    move(town, m, { x: 0, z: 0 }, 0, false, dt);
    return;
  }
  g.hunger = Math.min(1, g.hunger + HUNGER * dt * (g.mind === "flee" ? RUN_HUNGER : 1));

  // What he is up to.
  const scaredAt = g.mind === "eating" ? EATING_SCARED : g.mind === "lunch" ? SCARED / 3 : SCARED;
  if (g.mind !== "flee" && dist < scaredAt && seen(g)) {
    g.mind = "flee";
    g.route = [];
    g.events.push({ type: "spooked" });
  } else if (g.mind === "flee" && dist > SCARED * 1.6) {
    g.mind = "stroll";
    g.route = [];
  }
  if ((g.mind === "stroll" || (g.mind === "flee" && dist > SCARED)) && g.hunger >= 1) {
    const burgers = town.restaurants.filter((r) => r.kind === "burger");
    const chickens = town.restaurants.filter((r) => r.kind === "chicken");
    const pool = g.rnd() < BURGER_SHARE || !chickens.length ? burgers : chickens;
    g.lunch = pool[Math.floor(g.rnd() * pool.length)]!;
    g.mind = "lunch";
    g.route = routeTo(town, m, g.lunch.door).concat([{ x: g.lunch.door.x, z: g.lunch.door.z + 3 }, g.lunch.seat]);
    g.events.push({ type: "hungry", food: g.lunch.kind });
  }

  if (g.mind === "eating") {
    m.moving = false;
    g.eating -= dt;
    if (g.eating <= 0) {
      g.mind = "stroll";
      g.hunger = 0;
      g.route = [g.lunch!.door];
    }
    return;
  }
  if (g.mind === "flee") {
    flee(g, d, dt);
    return;
  }
  if (!g.route.length) {
    if (g.mind === "lunch") {
      g.mind = "eating";
      g.eating = EAT_TIME;
      g.events.push({ type: "eating" });
      return;
    }
    const c = town.crossings[Math.floor(g.rnd() * town.crossings.length)]!;
    g.route = routeTo(town, m, c);
  }
  const next = g.route[0]!;
  if (Math.hypot(next.x - m.x, next.z - m.z) < 0.8) {
    g.route.shift();
    return;
  }
  steerTo(g, next, g.mind === "lunch" ? STROLL * 1.6 : STROLL, dt);
}

/** Along the roads: to the nearest crossing, down one road and along another to the crossing nearest the goal, then to it. */
export function routeTo(town: Town, from: { x: number; z: number }, to: { x: number; z: number }): Array<{ x: number; z: number }> {
  const near = (p: { x: number; z: number }): { x: number; z: number } => town.crossings.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a));
  const a = near(from);
  const b = near(to);
  return [a, { x: b.x, z: a.z }, b, to];
}

/** Toward a point, edging round whatever is in the way. */
function steerTo(g: ChaseGame, to: { x: number; z: number }, speed: number, dt: number): void {
  const m = g.mailman;
  const yaw = yawTo(m.x, m.z, to.x, to.z);
  let best = yaw;
  if (blocked(g, m, Math.sin(yaw), Math.cos(yaw))) {
    let bestD = Infinity;
    for (let i = 0; i < HEADINGS; i++) {
      const a = (i / HEADINGS) * Math.PI * 2;
      if (blocked(g, m, Math.sin(a), Math.cos(a))) continue;
      const dd = Math.hypot(m.x + Math.sin(a) * 2 - to.x, m.z + Math.cos(a) * 2 - to.z);
      if (dd < bestD) {
        bestD = dd;
        best = a;
      }
    }
  }
  move(g.town, m, { x: Math.sin(best), z: Math.cos(best) }, speed, false, dt);
  m.yaw = turnToward(m.yaw, best, 10 * dt);
}

/**
 * Running away: of sixteen headings, the one whose spot a few metres on is
 * furthest from the dog, without running into a wall. On a roof he keeps to
 * the roofs, jumping a gap where there is roof beyond it; on the street he
 * makes for a ladder when one is near and the dog is not between him and it.
 */
function flee(g: ChaseGame, d: { x: number; z: number; y?: number }, dt: number): void {
  const m = g.mailman;
  const town = g.town;
  const dist = Math.hypot(m.x - d.x, m.z - d.z);
  const speed = g.rules.speed;
  const dogY = g.riding ? 0 : g.dog.y;
  if (m.y < 0.5) {
    const l = town.ladders.find((x) => Math.hypot(x.x - m.x, x.z - m.z) < 9 && Math.hypot(x.x - d.x, x.z - d.z) > dist);
    if (l && Math.hypot(l.x - m.x, l.z - m.z) < 1.2) {
      climb(m, l);
      g.events.push({ type: "climb", who: "mailman" });
      return;
    }
    if (l) {
      const yaw = yawTo(m.x, m.z, l.x, l.z);
      move(town, m, { x: Math.sin(yaw), z: Math.cos(yaw) }, speed, false, dt);
      return;
    }
  }
  let best = { score: -Infinity, yaw: 0, jump: false };
  for (let i = 0; i < HEADINGS; i++) {
    const yaw = (i / HEADINGS) * Math.PI * 2;
    const sx = Math.sin(yaw);
    const sz = Math.cos(yaw);
    let score = Math.hypot(m.x + sx * 4 - d.x, m.z + sz * 4 - d.z);
    if (blocked(g, m, sx, sz)) score -= 20;
    let jump = false;
    if (m.y > 0.5) {
      const edge = floorAt(town, m.x + sx * 1.2, m.z + sz * 1.2, m.y) < m.y - 0.5;
      if (edge) {
        const beyond = floorAt(town, m.x + sx * 4.5, m.z + sz * 4.5, m.y + 0.3);
        if (beyond > m.y - 1.2) jump = true;
        // Dropping to the street is a last resort, unless the dog is up here with him.
        else score -= Math.abs(dogY - m.y) < 1 ? 2 : 15;
      }
    }
    if (score > best.score) best = { score, yaw, jump };
  }
  const jumpNow = best.jump && m.ground && floorAt(town, m.x + Math.sin(best.yaw) * 0.8, m.z + Math.cos(best.yaw) * 0.8, m.y) < m.y - 0.5;
  if (jumpNow) g.events.push({ type: "jump", who: "mailman" });
  move(town, m, { x: Math.sin(best.yaw), z: Math.cos(best.yaw) }, dist < 6 || best.jump ? speed : speed * 0.9, jumpNow, dt);
}

function blocked(g: ChaseGame, m: Body, sx: number, sz: number): boolean {
  const test = body(m.x, m.z, 0);
  test.y = m.y;
  move(g.town, test, { x: sx, z: sz }, 10, false, 0.1);
  return Math.hypot(test.x - m.x, test.z - m.z) < 0.5;
}
