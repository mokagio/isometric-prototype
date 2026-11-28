import { turnToward, yawTo } from "../../gods/bearing";
import { corridorSpot, distances, nextStep, pushOut, type Floor } from "./floor";

/** Someone walking from one spot in the corridors to another, stopping a while at each: the janitor at his mopping, and the kids. */
export interface Walker {
  x: number;
  z: number;
  yaw: number;
  r: number;
  to: { x: number; z: number } | null;
  field: Int16Array | null;
  /** Seconds left standing still before picking somewhere new. */
  pause: number;
  moving: boolean;
}

export function makeWalker(x: number, z: number, r: number): Walker {
  return { x, z, yaw: 0, r, to: null, field: null, pause: 0, moving: false };
}

/** Head for `to` round the walls, at `speed`; true once there. */
export function walkTo(w: Walker, dt: number, floor: Floor, field: Int16Array, to: { x: number; z: number }, speed: number): boolean {
  const gap = Math.hypot(to.x - w.x, to.z - w.z);
  if (gap < 0.3) return true;
  const next = nextStep(floor, field, w.x, w.z, to.x, to.z, w.r);
  if (!next) return true;
  const want = yawTo(w.x, w.z, next.x, next.z);
  w.yaw = turnToward(w.yaw, want, 8 * dt);
  const step = Math.min(speed * dt, Math.hypot(next.x - w.x, next.z - w.z));
  const p = pushOut(floor, w.x + Math.sin(want) * step, w.z + Math.cos(want) * step, w.r);
  w.x = p.x;
  w.z = p.z;
  w.moving = true;
  return false;
}

/** Wander: walk to a random spot in the corridors, stand there for a pause drawn from `pause`, pick another. True on arriving. */
export function wander(w: Walker, dt: number, floor: Floor, rand: () => number, speed: number, pause: [number, number]): boolean {
  w.moving = false;
  if (w.pause > 0) {
    w.pause -= dt;
    return false;
  }
  if (!w.to || !w.field) {
    w.to = corridorSpot(floor, w.x, w.z, rand);
    if (!w.to) return false;
    w.field = distances(floor, w.to.x, w.to.z);
  }
  if (walkTo(w, dt, floor, w.field, w.to, speed)) {
    w.to = null;
    w.field = null;
    w.pause = pause[0] + rand() * (pause[1] - pause[0]);
    return true;
  }
  return false;
}
