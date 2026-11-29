/**
 * The dead, as data: a new kind of zombie is a row in `ZOMBIES`. Each one's
 * mind is a state machine, and `nextMind` is the only place it changes state:
 *
 *   wander ──sees you or hears a noise──▶ hunt ──loses sight of you──▶ search
 *     ▲                                    ▲                              │
 *     │                                    └────────── sees you again ────┤
 *     └──────────────── gives up after SEARCH_TIME ───────────────────────┘
 */

export type ZombieKind = "walker" | "runner" | "brute";

export interface ZombieSpec {
  name: string;
  /** Metres a second when it is after you, and when it is only shambling about. */
  speed: number;
  wander: number;
  hp: number;
  /** Hearts a bite takes, how close it has to be, and seconds between bites. */
  bite: number;
  reach: number;
  rate: number;
  /** How far it sees you, and how far a gunshot carries to it. */
  sight: number;
  hear: number;
  /** How big it is: a brute is twice the size of a walker. */
  size: number;
}

export const ZOMBIES: Record<ZombieKind, ZombieSpec> = {
  walker: { name: "Walker", speed: 1.9, wander: 0.6, hp: 2, bite: 1, reach: 1.1, rate: 1.2, sight: 20, hear: 40, size: 1 },
  // Slower than you at a run, so you can always get away from one if you keep going.
  runner: { name: "Runner", speed: 5.4, wander: 1.2, hp: 1, bite: 1, reach: 1.1, rate: 1.0, sight: 28, hear: 50, size: 0.95 },
  brute: { name: "Brute", speed: 2.6, wander: 0.5, hp: 14, bite: 2, reach: 1.9, rate: 1.6, sight: 22, hear: 40, size: 1.6 },
};

export type ZombieMind = "wander" | "hunt" | "search";

/** Seconds a zombie keeps looking where it last saw or heard you before it gives up. */
export const SEARCH_TIME = 8;

/**
 * What a zombie's mind becomes this tick: anything it sees or hears sends it
 * hunting, losing sight of you sends it searching, and searching too long
 * sends it back to wandering.
 */
export function nextMind(mind: ZombieMind, sees: boolean, heard: boolean, searching: number): ZombieMind {
  if (sees) return "hunt";
  if (heard) return mind === "hunt" ? "hunt" : "search";
  if (mind === "hunt") return "search";
  if (mind === "search" && searching > SEARCH_TIME) return "wander";
  return mind;
}

/** Whether a zombie in a crowd is a walker or, a `runners` share of the time, a runner. */
export function kindFor(runners: number, rnd: () => number): ZombieKind {
  return rnd() < runners ? "runner" : "walker";
}
