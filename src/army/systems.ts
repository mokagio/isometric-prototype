import { turnToward, yawTo } from "../gods/bearing";
import { aimed, raidPlan, sendRaid, think } from "./brain";
import { CATCH, igniteNear, inFire, stepFires, wreckFire } from "./fire";
import { blast, drop, pickTarget, stepBullets, type Impact, type Target, type Team } from "./combat";
import { alive, World, type Entity, type Order } from "./ecs";
import { makeFlag, stepFlag, type Toucher } from "./flags";
import { layoutMission, MEDIC_REACH, pushOut, rng, settle, stairsBlock, stride, support, toShore, viaBridge, type Mission, type Shed, type VehicleKind } from "./missions";
import { squadSize } from "./ranks";
import { aimTurret, canBoard, damage, drive, flies, makeVehicle, SPECS, stats, steerToward, submerged, thinkGunner, upgrade, type Upgrades } from "./vehicles";
import { heroPack, lootIn, redRole, roleWeapon, ROLES, shoot, squadRole, WEAPONS, type RoleId, type WeaponId, type WeaponSpec } from "./weapons";

/**
 * The battle, as systems: each function below does one job for every entity
 * that has the parts it needs, in a fixed order every tick. None of it draws
 * anything, so a test can fight a whole battle without a screen.
 */

export const HERO_HEARTS = 6;
export const HERO_SPEED = 6.5;
/** Seconds after a hit before the next one counts, so a burst of fire costs one heart, not five. */
export const HURT_TIME = 0.55;
/** Standing by the medic tent heals a heart every this many seconds. */
export const REST_TIME = 2.2;
/** How close to the beach or a riverbank a gunboat must be to step off it; anything bigger, as close as its own size lets it. */
export const SHORE = 7;
/** How wide auto-aim looks either side of where the camera points. */
export const AIM_ARC = 0.9;
/** A parachute's fall, metres a second. */
export const CHUTE = 4;
/** Anyone stepping off a floor without one falls this fast. */
export const FALL = 11;
/** Seconds a knocked-out soldier lies there before vanishing. */
export const DOWN_TIME = 2.5;
/** Red is a worse shot than you, and slower to shoot again. */
export const RED_SPREAD = 0.05;
export const RED_PAUSE = 1.0;
/** Hearts lost when the vehicle you are in is blown up under you. */
export const WRECK_HURT = 2;

export interface PlayerInput {
  /** Which way to walk or drive, on the ground, already turned to the camera. Length up to 1. */
  move: { x: number; z: number };
  /** Where the camera looks, which is where auto-aim looks. */
  aimYaw: number;
  firing: boolean;
  act: boolean;
  swap: boolean;
  /** A weapon picked from the supply panel, by its place in the pack. */
  pick: number | null;
  /** A vehicle chosen in the hangar. */
  hangar: VehicleKind | null;
  order: Order | null;
}

/** How close you walk to a barrel to open it. */
export const LOOT_REACH = 1.6;
/** Seconds the hangar takes to fix up a vehicle that was blown up before you can take another. */
export const REFIT = 25;
/** How fast an aircraft rises out through the hangar roof, metres a second. */
export const LIFT = 7;
/** How high a plane climbs out of the hangar before it flies off on its own. */
export const LIFT_PLANE = 16;

export const IDLE: PlayerInput = { move: { x: 0, z: 0 }, aimYaw: Math.PI, firing: false, act: false, swap: false, pick: null, hangar: null, order: null };

// ---------------------------------------------------------------------------
// Setting up

