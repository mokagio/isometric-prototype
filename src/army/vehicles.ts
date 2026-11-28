import { turnToward, wrap, yawTo } from "../gods/bearing";
import type { Team } from "./combat";
import { afloat, pushOut, viaBridge, type Layout, type River, type VehicleKind } from "./missions";

export interface Spec {
  label: string;
  /** Top speed forward, metres a second. */
  speed: number;
  /** Slowest a plane can fly and stay up. */
  stall: number;
  reverse: number;
  accel: number;
  /** Radians a second at full lock. */
  turn: number;
  hp: number;
  /** Height it flies at with somebody at the controls, or 0 for the ground. */
  cruise: number;
  radius: number;
  /** Seconds between shots. */
  rate: number;
  damage: number;
  shotSpeed: number;
  splash: number;
  /** Where the eye sits, for the camera to ride behind. */
  height: number;
  /** Sails on the sea and nowhere else. */
  floats: boolean;
  /** How far the computer will shoot with it. */
  range: number;
}

export const SPECS: Record<VehicleKind, Spec> = {
  jeep: { label: "Jeep", speed: 22, stall: 0, reverse: 9, accel: 16, turn: 2.0, hp: 4, cruise: 0, radius: 1.6, rate: 0.12, damage: 1, shotSpeed: 75, splash: 0, height: 1.8, floats: false, range: 46 },
  tank: { label: "Tank", speed: 9, stall: 0, reverse: 5, accel: 7, turn: 1.6, hp: 8, cruise: 0, radius: 2.3, rate: 1.3, damage: 3, shotSpeed: 55, splash: 4, height: 2.6, floats: false, range: 40 },
  heli: { label: "Helicopter", speed: 17, stall: 0, reverse: 8, accel: 10, turn: 1.8, hp: 5, cruise: 11, radius: 2.4, rate: 0.1, damage: 1, shotSpeed: 85, splash: 0, height: 2.4, floats: false, range: 56 },
  plane: { label: "Plane", speed: 36, stall: 20, reverse: 0, accel: 9, turn: 0.95, hp: 3, cruise: 26, radius: 2.6, rate: 0.7, damage: 4, shotSpeed: 0, splash: 6, height: 1.8, floats: false, range: 0 },
  boat: { label: "Gunboat", speed: 15, stall: 0, reverse: 6, accel: 9, turn: 1.4, hp: 6, cruise: 0, radius: 2.0, rate: 0.12, damage: 1, shotSpeed: 80, splash: 0, height: 2.2, floats: true, range: 50 },
  ship: { label: "Warship", speed: 7, stall: 0, reverse: 3, accel: 3.5, turn: 0.4, hp: 16, cruise: 0, radius: 5.5, rate: 1.8, damage: 2, shotSpeed: 50, splash: 4.5, height: 7, floats: true, range: 62 },
  sub: { label: "Submarine", speed: 11, stall: 0, reverse: 5, accel: 6, turn: 1.1, hp: 5, cruise: 0, radius: 2.0, rate: 1.6, damage: 5, shotSpeed: 32, splash: 4, height: 2.4, floats: true, range: 55 },
};

/** How deep a submarine runs while it is under way. */
export const DIVE = 2.2;
/** Seconds a submarine stays up after firing a torpedo, where anyone can see it and shoot it. */
export const SURFACE_TIME = 2.5;

/** A submarine under the water: nobody can see it or hit it. */
export function submerged(v: Pick<Vehicle, "kind" | "y">): boolean {
  return v.kind === "sub" && v.y < -1;
}

export type Ground = Pick<Layout, "halfW" | "halfL" | "circles" | "rects"> & { sea?: Layout["sea"]; river?: River };

/** How fast a flier climbs or sinks toward where it wants to be. */
export const CLIMB = 6;
/** How far past the map's edge a plane may go before it is turned back round. */
export const SKY_MARGIN = 20;

export interface Vehicle {
  id: number;
  kind: VehicleKind;
  team: Team;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Forward speed, negative in reverse. */
  speed: number;
  hp: number;
  cool: number;
  /** Someone is at the controls. */
  manned: boolean;
  /** Seconds since destroyed, or -1. */
  wreck: number;
  /** The tank turret's own heading. */
  turret: number;
  /** A plane's lean into a turn, for drawing. */
  bank: number;
  /** Which mark it is: 1 out of the box, up to `MAX_MARK` with upgrades from barrels. */
  mark: number;
  /** Fitted with a flamethrower in place of its gun. */
  fire: boolean;
}

/** What upgrades have made of a kind of vehicle so far. */
export interface Upgrades {
  mark: number;
  fire: boolean;
}

export const MAX_MARK = 3;
/** Only these can be fitted with a flamethrower, and only once they are the top mark. */
export const FIREABLE: VehicleKind[] = ["tank"];

export function makeVehicle(id: number, kind: VehicleKind, team: Team, x: number, z: number, yaw: number, up: Upgrades = { mark: 1, fire: false }): Vehicle {
  const v: Vehicle = { id, kind, team, x, y: 0, z, yaw, speed: 0, hp: 0, cool: 0, manned: false, wreck: -1, turret: yaw, bank: 0, mark: up.mark, fire: up.fire };
  v.hp = stats(v).hp;
  return v;
}

