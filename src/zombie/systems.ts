import { turnToward, yawTo } from "../gods/bearing";
import { blast, pickTarget, stepBullets, type Impact, type Target } from "../army/combat";
import { clearShot, pushOut, rng } from "../army/missions";
import { canBoard, damage, drive, makeVehicle, SPECS, steerToward } from "../army/vehicles";
import { shoot } from "../army/weapons";
import { layoutCity, onStreet, PAD_R, streetsOf, type Level } from "./city";
import { alive, World, type Entity } from "./ecs";
import { START_PACK, supplyIn, WEAPONS } from "./weapons";
import { kindFor, nextMind, ZOMBIES, type ZombieKind } from "./zombies";

/**
 * The escape, as systems: each function below does one job for every entity
 * that has the parts it needs, in a fixed order every tick. None of it draws
 * anything, so a test can play a whole level without a screen.
 */

export const HERO_HEARTS = 6;
export const HERO_SPEED = 6.5;
/** Seconds after a bite before the next one counts, so a crowd costs a heart at a time. */
export const HURT_TIME = 0.8;
/** How wide auto-aim looks either side of where the camera points. */
export const AIM_ARC = 0.9;
/** Seconds a zombie lies there once knocked down, before it is gone. */
export const DOWN_TIME = 3;
/** Zombies further than this from you stand still, so a big city costs nothing for the streets you are not in. */
export const SLEEP = 110;
/** Seconds a noise hangs in the air for zombies to come to it. */
export const NOISE_TIME = 1.5;
/** How loud the horn is next to a gunshot, and seconds between honks. */
export const HORN = 1.6;
export const HORN_EVERY = 1.2;
/** A car this fast knocks a zombie flat; a brute only slows it down. */
export const RUN_OVER = 4;
/** No more than this many zombies at once, however many hordes come. */
export const MAX_ZOMBIES = 70;
/** How close you walk to a crate to open it. */
export const CRATE_REACH = 1.8;
/** Cars that still run are a little tougher and quicker than an army jeep's first mark. */
export const CAR_MARK = 2;

export interface PlayerInput {
  /** Which way to walk or drive, already turned to the camera. Length up to 1. */
  move: { x: number; z: number };
  /** Where the camera looks, which is where auto-aim looks. */
  aimYaw: number;
  firing: boolean;
  act: boolean;
  swap: boolean;
}

export const IDLE: PlayerInput = { move: { x: 0, z: 0 }, aimYaw: Math.PI, firing: false, act: false, swap: false };

// ---------------------------------------------------------------------------
// Setting up

export function setupWorld(level: Level): World {
  const city = layoutCity(level);
  const w = new World(city);
  const rnd = rng(level.seed ^ 0x2b1e);
  w.add({
    kind: "hero",
    place: { x: city.start.x, y: 0, z: city.start.z, yaw: city.start.yaw },
    moving: false,
    health: { hp: HERO_HEARTS, max: HERO_HEARTS, down: -1, shield: 0 },
    arms: { pack: START_PACK.map((s) => ({ ...s })), held: 0, cool: 0, shot: 9 },
    riding: null,
  });
  for (const p of city.walkers) zombie(w, kindFor(level.runners, rnd), p.x, p.z, rnd() * Math.PI * 2);
  // The brutes wait in the north half, between you and the helicopter.
  const { xs, zs } = streetsOf(city.halfW, city.halfL);
  for (let i = 0, tries = 0; i < level.brutes && tries < 200; tries++) {
    const p = onStreet(rnd, xs, zs, city.halfW, city.halfL);
    if (p.z > 0) continue;
    zombie(w, "brute", p.x, p.z, 0);
    i++;
  }
  for (const c of city.cars) {
    const car = makeVehicle(0, "jeep", "blue", c.x, c.z, c.yaw, { mark: CAR_MARK, fire: false });
    const e = w.add({ kind: "car", place: car, moving: false, car, paint: c.paint });
    car.id = e.id;
  }
  city.crates.forEach((c, i) => w.add({ kind: "crate", place: { x: c.x, y: 0, z: c.z, yaw: 0 }, moving: false, supply: supplyIn(i) }));
  w.nextHorde = level.hordeEvery;
  return w;
}

function zombie(w: World, kind: ZombieKind, x: number, z: number, yaw: number): Entity {
  const s = ZOMBIES[kind];
  return w.add({
    kind: "zombie",
    place: { x, y: 0, z, yaw },
    moving: false,
    health: { hp: s.hp, max: s.hp, down: -1, shield: 0 },
    zombie: { kind, mind: "wander", goal: null, searching: 0, cool: 0 },
  });
}