export function setupWorld(m: Mission, wins: number, found: WeaponId[] = [], upgrades: Partial<Record<VehicleKind, Upgrades>> = {}): World {
  const layout = layoutMission(m);
  const w = new World(layout, m.era, { blue: makeFlag("blue", layout.blue), red: makeFlag("red", layout.red) });
  w.upgrades = structuredClone(upgrades);
  w.add({
    team: "blue",
    kind: "hero",
    place: { x: layout.start.x, y: 0, z: layout.start.z, yaw: layout.start.yaw },
    moving: false,
    health: { hp: HERO_HEARTS, max: HERO_HEARTS, down: -1, shield: 0 },
    arms: { pack: heroPack(m.era, wins, found), held: 0, cool: 0, shot: 9 },
    riding: null,
  });
  layout.guards.forEach((g, i) => soldier(w, "red", redRole(m.n, i), g.x, g.z, (i * 2.4) % (Math.PI * 2), 0));
  for (let i = 0; i < squadSize(wins); i++) {
    const spot = pushOut(layout, layout.start.x + (i % 2 ? 1.8 : -1.8), layout.start.z + 2.2 * (Math.floor(i / 2) + 1), 0.5);
    soldier(w, "blue", squadRole(i), spot.x, spot.z, Math.PI, i);
  }
  for (const v of layout.vehicles) vehicle(w, "blue", v.kind, v.x, v.z, v.yaw);
  for (const t of layout.redTanks) vehicle(w, "red", "tank", t.x, t.z, t.yaw);
  for (const t of layout.redShips) vehicle(w, "red", "ship", t.x, t.z, t.yaw);
  for (const t of layout.redSubs) vehicle(w, "red", "sub", t.x, t.z, t.yaw);
  const luck = rng(m.seed ^ 0xba55e1);
  layout.barrels.forEach((b, i) => w.add({ team: "blue", kind: "barrel", place: { x: b.x, y: b.y, z: b.z, yaw: 0 }, moving: false, loot: lootIn(i, luck) }));
  w.nextRaid = raidPlan(m.n).first;
  return w;
}

function soldier(w: World, team: Team, role: RoleId, x: number, z: number, yaw: number, slot: number): Entity {
  const spec = ROLES[role];
  return w.add({
    team,
    kind: "soldier",
    role,
    place: { x, y: 0, z, yaw },
    moving: false,
    health: { hp: spec.hp, max: spec.hp, down: -1, shield: 0 },
    arms: { pack: [{ weapon: roleWeapon(role, w.era), ammo: null }], held: 0, cool: 0, shot: 9 },
    brain: { mind: team === "red" ? "guard" : "squad", home: { x, z }, slot, spotted: 0, healed: 0 },
  });
}

function vehicle(w: World, team: Team, kind: VehicleKind, x: number, z: number, yaw: number): Entity {
  const car = makeVehicle(0, kind, team, x, z, yaw, team === "blue" ? w.upgrades[kind] : undefined);
  // A red tank remembers where it was parked, to roll back to when nobody is about.
  const brain = team === "red" ? { mind: "guard" as const, home: { x, z }, slot: 0, spotted: 0, healed: 0 } : undefined;
  const e = w.add({ team, kind: "vehicle", place: car, moving: false, car, brain });
  car.id = e.id;
  return e;
}

// ---------------------------------------------------------------------------
// The tick

/** Seconds into the hero's rest by their own flag. */
let rest = 0;

