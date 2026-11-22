import { wrap, yawTo } from "../gods/bearing";
import { formation, pickTarget, type Target } from "./combat";
import { alive, type Entity, type Mind, type Order, type World } from "./ecs";
import { MEDIC_REACH } from "./missions";
import { ROLES, type RoleSpec } from "./weapons";

/**
 * A computer soldier's mind is a state machine: it is always in exactly one
 * state, and each state has its own idea of where to go and whether to stop
 * and fight. `nextMind` is the only place a soldier changes state.
 *
 *   red:   guard ──raid sent──▶ raid ──got your flag──▶ carry
 *            ▲  ╲                 │ hurt                 │ dropped it
 *            │   ╲ flag stolen    ▼                      ▼
 *            │    ▶ chase      retreat ◀──────────────  raid
 *            └──── back home ◀───┘
 *
 *   blue:  squad — what it does is your order: follow, hold or charge.
 */

/** Red guards further than this from whoever stole their flag stay at their posts. */
export const ALARM_RANGE = 75;
/** Seconds between spotting someone and the first shot, so every fight starts with a moment to react. */
export const REACT = 0.9;

export function nextMind(e: Entity, w: World): Mind {
  const b = e.brain!;
  const h = e.health!;
  if (e.team === "blue") return "squad";
  const ours = w.flags.red;
  const theirs = w.flags.blue;
  switch (b.mind) {
    case "guard":
      if (ours.carrier !== null && near(e.place, ours, ALARM_RANGE)) return "chase";
      return "guard";
    case "chase":
      return ours.carrier !== null ? "chase" : "guard";
    case "raid":
      if (theirs.carrier === e.id) return "carry";
      if (h.hp < h.max && h.hp <= 1) return "retreat";
      return "raid";
    case "carry":
      return theirs.carrier === e.id ? "carry" : "raid";
    case "retreat":
      return near(e.place, b.home, 3) ? "guard" : "retreat";
    default:
      return b.mind;
  }
}

export interface Intent {
  /** Where to walk, or null to stand. */
  goal: { x: number; z: number } | null;
  /** Faster than a walk, for running home with a flag or catching up. */
  hurry: number;
  /** Who to shoot at, if anyone. */
  aim: Target | null;
}

/** What a soldier wants to do this tick, given the state it is in. */
export function think(e: Entity, w: World, foes: Target[], dt: number): Intent {
  const b = e.brain!;
  const role: RoleSpec = ROLES[e.role ?? "rifleman"];
  const p = e.place;
  b.mind = nextMind(e, w);

  // Running with a flag or running away, nobody stops to fight.
  if (b.mind === "carry") return { goal: w.flags.red.home, hurry: 1.15, aim: null };
  if (b.mind === "retreat") return { goal: b.home, hurry: 1.2, aim: null };

  const target = pickTarget(p, p.yaw, Math.PI * 2, role.sight, foes, w.layout);
  b.spotted = target ? b.spotted + dt : 0;

  // One of yours down to their last heart walks back to the medic tent, shooting as they go, and stays till they are well.
  const h = e.health!;
  if (e.team === "blue" && (h.hp <= 1 || (h.hp < h.max && near(p, w.layout.medic, MEDIC_REACH)))) {
    const there = near(p, w.layout.medic, MEDIC_REACH - 1);
    return { goal: there ? null : w.layout.medic, hurry: 1.2, aim: target && b.spotted >= REACT ? target : null };
  }

  let goal: { x: number; z: number } | null = null;
  let hurry = 1;
  const holding = e.team === "blue" && w.order === "hold";
  if (target) {
    const d = Math.hypot(target.x - p.x, target.z - p.z);
    if (d > role.keep && !holding) goal = target;
  } else if (e.team === "red") {
    if (b.mind === "chase") {
      const thief = w.get(w.flags.red.carrier ?? -1);
      goal = thief ? thief.place : b.home;
      hurry = 1.2;
    } else if (b.mind === "raid") {
      goal = w.flags.blue;
    } else goal = b.home;
  } else {
    // Your squad: a flag of ours lying on the ground comes first, then the order.
    const flag = w.flags.blue;
    const hero = w.hero().place;
    if (flag.dropped >= 0 && near(p, flag, 40)) goal = flag;
    else if (w.order === "follow") {
      goal = formation(hero, b.slot);
      if (!near(p, goal, 8)) hurry = 1.5;
    } else if (w.order === "hold") goal = b.home;
    else goal = { x: w.layout.red.x + ((b.slot % 3) - 1) * 4, z: w.layout.red.z + 4 };
  }
  return { goal, hurry, aim: target && b.spotted >= REACT ? target : null };
}

/** Whether a gun pointed along `yaw` from `from` is near enough on `to` to fire. */
export function aimed(from: { x: number; z: number; yaw: number }, to: { x: number; z: number }): boolean {
  return Math.abs(wrap(yawTo(from.x, from.z, to.x, to.z) - from.yaw)) < 0.25;
}

// ---------------------------------------------------------------------------
// Red's raids

/**
 * How red fights back: every so often a party of guards sets off to steal
 * your flag. Harder missions send them sooner, more often, and more of them.
 */
export function raidPlan(n: number): { first: number; every: number; size: number } {
  return {
    first: Math.max(25, 60 - n * 6),
    every: Math.max(30, 80 - n * 8),
    size: Math.min(5, 2 + Math.floor(n / 2)),
  };
}

/** Send the guards nearest your base, who are not already busy. Returns how many went. */
export function sendRaid(w: World, size: number): number {
  const blue = w.layout.blue;
  const free = w.entities
    .filter((e) => e.kind === "soldier" && e.team === "red" && e.brain?.mind === "guard" && alive(e))
    .sort((a, b) => Math.hypot(a.place.x - blue.x, a.place.z - blue.z) - Math.hypot(b.place.x - blue.x, b.place.z - blue.z))
    .slice(0, size);
  for (const e of free) e.brain!.mind = "raid";
  return free.length;
}

export function orderLabel(o: Order): string {
  return o === "follow" ? "Follow me!" : o === "hold" ? "Hold here!" : "Charge!";
}

function near(a: { x: number; z: number }, b: { x: number; z: number }, r: number): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) < r;
}
