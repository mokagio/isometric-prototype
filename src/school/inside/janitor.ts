import { turnToward, yawTo } from "../../gods/bearing";
import { canSee, distances, type Floor } from "./floor";
import { makeWalker, walkTo, wander, type Walker } from "./wander";

/**
 * The janitor wanders the corridors mopping, stopping here and there, and
 * minds nobody until somebody walks mud down his clean floor. From then on he
 * chases you whenever he sees you, broom up — a little slower than you, so
 * running away works, and if he loses sight of you for long enough he gives
 * up and goes back to his mopping. Standing by a teacher keeps him off; if he
 * catches you, you're marched back to the front door.
 */
export type JanitorState = "mop" | "alert" | "chase" | "wait";

export interface Janitor extends Walker {
  state: JanitorState;
  /** Seconds in this state. */
  t: number;
  /** Seconds left in which he won't come after you, after a catch. */
  calm: number;
  /** Seconds since he last saw you, in a chase. */
  unseen: number;
  chaseField: Int16Array | null;
  chaseKey: string;
}

export const JANITOR_SPEED = 3.6;
export const MOP_SPEED = 1;
export const MOP_PAUSE: [number, number] = [2, 4.5];
export const JANITOR_R = 0.4;
/** How long he stands with the broom up, shouting, before he runs: the warning. */
export const ALERT_TIME = 1.2;
/** Close enough to grab you. */
export const CATCH = 0.95;
/** How far down a corridor he notices you, once he's after you. */
export const SIGHT = 11;
/** Out of his sight this long, and he gives up. */
export const LOSE_TIME = 4;
/** After marching you back he leaves you be this long. */
export const AFTER_CATCH_CALM = 5;
/** Next to a teacher you're safe, and he keeps this far off. */
export const SAFE_R = 3;
export const WAIT_GAP = 3.4;

export function makeJanitor(at: { x: number; z: number }): Janitor {
  return { ...makeWalker(at.x, at.z, JANITOR_R), state: "mop", t: 0, calm: 0, unseen: 0, chaseField: null, chaseKey: "" };
}

export type JanitorEvent = "alert" | "caught" | "wait" | "lost";

/** Make him notice you: the mud on his floor, or catching sight of you once he's after you. */
export function provoke(j: Janitor): void {
  if (j.state !== "mop") return;
  j.state = "alert";
  j.t = 0;
  j.to = null;
  j.field = null;
  j.pause = 0;
}

export interface Seen {
  x: number;
  z: number;
  /** Standing by a teacher. */
  safe: boolean;
  /** Whether he's after you at all yet: not until the mud. */
  wanted: boolean;
}

/** Move him on by `dt`. */
export function updateJanitor(j: Janitor, dt: number, floor: Floor, hero: Seen, rand: () => number): JanitorEvent[] {
  const events: JanitorEvent[] = [];
  j.t += dt;
  j.calm = Math.max(0, j.calm - dt);
  j.moving = false;
  const gap = Math.hypot(hero.x - j.x, hero.z - j.z);
  const sees = canSee(floor, j.x, j.z, hero.x, hero.z, SIGHT);
  switch (j.state) {
    case "mop":
      if (hero.wanted && j.calm <= 0 && sees && !hero.safe) {
        provoke(j);
        events.push("alert");
        break;
      }
      wander(j, dt, floor, rand, MOP_SPEED, MOP_PAUSE);
      break;
    case "alert":
      j.yaw = turnToward(j.yaw, yawTo(j.x, j.z, hero.x, hero.z), 8 * dt);
      if (j.t >= ALERT_TIME) {
        j.state = "chase";
        j.t = 0;
        j.unseen = 0;
      }
      break;
    case "wait":
      j.yaw = turnToward(j.yaw, yawTo(j.x, j.z, hero.x, hero.z), 6 * dt);
      if (!hero.safe) {
        j.state = "chase";
        j.t = 0;
        j.unseen = 0;
      }
      break;
    case "chase": {
      if (hero.safe && gap < WAIT_GAP) {
        j.state = "wait";
        j.t = 0;
        events.push("wait");
        break;
      }
      if (!hero.safe && gap < CATCH) {
        events.push("caught");
        settle(j, AFTER_CATCH_CALM);
        break;
      }
      j.unseen = sees ? 0 : j.unseen + dt;
      if (j.unseen > LOSE_TIME) {
        events.push("lost");
        settle(j, 0);
        break;
      }
      const key = `${Math.floor(hero.x)},${Math.floor(hero.z)},${floor.opened}`;
      if (key !== j.chaseKey || !j.chaseField) {
        j.chaseField = distances(floor, hero.x, hero.z);
        j.chaseKey = key;
      }
      walkTo(j, dt, floor, j.chaseField, hero, JANITOR_SPEED);
      break;
    }
  }
  return events;
}

/** Back to his mopping, where he is, leaving you be for `calm` seconds. */
export function settle(j: Janitor, calm: number): void {
  j.state = "mop";
  j.t = 0;
  j.calm = calm;
  j.to = null;
  j.field = null;
  j.pause = 1.5;
}