export function stepWorld(w: World, dt: number, input: PlayerInput, rnd: () => number): void {
  w.events = [];
  if (w.result) return;
  w.clock += dt;
  w.roof = Math.max(0, w.roof - dt);
  playerSystem(w, dt, input, rnd);
  raidSystem(w, dt);
  brainSystem(w, dt, rnd);
  vehicleSystem(w, dt, rnd);
  spacingSystem(w);
  bulletSystem(w, dt);
  flagSystem(w, dt);
  lootSystem(w);
  fireSystem(w, dt, rnd);
  burnSystem(w, dt);
  cleanupSystem(w);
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

  if (input.order) {
    w.order = input.order;
    if (input.order === "hold") for (const e of w.with("brain")) if (e.team === "blue") e.brain.home = { x: e.place.x, z: e.place.z };
  }
  if (input.swap) swapWeapon(hero);
  if (input.pick !== null && arms.pack[input.pick] && arms.pack[input.pick]!.ammo !== 0) arms.held = input.pick;
  if (input.hangar && !hero.riding && shedAt(w, hero.place)?.kinds.includes(input.hangar)) launchFromHangar(w, input.hangar);
  if (input.act) {
    if (hero.riding) {
      if (canLeave(w, hero.riding)) getOut(w, hero);
    }
    else {
      const car = boardable(w, hero);
      if (car) getIn(hero, car);
    }
  }

  const ride = hero.riding;
  if (ride?.launch) {
    // Rising up through the open roof: nothing to steer until it is out.
    const car = ride.car!;
    ride.launch.t += dt;
    w.roof = 2;
    car.y += LIFT * dt;
    const top = car.kind === "plane" ? LIFT_PLANE : SPECS[car.kind].cruise;
    if (car.y >= top) {
      car.y = top;
      if (car.kind === "plane") car.speed = SPECS.plane.stall + 6;
      ride.launch = undefined;
    }
    Object.assign(hero.place, { x: car.x, y: car.y, z: car.z, yaw: car.yaw });
    rest = 0;
    return;
  }
  if (ride) {
    const car = ride.car!;
    drive(car, steerToward(car, input.move), dt, w.layout);
    Object.assign(hero.place, { x: car.x, y: car.y, z: car.z, yaw: car.yaw });
    vehicleGun(w, ride, input, dt, rnd);
    rest = 0;
    return;
  }

  const p = hero.place;
  const len = Math.hypot(input.move.x, input.move.z);
  const carrying = w.flags.red.carrier === hero.id;
  const speed = HERO_SPEED * (carrying ? 0.9 : 1);
  if (len > 0.1 && !input.firing) p.yaw = turnToward(p.yaw, Math.atan2(input.move.x, input.move.z), 12 * dt);
  if (input.firing) p.yaw = turnToward(p.yaw, input.aimYaw, 14 * dt);
  settle(w.layout, p);
  stride(w.layout, p, p.x + input.move.x * speed * dt, p.z + input.move.z * speed * dt, 0.45);
  const floor = support(w.layout, p.x, p.z, p.y);
  if (p.y > floor) p.y = Math.max(floor, p.y - (hero.chute ? CHUTE : FALL) * dt);
  if (p.y <= floor) hero.chute = false;
  hero.moving = len > 0.1 && p.y <= floor;

  if (input.firing && arms.cool <= 0) useWeapon(w, hero, input.aimYaw, rnd);

  // Resting by the medic tent patches you up.
  if (h.hp < h.max && Math.hypot(p.x - w.layout.medic.x, p.z - w.layout.medic.z) < MEDIC_REACH) {
    rest += dt;
    if (rest >= REST_TIME) {
      rest = 0;
      h.hp++;
      w.emit({ type: "heal", id: hero.id, x: p.x, z: p.z });
    }
  } else rest = 0;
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

/** Fire whatever the hero has in hand: auto-aimed at the nearest red in front of the camera. */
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
    w.emit({ type: "heal", id: hero.id, x: p.x, z: p.z });
  } else {
    const t = pickTarget(p, aimYaw, AIM_ARC, spec.range, bodies(w).filter((b) => b.team === "red"), w.layout);
    if (t) p.yaw = yawTo(p.x, p.z, t.x, t.z);
    const reach = spec.lob ? 18 : 40;
    const to = t ? { x: t.x, y: t.y + (spec.lob ? 0 : t.h * 0.6), z: t.z } : { x: p.x + Math.sin(aimYaw) * reach, y: spec.lob ? 0 : 1.2, z: p.z + Math.cos(aimYaw) * reach };
    const from = { x: p.x + Math.sin(p.yaw) * 0.9, y: p.y + (spec.lob ? 1.8 : 1.35), z: p.z + Math.cos(p.yaw) * 0.9 };
    w.bullets.push(shoot(spec, from, to, { team: "blue", id: hero.id }, rnd));
    w.emit({ type: "shot", x: p.x, z: p.z, loud: spec.splash > 0, lob: spec.lob, flame: spec.burn > 0 });
  }
  // Out of something that runs out: back to the first thing in the pack.
  if (slot.ammo === 0) swapWeapon(hero);
}