/**
 * A vehicle's numbers once its mark is counted: each mark past the first adds
 * half its armour again, one more point of damage, and a tenth more speed.
 */
export function stats(v: Pick<Vehicle, "kind" | "mark">): Spec {
  const s = SPECS[v.kind];
  const up = v.mark - 1;
  return { ...s, hp: s.hp + up * Math.ceil(s.hp / 2), damage: s.damage + up, speed: s.speed * (1 + 0.1 * up), stall: s.stall };
}

/** "Tank 2", or "Tank 3 with flamethrower". */
export function vehicleName(v: Pick<Vehicle, "kind" | "mark" | "fire">): string {
  return `${SPECS[v.kind].label} ${v.mark}${v.fire ? " 🔥" : ""}`;
}

/**
 * What an upgrade barrel does for a kind of vehicle: the next mark, and past
 * the top mark a flamethrower for those that can take one. Null when there is
 * nothing left to give it.
 */
export function upgrade(up: Upgrades, kind: VehicleKind): Upgrades | null {
  if (up.mark < MAX_MARK) return { ...up, mark: up.mark + 1 };
  if (FIREABLE.includes(kind) && !up.fire) return { ...up, fire: true };
  return null;
}

export function flies(v: Vehicle): boolean {
  return v.y > 1.5;
}

/**
 * One tick at the controls. Up on the stick is forward and sideways turns, for
 * every vehicle alike: a jeep or a tank turns with its speed, a helicopter on
 * the spot, and a plane never stops, so letting go just holds it level.
 */
export function drive(v: Vehicle, input: { throttle: number; steer: number }, dt: number, layout: Ground): void {
  if (v.wreck >= 0) {
    v.wreck += dt;
    v.speed = 0;
    return;
  }
  const s = stats(v);
  const th = v.manned ? input.throttle : 0;
  const st = v.manned ? input.steer : 0;
  v.cool -= dt;

  if (v.kind === "plane") {
    const airborne = v.y > 0.5;
    // On the runway it only goes faster; up in the air the stick sets the speed between stalling and flat out.
    const want = !v.manned ? Math.max(0, v.speed - 4) : airborne ? s.stall + (s.speed - s.stall) * (0.6 + 0.4 * Math.max(-1, th)) : th > 0.2 ? s.speed : 0;
    v.speed = approach(v.speed, want, s.accel * dt);
    const lift = v.speed >= s.stall * 0.9;
    const aim = v.manned && lift ? s.cruise : 0;
    if (v.manned || airborne) v.y = approach(v.y, aim, (lift ? CLIMB : CLIMB * 1.5) * dt);
    let steer = airborne ? st : 0;
    // Past the edge of the map, the plane comes round of its own accord.
    if (Math.abs(v.x) > layout.halfW + SKY_MARGIN || Math.abs(v.z) > layout.halfL + SKY_MARGIN) {
      steer = -Math.sign(wrap(yawTo(v.x, v.z, 0, 0) - v.yaw));
    }
    v.yaw = wrap(v.yaw - steer * s.turn * dt);
    v.bank = approach(v.bank, steer * 0.7, 2.5 * dt);
    v.x += Math.sin(v.yaw) * v.speed * dt;
    v.z += Math.cos(v.yaw) * v.speed * dt;
    if (!airborne) {
      const p = pushOut(layout, v.x, v.z, s.radius);
      if (Math.hypot(p.x - v.x, p.z - v.z) > 0.01) v.speed *= 0.3;
      v.x = p.x;
      v.z = p.z;
    }
    return;
  }

  if (v.kind === "heli") {
    v.y = approach(v.y, v.manned ? s.cruise : 0, CLIMB * dt);
    const up = v.y > 2;
    const want = up ? (th >= 0 ? th * s.speed : th * s.reverse) : 0;
    v.speed = approach(v.speed, want, s.accel * dt);
    if (v.y > 0.5) v.yaw = wrap(v.yaw - st * s.turn * dt);
    v.bank = approach(v.bank, st * 0.25, 3 * dt);
    v.x += Math.sin(v.yaw) * v.speed * dt;
    v.z += Math.cos(v.yaw) * v.speed * dt;
    v.x = Math.max(-layout.halfW, Math.min(layout.halfW, v.x));
    v.z = Math.max(-layout.halfL, Math.min(layout.halfL, v.z));
    return;
  }

  if (s.floats) {
    // On the water there is nothing to hit but the shore, a bridge and the open sea's edge.
    const want = th >= 0 ? th * s.speed : th * s.reverse;
    v.speed = approach(v.speed, want, s.accel * dt);
    v.yaw = wrap(v.yaw - st * s.turn * Math.min(1, Math.abs(v.speed) / 3 + 0.3) * dt);
    const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
    const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
    if (afloat(layout, nx, nz, s.radius)) {
      v.x = nx;
      v.z = nz;
    } else {
      // Run aground: slide along the bank if there is water that way, and lose way.
      if (afloat(layout, nx, v.z, s.radius)) v.x = nx;
      else if (afloat(layout, v.x, nz, s.radius)) v.z = nz;
      v.speed *= 0.5;
    }
    if (v.kind === "sub") v.y = approach(v.y, Math.abs(v.speed) > 2 && v.cool < -SURFACE_TIME ? -DIVE : 0, 1.4 * dt);
    return;
  }

  const want = th >= 0 ? th * s.speed : th * s.reverse;
  v.speed = approach(v.speed, want, s.accel * dt);
  // A tank turns on its tracks; a jeep needs to be rolling, and turns the other way backing up.
  const grip = v.kind === "tank" ? 1 : Math.min(1, Math.abs(v.speed) / 4) * Math.sign(v.speed || 1);
  v.yaw = wrap(v.yaw - st * s.turn * grip * dt);
  const nx = v.x + Math.sin(v.yaw) * v.speed * dt;
  const nz = v.z + Math.cos(v.yaw) * v.speed * dt;
  const p = pushOut(layout, nx, nz, s.radius);
  // Driving into something stops you, rather than sliding along at full speed.
  if (Math.hypot(p.x - nx, p.z - nz) > 0.01) v.speed *= 0.6;
  v.x = p.x;
  v.z = p.z;
}

