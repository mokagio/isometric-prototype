import { turnToward, yawTo } from "../../gods/bearing";
import { canSee, CHEF_STOVE, distances, inCafe, inKitchen, type Floor } from "./floor";
import { makeWalker, walkTo, type Walker } from "./wander";

/**
 * The cafeteria's chef, angry at everything. He stirs at his stove with his
 * back to the room, and every so often turns round to glare at it. Catch his
 * eye in his kitchen, or with one of his cookies anywhere in his cafeteria,
 * and he comes after you with his rolling pin — quicker than the janitor but
 * still slower than you — as far as the cafeteria door and no further.
 */
export type ChefState = "stir" | "glare" | "alert" | "chase" | "home";

export interface Chef extends Walker {
  state: ChefState;
  /** Seconds in this state. */
  t: number;
  /** How long this stint at the stove lasts before he turns round. */
  stint: number;
  home: Int16Array | null;
  chaseField: Int16Array | null;
  chaseKey: string;
}

export const CHEF_SPEED = 4.4;
export const CHEF_R = 0.4;
/** How long he stirs before turning round, drawn from this range. */
export const STIR_TIME: [number, number] = [3, 6];
/** How long he stands glaring at the room. */
export const GLARE_TIME = 2;
/** Shouting and waving the rolling pin before he runs: the warning. */
export const CHEF_ALERT = 0.7;
export const CHEF_CATCH = 0.95;
/** How far across the cafeteria he can see. */
export const CHEF_SIGHT = 16;
/** How wide he sees, either side of straight ahead, once he turns round. */
export const CHEF_FOV = 1.2;
/** Close enough that he hears you behind him, back turned or not. */
export const CHEF_FEEL = 1.1;

export function makeChef(): Chef {
  return { ...makeWalker(CHEF_STOVE.x, CHEF_STOVE.z, CHEF_R), state: "stir", t: 0, stint: STIR_TIME[0], home: null, chaseField: null, chaseKey: "" };
}

export interface Kid {
  x: number;
  z: number;
  /** Holding one of his cookies. */
  cookie: boolean;
}

export type ChefEvent = "spotKitchen" | "spotCookie" | "caught" | "out";

/** Whether he notices you: in front of him and in sight, or right behind him. */
export function chefSees(c: Chef, floor: Floor, kid: Kid): boolean {
  const gap = Math.hypot(kid.x - c.x, kid.z - c.z);
  if (gap < CHEF_FEEL) return true;
  if (c.state === "stir") return false;
  let off = yawTo(c.x, c.z, kid.x, kid.z) - c.yaw;
  off = Math.atan2(Math.sin(off), Math.cos(off));
  return Math.abs(off) < CHEF_FOV && canSee(floor, c.x, c.z, kid.x, kid.z, CHEF_SIGHT);
}

/** Whether he'd mind you being where you are: in his kitchen, or anywhere in here with a cookie. */
export function trespassing(kid: Kid): boolean {
  return inKitchen(kid.x, kid.z) || (kid.cookie && inCafe(kid.x, kid.z));
}

/** Move him on by `dt`. */
export function updateChef(c: Chef, dt: number, floor: Floor, kid: Kid, rand: () => number): ChefEvent[] {
  const events: ChefEvent[] = [];
  c.t += dt;
  c.moving = false;
  const spot = (): void => {
    c.state = "alert";
    c.t = 0;
    events.push(inKitchen(kid.x, kid.z) && !kid.cookie ? "spotKitchen" : "spotCookie");
  };
  switch (c.state) {
    case "stir":
      c.yaw = turnToward(c.yaw, 0, 6 * dt);
      if (trespassing(kid) && chefSees(c, floor, kid)) spot();
      else if (c.t >= c.stint) {
        c.state = "glare";
        c.t = 0;
      }
      break;
    case "glare":
      c.yaw = turnToward(c.yaw, Math.PI, 5 * dt);
      if (trespassing(kid) && chefSees(c, floor, kid)) spot();
      else if (c.t >= GLARE_TIME) {
        c.state = "stir";
        c.t = 0;
        c.stint = STIR_TIME[0] + rand() * (STIR_TIME[1] - STIR_TIME[0]);
      }
      break;
    case "alert":
      c.yaw = turnToward(c.yaw, yawTo(c.x, c.z, kid.x, kid.z), 10 * dt);
      if (c.t >= CHEF_ALERT) {
        c.state = "chase";
        c.t = 0;
      }
      break;
    case "chase": {
      if (!inCafe(kid.x, kid.z)) {
        events.push("out");
        c.state = "home";
        c.t = 0;
        break;
      }
      if (Math.hypot(kid.x - c.x, kid.z - c.z) < CHEF_CATCH) {
        events.push("caught");
        c.state = "home";
        c.t = 0;
        break;
      }
      const key = `${Math.floor(kid.x)},${Math.floor(kid.z)}`;
      if (key !== c.chaseKey || !c.chaseField) {
        c.chaseField = distances(floor, kid.x, kid.z);
        c.chaseKey = key;
      }
      walkTo(c, dt, floor, c.chaseField, kid, CHEF_SPEED);
      break;
    }
    case "home":
      c.home ??= distances(floor, CHEF_STOVE.x, CHEF_STOVE.z);
      if (trespassing(kid) && chefSees(c, floor, kid)) {
        spot();
        break;
      }
      if (walkTo(c, dt, floor, c.home, CHEF_STOVE, CHEF_SPEED * 0.5)) {
        c.state = "stir";
        c.t = 0;
        c.stint = STIR_TIME[0] + rand() * (STIR_TIME[1] - STIR_TIME[0]);
      }
      break;
  }
  return events;
}

export const CHEF_KITCHEN = ["OI! What are you doing in MY kitchen?!", "OUT! OUT! OUT!"];
export const CHEF_COOKIE = ["My COOKIES! Come back here, you little thief!"];
export const CHEF_CAUGHT = ["Gotcha! I'll have THAT back.", "And OUT of my cafeteria!"];
export const CHEF_OUT = ["And STAY out!"];
/** What he grumbles when you wander into the dining hall. */
export const CHEF_GRUMBLE = ["Lunch isn't till twelve! Hmph.", "Don't you DARE touch my cookies."];