function boardable(w: World, hero: Entity): Entity | null {
  if (hero.place.y > 0) return null;
  let best: Entity | null = null;
  let bestD = Infinity;
  for (const e of w.with("car")) {
    if (e.team !== "blue" || !canBoard(e.car, hero.place)) continue;
    const d = Math.hypot(e.place.x - hero.place.x, e.place.z - hero.place.z);
    if (d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

// --- The hangar

/** The hangar or garage someone is standing in, if either. */
export function shedAt(w: World, p: { x: number; z: number; y: number }): Shed | null {
  if (p.y >= 2) return null;
  for (const h of [w.layout.hangar, w.layout.garage]) if (Math.abs(p.x - h.x) < h.w / 2 && Math.abs(p.z - h.z) < h.d / 2) return h;
  return null;
}

export function inHangar(w: World, p: { x: number; z: number; y: number }): boolean {
  return shedAt(w, p) !== null;
}

/** Whether this mission has unlocked a kind of vehicle yet. */
export function unlocked(w: World, kind: VehicleKind): boolean {
  return w.layout.mission.vehicles.includes(kind);
}

/** Ready to take, or how many seconds until the one that was blown up is fixed. */
export function hangarStatus(w: World, kind: VehicleKind): { ready: true } | { ready: false; wait: number } {
  const wrecks = w.entities.filter((e) => e.car?.kind === kind && e.team === "blue" && e.car.wreck >= 0);
  const newest = Math.min(Infinity, ...wrecks.map((e) => e.car!.wreck));
  return newest < REFIT ? { ready: false, wait: Math.ceil(REFIT - newest) } : { ready: true };
}

/**
 * Take a vehicle out of the hangar with you at the controls. A plane or a
 * helicopter goes up through the roof; a jeep or a tank faces the doors. One
 * of that kind left standing about somewhere is sent back first.
 */
export function launchFromHangar(w: World, kind: VehicleKind): Entity | null {
  const h = [w.layout.hangar, w.layout.garage].find((s) => s.kinds.includes(kind));
  if (!h || !unlocked(w, kind) || !hangarStatus(w, kind).ready) return null;
  for (const old of w.entities.filter((e) => e.car?.kind === kind && e.team === "blue" && e.car.wreck < 0 && !e.car.manned)) w.remove(old);
  const air = kind === "plane" || kind === "heli";
  const car = vehicle(w, "blue", kind, h.x, h.z + (air ? 0 : 2), Math.PI);
  const hero = w.hero();
  hero.riding = car;
  car.car!.manned = true;
  if (air) {
    car.launch = { t: 0 };
    w.roof = 2;
  }
  Object.assign(hero.place, { x: car.place.x, z: car.place.z });
  return car;
}

/**
 * Anything afloat can only be left beside the beach or a riverbank, and a
 * submarine only once it is up; anything else, anywhere (a long way down
 * means a parachute).
 */
export function canLeave(w: World, ride: Entity): boolean {
  if (ride.launch) return false;
  const v = ride.car!;
  const s = SPECS[v.kind];
  if (!s.floats) return true;
  return v.y > -0.5 && toShore(w.layout, v.x, v.z) - s.radius < SHORE - SPECS.boat.radius;
}

export function nearestRide(w: World): Entity | null {
  return boardable(w, w.hero());
}

function getIn(hero: Entity, car: Entity): void {
  hero.riding = car;
  car.car!.manned = true;
}

/** Out of the side door, or with a parachute if that is a long way down. */
export function getOut(w: World, hero: Entity): void {
  const ride = hero.riding;
  if (!ride) return;
  const v = ride.car!;
  hero.riding = null;
  v.manned = false;
  const side = SPECS[v.kind].radius + 0.9;
  const p = pushOut(w.layout, v.x - Math.cos(v.yaw) * side, v.z + Math.sin(v.yaw) * side, 0.45);
  Object.assign(hero.place, { x: p.x, z: p.z, y: v.y > 2 ? v.y : 0, yaw: v.yaw });
  hero.chute = v.y > 2;
}

function vehicleGun(w: World, ride: Entity, input: PlayerInput, dt: number, rnd: () => number): void {
  const v = ride.car!;
  const s = stats(v);
  const reds = bodies(w).filter((b) => b.team === "red");
  const target = v.kind === "plane" ? null : pickTarget(v, v.kind === "tank" ? v.turret : input.aimYaw, AIM_ARC * 0.8, 56, reds, w.layout);
  if (v.kind === "tank") {
    if (target) aimTurret(v, target, dt);
    else v.turret = turnToward(v.turret, input.aimYaw, 1.6 * dt);
  }
  if (!input.firing || v.cool > 0) return;
  if (v.fire) {
    // A flamethrower in place of the gun: a stream of fire out of the barrel, reaching further than one carried by hand.
    const flame: WeaponSpec = { ...WEAPONS.flamer, range: 18, speed: 26 };
    v.cool = flame.rate;
    const heading = v.kind === "tank" ? v.turret : input.aimYaw;
    const to = target ? { x: target.x, y: target.y + 1, z: target.z } : { x: v.x + Math.sin(heading) * 18, y: 1, z: v.z + Math.cos(heading) * 18 };
    w.bullets.push(shoot(flame, muzzleOf(ride, heading), to, { team: "blue", id: v.id }, rnd));
    w.emit({ type: "shot", x: v.x, z: v.z, loud: false, flame: true });
    return;
  }
  v.cool = s.rate;
  if (v.kind === "plane") {
    if (v.y < 4) return;
    w.bullets.push(drop({ x: v.x, y: v.y, z: v.z, vx: Math.sin(v.yaw) * v.speed, vz: Math.cos(v.yaw) * v.speed }, "blue", v.id));
    return;
  }
  const heading = v.kind === "tank" ? v.turret : input.aimYaw;
  const from = muzzleOf(ride, heading);
  const low = v.kind === "sub" ? 0.6 : 1.2;
  const to = target ? { x: target.x, y: target.y + Math.min(target.h * 0.5, low), z: target.z } : { x: v.x + Math.sin(heading) * 50, y: v.kind === "heli" ? 0 : low, z: v.z + Math.cos(heading) * 50 };
  const gun: WeaponSpec = { ...WEAPONS.assault, damage: s.damage, speed: s.shotSpeed, splash: s.splash, spread: s.splash ? 0.005 : 0.03, range: 56 };
  w.bullets.push(shoot(gun, from, to, { team: "blue", id: v.id }, rnd));
  w.emit({ type: "shot", x: v.x, z: v.z, loud: s.splash > 0 });
}

/** Roughly where a vehicle's gun is: out front, a little up. */
export function muzzleOf(e: Entity, heading: number): { x: number; y: number; z: number } {
  const v = e.car!;
  const s = SPECS[v.kind];
  const reach = { tank: 4.4, heli: 2.4, ship: 6, boat: 2.2, jeep: 0.5, plane: 0.5, sub: 4.5 }[v.kind];
  // A torpedo leaves at the waterline, even from under it.
  const y = v.kind === "sub" ? 0.6 : v.y + (v.kind === "heli" ? 0.8 : s.height * 0.75);
  return { x: v.x + Math.sin(heading) * reach, y, z: v.z + Math.cos(heading) * reach };
}

// --- Red's raids

function raidSystem(w: World, dt: number): void {
  w.nextRaid -= dt;
  if (w.nextRaid > 0) return;
  const plan = raidPlan(w.layout.mission.n);
  w.nextRaid = plan.every;
  const sent = sendRaid(w, plan.size);
  if (sent > 0) w.emit({ type: "raid", size: sent });
}

// --- Soldiers

function brainSystem(w: World, dt: number, rnd: () => number): void {
  const all = bodies(w);
  const blueFoes = all.filter((b) => b.team === "red");
  const redFoes = all.filter((b) => b.team === "blue" && (!b.e.car || b.e.car.manned));
  for (const e of w.with("brain", "health", "arms")) {
    e.arms.shot += dt;
    e.arms.cool -= dt;
    e.moving = false;
    if (e.health.down >= 0) {
      e.health.down += dt;
      continue;
    }
    const intent = think(e, w, e.team === "red" ? redFoes : blueFoes, dt);
    const role = ROLES[e.role ?? "rifleman"];
    const p = e.place;
    let face: number | null = intent.aim ? yawTo(p.x, p.z, intent.aim.x, intent.aim.z) : null;
    if (intent.goal) {
      const d = Math.hypot(intent.goal.x - p.x, intent.goal.z - p.z);
      if (d > 1.2) {
        const via = viaBridge(w.layout.river, p, intent.goal);
        const want = yawTo(p.x, p.z, via.x, via.z);
        if (face === null) face = want;
        const step = Math.min(d, role.speed * intent.hurry * dt);
        stride(w.layout, p, p.x + Math.sin(want) * step, p.z + Math.cos(want) * step, 0.45);
        e.moving = true;
      }
    }
    settle(w.layout, p);
    const floor = support(w.layout, p.x, p.z, p.y);
    if (p.y > floor) p.y = Math.max(floor, p.y - FALL * dt);
    if (face !== null) p.yaw = turnToward(p.yaw, face, 7 * dt);
    // Your hurt, standing by the medic tent, get their hearts back one at a time.
    const h = e.health;
    if (e.team === "blue" && h.hp < h.max && Math.hypot(p.x - w.layout.medic.x, p.z - w.layout.medic.z) < MEDIC_REACH) {
      e.brain.healed += dt;
      if (e.brain.healed >= REST_TIME) {
        e.brain.healed = 0;
        h.hp++;
        w.emit({ type: "heal", id: e.id, x: p.x, z: p.z });
      }
    } else e.brain.healed = 0;
    if (intent.aim && e.arms.cool <= 0 && aimed(p, intent.aim)) {
      const spec = WEAPONS[e.arms.pack[0]!.weapon];
      const t = intent.aim;
      if (spec.lob && Math.hypot(t.x - p.x, t.z - p.z) > spec.range) continue;
      e.arms.cool = spec.rate + (e.team === "red" ? RED_PAUSE + spec.rate : 0.25) + rnd() * 0.5;
      e.arms.shot = 0;
      const from = { x: p.x, y: p.y + (spec.lob ? 1.8 : 1.35), z: p.z };
      w.bullets.push(shoot(spec, from, { x: t.x, y: t.y + (spec.lob ? 0 : t.h * 0.6), z: t.z }, e, rnd, e.team === "red" ? RED_SPREAD : 0.02));
      w.emit({ type: "shot", x: p.x, z: p.z, loud: false, lob: spec.lob });
    }
  }
}

// --- Vehicles

function vehicleSystem(w: World, dt: number, rnd: () => number): void {
  const hero = w.hero();
  for (const e of w.with("car")) {
    const v = e.car;
    if (e === hero.riding) continue;
    if (v.team === "red" && v.wreck < 0) {
      const ground = bodies(w).filter((b) => b.team === "blue" && b.y < 3 && (!b.e.car || b.e.car.manned));
      const aim = thinkGunner(v, dt, ground, e.brain?.home ?? w.layout.red, w.layout);
      if (aim) {
        const s = SPECS[v.kind];
        const shell: WeaponSpec = { ...WEAPONS.rifle, damage: v.kind === "sub" ? 3 : 2, speed: s.shotSpeed, splash: s.splash, spread: 0.03, range: s.range + 10 };
        w.bullets.push(shoot(shell, muzzleOf(e, v.turret), { x: aim.x, y: aim.y + 1, z: aim.z }, e, rnd));
        w.emit({ type: "shot", x: v.x, z: v.z, loud: true });
      }
      continue;
    }
    drive(v, { throttle: 0, steer: 0 }, dt, w.layout);
    // A plane left in the air comes down somewhere, and that is the end of it.
    if (v.kind === "plane" && v.wreck < 0 && !v.manned && v.y > 0 && v.y < 1) wreck(w, e);
  }
}

// --- Nobody stands inside anybody else

function spacingSystem(w: World): void {
  const people = w.entities.filter((e) => e.health && alive(e) && !e.riding);
  const cars = w.with("car").filter((e) => e.car.y < 2);
  for (const a of people) {
    for (const b of people) {
      if (a === b || b.kind === "hero" || Math.abs(a.place.y - b.place.y) > 1.5) continue;
      push(b.place, a.place, 0.9);
    }
    if (a.place.y > 2) continue;
    for (const c of cars) push(a.place, c.place, SPECS[c.car.kind].radius + 0.5);
  }
  function push(p: { x: number; y: number; z: number }, from: { x: number; z: number }, r: number): void {
    const d = Math.hypot(p.x - from.x, p.z - from.z);
    if (d < r && d > 1e-4) {
      const x = from.x + ((p.x - from.x) / d) * r;
      const z = from.z + ((p.z - from.z) / d) * r;
      if (stairsBlock(w.layout, x, z, p.y)) return;
      p.x = x;
      p.z = z;
    }
  }
}

// --- Bullets and what they hit

export interface Body extends Target {
  e: Entity;
}

/** Everything a bullet can hit right now. */
export function bodies(w: World): Body[] {
  const out: Body[] = [];
  for (const e of w.entities) {
    if (!alive(e) || e.riding || (e.car && submerged(e.car))) continue;
    const p = e.place;
    if (e.car) {
      const s = SPECS[e.car.kind];
      const h = { plane: 3, heli: 3, ship: 7, boat: 2.6, jeep: 2.6, tank: 2.6, sub: 2.4 }[e.car.kind];
      out.push({ id: e.id, team: e.team, x: p.x, z: p.z, y: Math.max(0, p.y - 0.3), r: s.radius, h, e });
    } else out.push({ id: e.id, team: e.team, x: p.x, z: p.z, y: p.y, r: 0.45, h: 1.8, e });
  }
  return out;
}

function bulletSystem(w: World, dt: number): void {
  const all = bodies(w);
  for (const impact of stepBullets(w.bullets, dt, w.layout, all)) land(w, impact, all);
}

export function land(w: World, impact: Impact, all: Body[]): void {
  const b = impact.bullet;
  if (b.splash > 0) w.emit({ type: "boom", x: impact.x, y: impact.y, z: impact.z, r: b.splash });
  else w.emit({ type: "spark", x: impact.x, y: impact.y, z: impact.z, hit: impact.hit !== null });
  for (const { target, damage: amount } of blast(impact, all)) harm(w, (target as Body).e, amount);
  const hit = impact.hit as Body | null;
  if (b.burn > 0 && hit?.e.health) setAlight(w, hit.e, b.burn);
  // Flame that lands short of anyone sets whatever will burn there alight.
  if (b.burn > 0 && !hit) igniteNear(w.layout, w.fires, impact.x, impact.z);
}

/** Someone catches fire, or burns on for longer. */
function setAlight(w: World, e: Entity, seconds: number): void {
  if (!e.health || e.health.down >= 0) return;
  if (!e.burning) w.emit({ type: "ignite", id: e.id });
  e.burning = { left: Math.max(e.burning?.left ?? 0, seconds), tick: e.burning?.tick ?? 0 };
}

/** Damage lands on someone: hearts off a person, metal hearts off a vehicle. */
export function harm(w: World, e: Entity, amount: number): void {
  if (amount <= 0) return;
  if (e.car) {
    if (damage(e.car, amount)) wreck(w, e);
    else w.emit({ type: "hurt", id: e.id });
    return;
  }
  const h = e.health;
  if (!h || h.down >= 0 || h.shield > 0) return;
  h.hp = Math.max(0, h.hp - amount);
  if (e.kind === "hero") h.shield = HURT_TIME;
  w.emit({ type: "hurt", id: e.id });
  if (h.hp > 0) return;
  h.down = 0;
  w.emit({ type: "down", id: e.id });
  if (e.kind === "hero") w.result ??= { won: false, why: "You were knocked out." };
}

function wreck(w: World, e: Entity): void {
  const v = e.car!;
  if (v.wreck < 0) damage(v, 999);
  w.emit({ type: "wreck", id: e.id });
  w.emit({ type: "boom", x: v.x, y: v.y, z: v.z, r: 5 });
  wreckFire(w.fires, e.id, v, SPECS[v.kind].radius);
  const hero = w.hero();
  if (hero.riding === e) {
    getOut(w, hero);
    // Thrown clear of the flames, or the wreck would set you alight as well.
    const p = hero.place;
    const d = Math.hypot(p.x - v.x, p.z - v.z) || 1;
    const clear = SPECS[v.kind].radius + 1.8;
    const q = pushOut(w.layout, v.x + ((p.x - v.x) / d) * clear, v.z + ((p.z - v.z) / d) * clear, 0.45, p.y);
    p.x = q.x;
    p.z = q.z;
    harm(w, hero, WRECK_HURT);
  }
}

// --- The flags

function flagSystem(w: World, dt: number): void {
  const people: Toucher[] = [];
  for (const e of w.entities) {
    if (!e.health) continue;
    const p = e.riding ? e.riding.place : e.place;
    const high = e.riding ? flies(e.riding.car!) : false;
    people.push({ id: e.id, team: e.team, x: p.x, z: p.z, y: high ? 99 : p.y, alive: alive(e), carries: e.kind === "hero" || e.team === "red" });
  }
  for (const team of ["red", "blue"] as const) {
    const flag = w.flags[team];
    const goal = w.flags[team === "red" ? "blue" : "red"].home;
    const news = stepFlag(flag, people, goal, dt);
    if (!news) continue;
    w.emit({ type: "flag", what: news.news, team, by: news.by });
    if (news.news === "captured") {
      w.result ??= team === "red" ? { won: true, why: "You brought the red flag home." } : { won: false, why: "Red carried your flag back to their base." };
    }
  }
}

// --- Upgrade barrels: walk into one and whatever is inside is yours

function lootSystem(w: World): void {
  const hero = w.hero();
  if (hero.riding || !alive(hero)) return;
  for (const b of w.entities.filter((e) => e.kind === "barrel")) {
    if (Math.hypot(b.place.x - hero.place.x, b.place.z - hero.place.z) > LOOT_REACH || Math.abs(b.place.y - hero.place.y) > 1.2) continue;
    const loot = b.loot!;
    w.remove(b);
    if (loot.upgrade) {
      upgradeVehicles(w, loot.upgrade, b.place);
      continue;
    }
    const pack = hero.arms!.pack;
    const have = pack.find((k) => k.weapon === loot.weapon);
    if (!have) pack.push({ ...loot });
    else if (have.ammo !== null && loot.ammo !== null) have.ammo += loot.ammo;
    w.emit({ type: "loot", weapon: loot.weapon, ammo: loot.ammo, isNew: !have, x: b.place.x, z: b.place.z });
  }
}

/** A vehicle upgrade: the next mark (or a flamethrower) for that kind, there and then for any you already have out. */
export function upgradeVehicles(w: World, kind: VehicleKind, at: { x: number; z: number }): void {
  const now = w.upgrades[kind] ?? { mark: 1, fire: false };
  const next = upgrade(now, kind);
  w.emit({ type: "upgrade", kind, up: next, x: at.x, z: at.z });
  if (!next) return;
  w.upgrades[kind] = next;
  for (const e of w.entities) {
    const v = e.car;
    if (!v || v.kind !== kind || v.team !== "blue" || v.wreck >= 0) continue;
    const before = stats(v).hp;
    v.mark = next.mark;
    v.fire = next.fire;
    v.hp += stats(v).hp - before;
  }
}

// --- Fires: wrecks and anything the flamethrower lit burn down, spread, and set alight whoever walks into them

function fireSystem(w: World, dt: number, rnd: () => number): void {
  for (const f of w.fires) {
    const car = f.car === undefined ? undefined : w.get(f.car);
    if (car) Object.assign(f, { x: car.place.x, y: car.place.y, z: car.place.z });
  }
  const { out } = stepFires(w.layout, w.fires, dt, rnd);
  for (const thing of out) w.emit({ type: "scorched", thing });
  for (const e of w.entities) {
    if (!e.health || e.riding || !alive(e)) continue;
    if (w.fires.some((f) => inFire(f, e.place))) setAlight(w, e, CATCH);
  }
}

// --- Fire: whoever is burning loses a heart every second until it goes out

function burnSystem(w: World, dt: number): void {
  for (const e of w.entities) {
    const f = e.burning;
    if (!f) continue;
    if (!e.health || e.health.down >= 0 || f.left <= 0) {
      e.burning = undefined;
      continue;
    }
    f.left -= dt;
    f.tick += dt;
    if (f.tick >= 1) {
      f.tick = 0;
      harm(w, e, 1);
    }
  }
}

// --- The knocked out lie still a moment, then are gone

function cleanupSystem(w: World): void {
  for (const e of w.entities.filter((x) => x.kind === "soldier" && x.health!.down > DOWN_TIME)) w.remove(e);
}
