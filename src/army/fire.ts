import type { Circle, Layout, Rect } from "./missions";

/**
 * Fire on the battlefield: a destroyed vehicle burns, the flamethrower sets
 * trees, tents, crates and houses alight, and a fire spreads to whatever will
 * burn beside it. Anyone who walks into one catches fire. Nothing here draws
 * anything; a burnt thing stays where it stood, only charred.
 */

export type Thing = Circle | Rect;

export interface Fire {
  x: number;
  y: number;
  z: number;
  /** How far out from the middle it burns. */
  r: number;
  /** How tall it is, so someone on a floor above walks over it. */
  h: number;
  /** Seconds left. */
  left: number;
  /** Seconds until it next tries to spread. */
  spreadIn: number;
  /** What is burning: something of the map's, or a wreck by its entity id. */
  thing?: Thing;
  car?: number;
}

/** How long a wreck burns, and a tree or a house. */
export const WRECK_BURN = 18;
export const THING_BURN = 14;
/** Seconds you stay alight after touching a fire, at a heart a second: two hearts. */
export const CATCH = 2.5;
/** How far past its own edge a fire reaches to set the next thing alight, how often it tries, and how likely that is. */
export const SPREAD_REACH = 3.5;
export const SPREAD_EVERY = 2.5;
export const SPREAD_CHANCE = 0.45;
/** No more than this many fires at once, so a forest burns a patch at a time rather than all of it. */
export const MAX_FIRES = 30;
/** How close to a thing a flame has to land to set it alight. */
export const FLAME_REACH = 1.6;

export function flammable(t: Thing): boolean {
  if (t.burnt) return false;
  return "r" in t ? t.kind === "tree" || t.kind === "tent" : t.kind === "crate" || t.kind === "house";
}

/** How far a point is from a thing's edge, along the ground. */
function gap(t: Thing, x: number, z: number): number {
  if ("r" in t) return Math.hypot(x - t.x, z - t.z) - t.r;
  return Math.max(Math.abs(x - t.x) - t.w / 2, Math.abs(z - t.z) - t.d / 2, 0);
}

function fireOf(t: Thing): Fire {
  if ("r" in t) {
    // A tree burns all up its crown, wider than its trunk.
    const tree = t.kind === "tree";
    return { x: t.x, y: 0, z: t.z, r: tree ? t.r * 1.6 : t.r + 0.4, h: tree ? 7 : 2.6, left: THING_BURN, spreadIn: SPREAD_EVERY, thing: t };
  }
  return { x: t.x, y: 0, z: t.z, r: Math.max(t.w, t.d) / 2 + 0.5, h: t.h + 1, left: THING_BURN, spreadIn: SPREAD_EVERY, thing: t };
}

function burning(fires: Fire[], t: Thing): boolean {
  return fires.some((f) => f.thing === t);
}

/** Set the nearest thing that will burn within `reach` of a point alight. Returns the new fire, if any. */
export function igniteNear(l: Pick<Layout, "circles" | "rects">, fires: Fire[], x: number, z: number, reach = FLAME_REACH): Fire | null {
  let best: Thing | null = null;
  let bestD = reach;
  for (const t of [...l.circles, ...l.rects]) {
    if (!flammable(t) || burning(fires, t)) continue;
    const d = gap(t, x, z);
    if (d <= bestD) {
      best = t;
      bestD = d;
    }
  }
  if (!best) return null;
  const f = fireOf(best);
  fires.push(f);
  return f;
}

/** A wreck catching light where it lies. */
export function wreckFire(fires: Fire[], car: number, at: { x: number; y: number; z: number }, radius: number): Fire {
  const f: Fire = { x: at.x, y: at.y, z: at.z, r: radius + 0.6, h: 4, left: WRECK_BURN, spreadIn: SPREAD_EVERY, car };
  fires.push(f);
  return f;
}

/** Whether someone standing at a point is in the flames. */
export function inFire(f: Fire, p: { x: number; y: number; z: number }): boolean {
  return p.y >= f.y - 1 && p.y < f.y + f.h && Math.hypot(p.x - f.x, p.z - f.z) < f.r + 0.45;
}

/**
 * Burn every fire down, let each try to spread now and then, and say which
 * things have burnt out: those are charred, and never burn again.
 */
export function stepFires(l: Pick<Layout, "circles" | "rects">, fires: Fire[], dt: number, rnd: () => number): { lit: Fire[]; out: Thing[] } {
  const lit: Fire[] = [];
  const out: Thing[] = [];
  for (const f of [...fires]) {
    f.left -= dt;
    f.spreadIn -= dt;
    if (f.spreadIn <= 0 && f.left > 0) {
      f.spreadIn = SPREAD_EVERY;
      if (fires.length < MAX_FIRES && rnd() < SPREAD_CHANCE) {
        const next = igniteNear(l, fires, f.x, f.z, f.r + SPREAD_REACH);
        if (next) lit.push(next);
      }
    }
  }
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i]!;
    if (f.left > 0) continue;
    fires.splice(i, 1);
    if (f.thing) {
      f.thing.burnt = true;
      out.push(f.thing);
    }
  }
  return { lit, out };
}