// ---------------------------------------------------------------------------
// The tick

export function stepWorld(w: World, dt: number, input: PlayerInput, rnd: () => number): void {
  w.events = [];
  if (w.result) return;
  w.clock += dt;
  if (w.noise) w.noise.age += dt;
  playerSystem(w, dt, input, rnd);
  zombieSystem(w, dt, rnd);
  carSystem(w, dt);
  spacingSystem(w);
  bulletSystem(w, dt);
  supplySystem(w);
  hordeSystem(w, dt, rnd);
  escapeSystem(w);
  cleanupSystem(w);
}

/** Something loud: every zombie within its own hearing of it, times how loud, comes to look. */
export function makeNoise(w: World, x: number, z: number, loud = 1): void {
  w.noise = { x, z, r: loud, age: 0 };
}

// --- You

function playerSystem(w: World, dt: number, input: PlayerInput, rnd: () => number): void {
  const hero = w.hero();
  const h = hero.health!;
  const arms = hero.arms!;
  h.shield = Math.max(0, h.shield - dt);
  arms.cool -= dt;
  arms.shot += dt;
  if (!alive(hero)) return;

  if (input.swap) swapWeapon(hero);
  if (input.act) {
    if (hero.riding) getOut(w, hero);
    else {
      const car = nearestCar(w);
      if (car) {
        hero.riding = car;
        car.car!.manned = true;
      }
    }
  }

  const ride = hero.riding;
  if (ride) {
    const car = ride.car!;
    drive(car, steerToward(car, input.move), dt, w.city);
    Object.assign(hero.place, { x: car.x, y: 0, z: car.z, yaw: car.yaw });
    // In a car, Fire is the horn: every zombie for streets around comes.
    if (input.firing && arms.cool <= 0) {
      arms.cool = HORN_EVERY;
      makeNoise(w, car.x, car.z, HORN);
      w.emit({ type: "horn", x: car.x, z: car.z });
    }
    return;
  }

  const p = hero.place;
  const len = Math.hypot(input.move.x, input.move.z);
  hero.moving = len > 0.1;
  if (len > 0.1 && !input.firing) p.yaw = turnToward(p.yaw, Math.atan2(input.move.x, input.move.z), 12 * dt);
  if (input.firing) p.yaw = turnToward(p.yaw, input.aimYaw, 14 * dt);
  const q = pushOut(w.city, p.x + input.move.x * HERO_SPEED * dt, p.z + input.move.z * HERO_SPEED * dt, 0.45);
  p.x = q.x;
  p.z = q.z;
  if (input.firing && arms.cool <= 0) useWeapon(w, hero, input.aimYaw, rnd);
}

export function swapWeapon(e: Entity): void {
  const a = e.arms!;
  for (let i = 1; i <= a.pack.length; i++) {
    const next = (a.held + i) % a.pack.length;
    if (a.pack[next]!.ammo !== 0) {
      a.held = next;
      return;
    }
  }
}

/** Fire whatever is in hand, auto-aimed at the nearest zombie in front of the camera. */
function useWeapon(w: World, hero: Entity, aimYaw: number, rnd: () => number): void {
  const arms = hero.arms!;
  const slot = arms.pack[arms.held]!;
  const spec = WEAPONS[slot.weapon];
  if (slot.ammo === 0) return;
  arms.cool = spec.rate;
  arms.shot = 0;
  if (slot.ammo !== null) slot.ammo--;
  const p = hero.place;
  if (spec.heals > 0) {
    const h = hero.health!;
    h.hp = Math.min(h.max, h.hp + spec.heals);
    w.emit({ type: "heal", x: p.x, z: p.z });
  } else {
    const t = pickTarget(p, aimYaw, AIM_ARC, spec.range, zombieBodies(w), w.city);
    if (t) p.yaw = yawTo(p.x, p.z, t.x, t.z);
    const reach = spec.lob ? 18 : 40;
    const to = t ? { x: t.x, y: spec.lob ? 0 : t.y + t.h * 0.6, z: t.z } : { x: p.x + Math.sin(aimYaw) * reach, y: spec.lob ? 0 : 1.2, z: p.z + Math.cos(aimYaw) * reach };
    const from = { x: p.x + Math.sin(p.yaw) * 0.9, y: spec.lob ? 1.8 : 1.35, z: p.z + Math.cos(p.yaw) * 0.9 };
    for (let i = 0; i < spec.pellets; i++) w.bullets.push(shoot(spec, from, to, { team: "blue", id: hero.id }, rnd));
    w.emit({ type: "shot", x: p.x, z: p.z, loud: spec.pellets > 1, lob: spec.lob });
    if (!spec.lob) makeNoise(w, p.x, p.z);
  }
  if (slot.ammo === 0) swapWeapon(hero);
}

