import { turnToward } from "../gods/bearing";
import { pushOut } from "../army/missions";
import type { Ladder, Place } from "./town";

/**
 * Running, jumping, climbing and falling, for the dog and the mailman alike.
 * Heights are real here: a roof is somewhere to stand, the gap between two
 * roofs is a jump, and walking off an edge is a fall to the street.
 */

export const GRAVITY = 20;
export const JUMP_V = 7.2;
/** A step up this high is walked up without a jump. */
export const STEP = 0.45;
export const CLIMB_SPEED = 4.5;
/** How close to a ladder's foot counts as at it. */
export const LADDER_REACH = 1.4;

export interface Body {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vy: number;
  ground: boolean;
  moving: boolean;
  /** The ladder being climbed, or null. */
  climbing: Ladder | null;
}

export function body(x: number, z: number, yaw: number): Body {
  return { x, y: 0, z, yaw, vy: 0, ground: true, moving: false, climbing: null };
}

/** The highest thing to stand on under a point, no higher than a step above `y`. */
export function floorAt(p: Place, x: number, z: number, y: number): number {
  let best = 0;
  for (const r of p.rects) {
    if (r.kind !== "house" && r.kind !== "crate") continue;
    if (r.h > y + STEP || r.h <= best) continue;
    if (Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2) best = r.h;
  }
  return best;
}

/** The ladder whose foot is within reach, if standing on the ground. */
export function ladderAt(p: Place, b: Body): Ladder | null {
  if (b.y > 0.5) return null;
  return p.ladders.find((l) => Math.hypot(l.x - b.x, l.z - b.z) < LADDER_REACH) ?? null;
}

export function climb(b: Body, l: Ladder): void {
  b.climbing = l;
  b.x = l.x;
  b.z = l.z;
  b.yaw = l.yaw + Math.PI;
  b.vy = 0;
}

/** One tick: up the ladder if on one, otherwise run, maybe jump, and fall onto whatever is below. */
export function move(p: Place, b: Body, dir: { x: number; z: number }, speed: number, jump: boolean, dt: number, r = 0.4): void {
  if (b.climbing) {
    const l = b.climbing;
    b.y += CLIMB_SPEED * dt;
    b.moving = true;
    if (b.y >= l.top) {
      // Over the top and onto the roof.
      b.y = l.top;
      b.x = l.x - Math.sin(l.yaw) * 1.2;
      b.z = l.z - Math.cos(l.yaw) * 1.2;
      b.climbing = null;
      b.ground = true;
    }
    return;
  }
  const len = Math.hypot(dir.x, dir.z);
  b.moving = len > 0.1;
  if (b.moving) {
    const q = pushOut(p, b.x + dir.x * speed * dt, b.z + dir.z * speed * dt, r, b.y);
    b.x = q.x;
    b.z = q.z;
    b.yaw = turnToward(b.yaw, Math.atan2(dir.x, dir.z), 14 * dt);
  }
  if (jump && b.ground) {
    b.vy = JUMP_V;
    b.ground = false;
  }
  const floor = floorAt(p, b.x, b.z, b.y);
  if (b.ground && floor >= b.y - 0.05) {
    // Walking along, or up a step.
    b.y = floor;
    b.vy = 0;
    return;
  }
  b.vy -= GRAVITY * dt;
  b.y += b.vy * dt;
  b.ground = false;
  if (b.y <= floor) {
    b.y = floor;
    b.vy = 0;
    b.ground = true;
  }
}