/**
 * Drive the way a soldier walks: push the stick the way you want to go (in
 * the world, already turned by the camera) and the vehicle swings round to
 * that heading and goes. A tank or helicopter only sets off once it is
 * roughly facing the right way; a jeep has to be rolling to turn at all,
 * and a plane only turns once it is off the ground.
 */
export function steerToward(v: Vehicle, move: { x: number; z: number }): { throttle: number; steer: number } {
  const len = Math.min(1, Math.hypot(move.x, move.z));
  if (len < 0.1) return { throttle: 0, steer: 0 };
  const off = wrap(Math.atan2(move.x, move.z) - v.yaw);
  const steer = -Math.max(-1, Math.min(1, off * 2));
  // A jeep or a plane keeps going while it turns; a tank or a helicopter swings round first.
  const throttle = v.kind === "jeep" || v.kind === "plane" || v.kind === "boat" || v.kind === "sub" ? len : len * Math.max(0, Math.cos(off));
  return { throttle, steer };
}

/** Turn a tank's turret toward something, at a turret's pace. */
export function aimTurret(v: Vehicle, target: { x: number; z: number } | null, dt: number): void {
  const want = target ? yawTo(v.x, v.z, target.x, target.z) : v.yaw;
  v.turret = turnToward(v.turret, want, 1.6 * dt);
}

/** Take damage; true if that destroyed it. */
export function damage(v: Vehicle, amount: number): boolean {
  if (v.wreck >= 0) return false;
  v.hp -= amount;
  if (v.hp > 0) return false;
  v.hp = 0;
  v.wreck = 0;
  v.manned = false;
  return true;
}

/** How close you must stand to climb in. */
export const BOARD = 4;

export function canBoard(v: Vehicle, who: { x: number; z: number }): boolean {
  return v.wreck < 0 && v.y < 1 && Math.hypot(v.x - who.x, v.z - who.z) < BOARD + SPECS[v.kind].radius * 0.5;
}

// ---------------------------------------------------------------------------
// Red tanks

/**
 * A red gunner's tick, for a tank or a battleship alike: roll toward the
 * nearest enemy, stop once in range, turn the turret round and fire. A ship
 * steers the same way and simply cannot leave the sea.
 */
export function thinkGunner(
  v: Vehicle,
  dt: number,
  foes: Array<{ x: number; z: number; y: number }>,
  home: { x: number; z: number },
  layout: Ground,
): { x: number; y: number; z: number } | null {
  let best: { x: number; z: number; y: number } | null = null;
  const range = SPECS[v.kind].range;
  let bestD = range + 12;
  for (const f of foes) {
    const d = Math.hypot(f.x - v.x, f.z - v.z);
    if (d < bestD) {
      best = f;
      bestD = d;
    }
  }
  v.manned = true;
  const target = best && bestD > range * 0.6 ? best : !best ? home : null;
  const goal = target && !SPECS[v.kind].floats ? viaBridge(layout.river, v, target) : target;
  let input = { throttle: 0, steer: 0 };
  if (goal && Math.hypot(goal.x - v.x, goal.z - v.z) > 3) {
    const off = wrap(yawTo(v.x, v.z, goal.x, goal.z) - v.yaw);
    input = { throttle: Math.abs(off) < 0.8 ? 0.6 : 0, steer: -Math.sign(off) * Math.min(1, Math.abs(off) * 2) };
  }
  drive(v, input, dt, layout);
  aimTurret(v, best, dt);
  if (!best || bestD > range || v.cool > 0) return null;
  if (Math.abs(wrap(yawTo(v.x, v.z, best.x, best.z) - v.turret)) > 0.1) return null;
  v.cool = SPECS[v.kind].rate * 2.6;
  return best;
}

function approach(a: number, b: number, step: number): number {
  if (Math.abs(b - a) <= step) return b;
  return a + Math.sign(b - a) * step;
}