/** The car close enough to climb into, if any. */
export function nearestCar(w: World): Entity | null {
  const hero = w.hero();
  let best: Entity | null = null;
  let bestD = Infinity;
  for (const e of w.with("car")) {
    if (!canBoard(e.car, hero.place)) continue;
    const d = Math.hypot(e.place.x - hero.place.x, e.place.z - hero.place.z);
    if (d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

/** Out of the driver's door, onto whatever bit of street is free beside it. */
export function getOut(w: World, hero: Entity): void {
  const ride = hero.riding;
  if (!ride) return;
  const v = ride.car!;
  hero.riding = null;
  v.manned = false;
  const side = SPECS[v.kind].radius + 0.9;
  const p = pushOut(w.city, v.x - Math.cos(v.yaw) * side, v.z + Math.sin(v.yaw) * side, 0.45);
  Object.assign(hero.place, { x: p.x, y: 0, z: p.z, yaw: v.yaw });
}

// --- The dead

function zombieSystem(w: World, dt: number, rnd: () => number): void {
  const hero = w.hero();
  const ride = hero.riding;
  const me = ride ? ride.place : hero.place;
  const heroUp = alive(hero);
  const { xs, zs } = streetsOf(w.city.halfW, w.city.halfL);
  for (const e of w.with("zombie", "health")) {
    e.moving = false;
    if (e.health.down >= 0) {
      e.health.down += dt;
      continue;
    }
    const b = e.zombie;
    const s = ZOMBIES[b.kind];
    const p = e.place;
    const d = Math.hypot(me.x - p.x, me.z - p.z);
    if (d > SLEEP) continue;
    b.cool -= dt;

    const sees = heroUp && d < s.sight && clearShot(w.city, p.x, p.z, me.x, me.z);
    const n = w.noise;
    const heard = !!n && n.age < NOISE_TIME && Math.hypot(n.x - p.x, n.z - p.z) < s.hear * n.r;
    b.mind = nextMind(b.mind, sees, heard, b.searching);
    if (sees) {
      b.goal = { x: me.x, z: me.z };
      b.searching = 0;
    } else if (heard) {
      b.goal = { x: n!.x, z: n!.z };
      b.searching = 0;
    }
    if (b.mind === "search") b.searching += dt;
    if (b.mind === "wander" && (!b.goal || Math.hypot(b.goal.x - p.x, b.goal.z - p.z) < 1.5 || rnd() < dt * 0.05)) {
      // Shamble off somewhere along the streets nearby.
      const to = onStreet(rnd, xs, zs, w.city.halfW, w.city.halfL);
      const k = Math.min(1, 25 / Math.max(1, Math.hypot(to.x - p.x, to.z - p.z)));
      b.goal = { x: p.x + (to.x - p.x) * k, z: p.z + (to.z - p.z) * k };
    }

    const speed = b.mind === "wander" ? s.wander : s.speed;
    const reach = s.reach + (ride ? SPECS[ride.car!.kind].radius : 0.45);
    if (b.goal && !(b.mind === "hunt" && d < reach * 0.8)) {
      const dist = Math.hypot(b.goal.x - p.x, b.goal.z - p.z);
      if (dist > 0.5) step(w, e, yawTo(p.x, p.z, b.goal.x, b.goal.z), Math.min(dist, speed * dt), rnd);
    }
    if (b.mind === "hunt") p.yaw = turnToward(p.yaw, yawTo(p.x, p.z, me.x, me.z), 6 * dt);

    // A bite: on you, or on the car you are in.
    if (b.mind === "hunt" && heroUp && d < reach && b.cool <= 0) {
      b.cool = s.rate;
      w.emit({ type: "bite", id: e.id, x: p.x, z: p.z });
      if (ride) {
        if (damage(ride.car!, s.bite)) wreck(w, ride);
        else w.emit({ type: "hurt", id: ride.id });
      } else harmHero(w, s.bite);
    }
  }
}

/** One stride toward a heading, sliding round whatever is in the way, or edging round it to one side. */
function step(w: World, e: Entity, yaw: number, len: number, rnd: () => number): void {
  const p = e.place;
  const r = 0.4 * ZOMBIES[e.zombie!.kind].size;
  for (const turn of [0, 0.9, -0.9, 1.6, -1.6]) {
    const a = yaw + turn * (rnd() < 0.5 ? 1 : -1);
    const q = pushOut(w.city, p.x + Math.sin(a) * len, p.z + Math.cos(a) * len, r);
    const moved = Math.hypot(q.x - p.x, q.z - p.z);
    if (moved > len * 0.4) {
      p.x = q.x;
      p.z = q.z;
      p.yaw = turnToward(p.yaw, a, 0.3);
      e.moving = true;
      return;
    }
  }
}

/** Whatever a bullet can hit: every zombie still standing. */
export function zombieBodies(w: World): Array<Target & { e: Entity }> {
  const out: Array<Target & { e: Entity }> = [];
  for (const e of w.with("zombie", "health")) {
    if (e.health.down >= 0) continue;
    const s = ZOMBIES[e.zombie.kind].size;
    out.push({ id: e.id, team: "red", x: e.place.x, z: e.place.z, y: 0, r: 0.45 * s, h: 1.8 * s, e });
  }
  return out;
}

export function harmZombie(w: World, e: Entity, amount: number, by: "shot" | "car"): void {
  const h = e.health!;
  if (h.down >= 0 || amount <= 0) return;
  h.hp = Math.max(0, h.hp - amount);
  // Shot and still standing, it knows where you are.
  const z = e.zombie!;
  const me = w.hero().place;
  z.mind = "hunt";
  z.goal = { x: me.x, z: me.z };
  if (h.hp > 0) {
    w.emit({ type: "hurt", id: e.id });
    return;
  }
  h.down = 0;
  w.emit({ type: "down", id: e.id, by });
}

export function harmHero(w: World, amount: number): void {
  const hero = w.hero();
  const h = hero.health!;
  if (h.down >= 0 || h.shield > 0) return;
  h.hp = Math.max(0, h.hp - amount);
  h.shield = HURT_TIME;
  w.emit({ type: "hurt", id: hero.id });
  if (h.hp > 0) return;
  h.down = 0;
  w.result ??= { won: false, why: "The zombies got you." };
}

// --- Cars

function carSystem(w: World, dt: number): void {
  const hero = w.hero();
  for (const e of w.with("car")) {
    const v = e.car;
    if (e !== hero.riding) drive(v, { throttle: 0, steer: 0 }, dt, w.city);
    if (v.wreck >= 0 || Math.abs(v.speed) < RUN_OVER) continue;
    // Running them over: a walker or a runner goes flat, a brute stops the car dead and dents it.
    const r = SPECS[v.kind].radius;
    for (const z of w.with("zombie", "health")) {
      if (z.health.down >= 0) continue;
      const s = ZOMBIES[z.zombie.kind];
      if (Math.hypot(z.place.x - v.x, z.place.z - v.z) > r + 0.45 * s.size) continue;
      if (z.zombie.kind === "brute") {
        harmZombie(w, z, 3, "car");
        v.speed *= 0.2;
        if (damage(v, 1)) wreck(w, e);
        else w.emit({ type: "hurt", id: e.id });
      } else harmZombie(w, z, 99, "car");
    }
  }
}

function wreck(w: World, e: Entity): void {
  const v = e.car!;
  if (v.wreck < 0) damage(v, 999);
  w.emit({ type: "wreck", id: e.id });
  w.emit({ type: "boom", x: v.x, y: 0, z: v.z, r: 4 });
  makeNoise(w, v.x, v.z, 1.3);
  const hero = w.hero();
  if (hero.riding === e) {
    getOut(w, hero);
    harmHero(w, 1);
  }
}

// --- Nobody stands inside anybody else

function spacingSystem(w: World): void {
  const hero = w.hero();
  const me = hero.place;
  const zs = w.with("zombie", "health").filter((z) => z.health.down < 0 && Math.hypot(z.place.x - me.x, z.place.z - me.z) < SLEEP);
  const cars = w.with("car");
  for (let i = 0; i < zs.length; i++) {
    const a = zs[i]!;
    const ra = 0.4 * ZOMBIES[a.zombie.kind].size;
    for (let j = i + 1; j < zs.length; j++) {
      const b = zs[j]!;
      const rb = 0.4 * ZOMBIES[b.zombie.kind].size;
      apart(a.place, b.place, ra + rb);
    }
    if (!hero.riding) push(a.place, me, ra + 0.45);
    for (const c of cars) push(a.place, c.place, SPECS[c.car.kind].radius + ra);
  }
  if (!hero.riding) for (const c of cars) push(me, c.place, SPECS[c.car.kind].radius + 0.45);

  function push(p: { x: number; z: number }, from: { x: number; z: number }, r: number): void {
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    if (d >= r || d < 1e-4) return;
    p.x = from.x + ((p.x - from.x) / d) * r;
    p.z = from.z + ((p.z - from.z) / d) * r;
  }
  function apart(a: { x: number; z: number }, b: { x: number; z: number }, r: number): void {
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d >= r || d < 1e-4) return;
    const k = (r - d) / d / 2;
    const dx = (a.x - b.x) * k;
    const dz = (a.z - b.z) * k;
    a.x += dx;
    a.z += dz;
    b.x -= dx;
    b.z -= dz;
  }
}

// --- Bullets

function bulletSystem(w: World, dt: number): void {
  const all = zombieBodies(w);
  for (const impact of stepBullets(w.bullets, dt, w.city, all)) land(w, impact, all);
}

function land(w: World, impact: Impact, all: Array<Target & { e: Entity }>): void {
  const b = impact.bullet;
  if (b.splash > 0) {
    w.emit({ type: "boom", x: impact.x, y: impact.y, z: impact.z, r: b.splash });
    makeNoise(w, impact.x, impact.z, 1.3);
  } else w.emit({ type: "spark", x: impact.x, y: impact.y, z: impact.z, hit: impact.hit !== null });
  for (const { target, damage: amount } of blast(impact, all)) harmZombie(w, (target as Target & { e: Entity }).e, amount, "shot");
}

// --- Supplies: walk into a crate and whatever is inside is yours

function supplySystem(w: World): void {
  const hero = w.hero();
  if (hero.riding || !alive(hero)) return;
  for (const c of w.with("supply")) {
    if (Math.hypot(c.place.x - hero.place.x, c.place.z - hero.place.z) > CRATE_REACH) continue;
    w.remove(c);
    const pack = hero.arms!.pack;
    const have = pack.find((k) => k.weapon === c.supply.weapon);
    if (have) have.ammo = (have.ammo ?? 0) + c.supply.ammo;
    else pack.push({ ...c.supply });
    w.emit({ type: "supply", what: c.supply, x: c.place.x, z: c.place.z });
  }
}

// --- Hordes: every so often more of the dead come in from the edge of the city, already after you

function hordeSystem(w: World, dt: number, rnd: () => number): void {
  w.nextHorde -= dt;
  if (w.nextHorde > 0) return;
  const level = w.city.level;
  w.nextHorde = level.hordeEvery;
  const standing = w.with("zombie", "health").filter((z) => z.health.down < 0).length;
  const size = Math.min(level.hordeSize, MAX_ZOMBIES - standing);
  if (size <= 0) return;
  const me = w.hero().place;
  // A street crossing out of sight, but not so far that they never arrive; failing that, the nearest one past sight.
  const far = w.city.crossings.filter((c) => Math.hypot(c.x - me.x, c.z - me.z) > 45);
  const near = far.filter((c) => Math.hypot(c.x - me.x, c.z - me.z) < 85);
  const pool = near.length ? near : far.sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)).slice(0, 1);
  const at = pool[Math.floor(rnd() * pool.length)];
  if (!at) return;
  for (let i = 0; i < size; i++) {
    const p = pushOut(w.city, at.x + (rnd() * 2 - 1) * 3, at.z + (rnd() * 2 - 1) * 3, 0.4);
    const z = zombie(w, kindFor(level.runners, rnd), p.x, p.z, 0);
    z.zombie!.mind = "search";
    z.zombie!.goal = { x: me.x, z: me.z };
  }
  w.emit({ type: "horde", size });
}

// --- The helicopter

function escapeSystem(w: World): void {
  const hero = w.hero();
  if (!alive(hero)) return;
  const p = hero.riding ? hero.riding.place : hero.place;
  if (Math.hypot(p.x - w.city.pad.x, p.z - w.city.pad.z) < PAD_R) w.result = { won: true, why: "You made it to the helicopter!" };
}

// --- The knocked down lie still a moment, then are gone

function cleanupSystem(w: World): void {
  for (const e of w.entities.filter((x) => x.kind === "zombie" && x.health!.down > DOWN_TIME)) w.remove(e);
}
