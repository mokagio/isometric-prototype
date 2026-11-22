import type { Team } from "./combat";

/**
 * Capture the flag, both ways round. A flag sits at home, is carried by
 * someone of the other team, or lies where its carrier fell until somebody
 * picks it up again: an enemy carries it on, a friend sends it home.
 */
export interface Flag {
  team: Team;
  home: { x: number; z: number };
  x: number;
  z: number;
  carrier: number | null;
  /** Seconds it has lain on the ground, or -1 if it is not lying anywhere. */
  dropped: number;
}

/** How close you must get to pick a flag up. */
export const GRAB = 2.4;
/** How close to your own flag counts as bringing theirs home. */
export const CAPTURE = 7;
/** A dropped flag nobody touches goes home by itself after this long. */
export const RETURN_TIME = 25;

export function makeFlag(team: Team, home: { x: number; z: number }): Flag {
  return { team, home: { ...home }, x: home.x, z: home.z, carrier: null, dropped: -1 };
}

/** Somebody who could touch a flag this tick. */
export interface Toucher {
  id: number;
  team: Team;
  x: number;
  z: number;
  y: number;
  alive: boolean;
  /** Whether they are allowed to carry an enemy flag at all. */
  carries: boolean;
}

export type FlagNews = "taken" | "dropped" | "returned" | "captured";

/**
 * One tick of a flag. `goal` is where its carrier's team must bring it: their
 * own flag's home.
 */
export function stepFlag(f: Flag, people: Toucher[], goal: { x: number; z: number }, dt: number): { news: FlagNews; by: number | null } | null {
  if (f.carrier !== null) {
    const c = people.find((p) => p.id === f.carrier);
    if (!c || !c.alive) {
      f.carrier = null;
      f.dropped = 0;
      return { news: "dropped", by: c?.id ?? null };
    }
    f.x = c.x;
    f.z = c.z;
    if (c.y < 4 && Math.hypot(c.x - goal.x, c.z - goal.z) < CAPTURE) {
      const by = f.carrier;
      sendHome(f);
      return { news: "captured", by };
    }
    return null;
  }
  for (const p of people) {
    if (!p.alive || p.y > 3 || Math.hypot(p.x - f.x, p.z - f.z) > GRAB) continue;
    if (p.team !== f.team && p.carries) {
      f.carrier = p.id;
      f.dropped = -1;
      return { news: "taken", by: p.id };
    }
    if (p.team === f.team && f.dropped >= 0) {
      sendHome(f);
      return { news: "returned", by: p.id };
    }
  }
  if (f.dropped >= 0) {
    f.dropped += dt;
    if (f.dropped >= RETURN_TIME) {
      sendHome(f);
      return { news: "returned", by: null };
    }
  }
  return null;
}

function sendHome(f: Flag): void {
  f.x = f.home.x;
  f.z = f.home.z;
  f.carrier = null;
  f.dropped = -1;
}

export function atHome(f: Flag): boolean {
  return f.carrier === null && f.dropped < 0;
}
