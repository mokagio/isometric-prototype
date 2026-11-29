import { rng } from "../army/missions";
import { BLOCK, LANE, PAVEMENT, ROAD } from "./town";

/**
 * A busy town: cars driving in their lanes, queueing at traffic lights and
 * braking (and honking) for anyone in the road, and people strolling round
 * the pavements who jump out of the way of a charging dog. None of it draws
 * anything; nothing here can hurt the dog or the mailman, it only gets in
 * the way.
 */

export const CRUISE = 9;
export const ACCEL = 4;
export const BRAKE = 9;
/** Cars keep this far behind the car in front. */
export const GAP = 6;
/** Where a car waits for a red light, before the crossing. */
export const STOP_LINE = ROAD / 2 + PAVEMENT + 1.5;
/** Seconds of green and amber each way; red is the other way's green and amber. */
export const GREEN = 9;
export const AMBER = 2;
export const CYCLE = 2 * (GREEN + AMBER);
/** How far ahead in its lane a car looks for someone in the road. */
export const LOOK = 12;
export const HONK_EVERY = 2.5;

export type Axis = "ns" | "ew";
export type Light = "green" | "amber" | "red";

/** Which way a crossing's lights show for each road through it. Each crossing starts at its own point in the cycle. */
export function lightAt(clock: number, crossing: number, axis: Axis): Light {
  const t = (clock + crossing * 3.7) % CYCLE;
  const ns: Light = t < GREEN ? "green" : t < GREEN + AMBER ? "amber" : "red";
  if (axis === "ns") return ns;
  return t < GREEN + AMBER ? "red" : t < 2 * GREEN + AMBER ? "green" : "amber";
}

export interface Traffic {
  axis: Axis;
  /** The road's middle: its x for a north-south road, its z for an east-west one. */
  road: number;
  dir: 1 | -1;
  /** How far along the road. */
  t: number;
  speed: number;
  paint: number;
  honk: number;
}

export interface Road {
  /** Where the crossings are along each road (the same for every road, on a grid), or none on a single street. */
  crossings: number[];
  /** The index of the crossing at this road and this point along it, for its lights. */
  lights: ((axis: Axis, road: number, at: number) => number) | null;
  /** Cars drive off one end and come back on at the other. */
  half: number;
}

/** Where a car is: in the right-hand lane of its road. */
export function carAt(c: Traffic): { x: number; z: number; yaw: number } {
  return c.axis === "ns" ? { x: c.road - c.dir * LANE, z: c.t, yaw: c.dir > 0 ? 0 : Math.PI } : { x: c.t, z: c.road + c.dir * LANE, yaw: c.dir > 0 ? Math.PI / 2 : -Math.PI / 2 };
}

const PAINT = [0xd8382c, 0x2f6fb5, 0xf2c230, 0x4e8e5a, 0xe8e4da, 0x2a2c30, 0x8a4ab0, 0xe07a2a];

export function makeTraffic(roads: number[], count: number, seed: number, axes: Axis[] = ["ns", "ew"]): Traffic[] {
  const rnd = rng(seed);
  const cars: Traffic[] = [];
  for (let i = 0; i < count; i++) {
    const road = roads[i % roads.length]!;
    const axis = axes[Math.floor(i / roads.length) % axes.length]!;
    const dir: 1 | -1 = i % 2 ? 1 : -1;
    cars.push({ axis, road, dir, t: (rnd() * 2 - 1) * 60, speed: CRUISE * 0.5, paint: PAINT[i % PAINT.length]!, honk: 0 });
  }
  return cars;
}

export interface StepResult {
  /** Cars that honked this tick. */
  honks: Traffic[];
}

/** One tick of traffic. `inTheWay` is everyone a car has to stop for: the dog, the mailman, a car being driven. */
export function stepTraffic(cars: Traffic[], road: Road, clock: number, dt: number, inTheWay: Array<{ x: number; z: number }>): StepResult {
  const honks: Traffic[] = [];
  for (const c of cars) {
    c.honk -= dt;
    let room = Infinity;
    // A red or amber light ahead: wait at the stop line, unless too close to stop for an amber.
    for (const at of road.crossings) {
      const line = at - c.dir * STOP_LINE;
      const ahead = (line - c.t) * c.dir;
      // A car that has crept a little over the line still waits; one already out in the crossing carries on.
      if (ahead < -1.5 || ahead > 30 || !road.lights) continue;
      const light = lightAt(clock, road.lights(c.axis, c.road, at), c.axis);
      if (light === "red" || (light === "amber" && ahead > 4)) room = Math.min(room, Math.max(0, ahead));
    }
    // The car in front, in the same lane.
    for (const o of cars) {
      if (o === c || o.axis !== c.axis || o.road !== c.road || o.dir !== c.dir) continue;
      const ahead = (o.t - c.t) * c.dir;
      if (ahead > 0 && ahead < 40) room = Math.min(room, ahead - GAP);
    }
    // Anyone standing in the lane.
    const me = carAt(c);
    for (const p of inTheWay) {
      const along = c.axis === "ns" ? (p.z - me.z) * c.dir : (p.x - me.x) * c.dir;
      const across = c.axis === "ns" ? Math.abs(p.x - me.x) : Math.abs(p.z - me.z);
      if (along > 0 && along < LOOK && across < 1.6) {
        room = Math.min(room, along - 3.5);
        if (c.honk <= 0 && c.speed < 3) {
          c.honk = HONK_EVERY;
          honks.push(c);
        }
      }
    }
    const allowed = Math.min(CRUISE, Math.sqrt(2 * BRAKE * Math.max(0, room)));
    c.speed = c.speed < allowed ? Math.min(allowed, c.speed + ACCEL * dt) : Math.max(allowed, c.speed - BRAKE * 2 * dt);
    c.t += c.dir * c.speed * dt;
    if (c.t * c.dir > road.half + 12) c.t = -c.dir * (road.half + 12);
  }
  return { honks };
}

// ---------------------------------------------------------------------------
// People on the pavements

export interface Walker {
  /** The middle of the block whose pavement they walk round, or for the street, null. */
  block: { x: number; z: number } | null;
  /** On the street: which pavement, as a z. */
  lane: number;
  t: number;
  dir: 1 | -1;
  speed: number;
  /** Seconds left of jumping in fright. */
  scared: number;
  seed: number;
}

/** Round a block, on the middle of its pavement. */
export const ROUND = 4 * (BLOCK - PAVEMENT);

export function walkerAt(w: Walker, half: number): { x: number; z: number; yaw: number } {
  if (!w.block) {
    const t = ((((w.t + half) % (half * 2)) + half * 2) % (half * 2)) - half;
    return { x: t, z: w.lane, yaw: w.dir > 0 ? Math.PI / 2 : -Math.PI / 2 };
  }
  const side = BLOCK - PAVEMENT;
  const h = side / 2;
  const t = ((w.t % ROUND) + ROUND) % ROUND;
  const leg = Math.floor(t / side);
  const k = t - leg * side;
  const { x, z } = w.block;
  const corners: Array<[number, number, number]> = [
    [x - h + k, z - h, Math.PI / 2],
    [x + h, z - h + k, 0],
    [x + h - k, z + h, -Math.PI / 2],
    [x - h, z + h - k, Math.PI],
  ];
  const [px, pz, yaw] = corners[leg]!;
  return { x: px, z: pz, yaw: w.dir > 0 ? yaw : yaw + Math.PI };
}

/** People start round the blocks, one or two to a block. */
export function makeWalkers(blocks: Array<{ x: number; z: number }>, seed: number): Walker[] {
  const rnd = rng(seed);
  return blocks.flatMap((b, i) => Array.from({ length: 1 + (i % 2) }, (_, k) => ({ block: b, lane: 0, t: rnd() * ROUND, dir: (k % 2 ? 1 : -1) as 1 | -1, speed: 1.1 + rnd() * 0.6, scared: 0, seed: i * 3 + k })));
}

/** One tick: everyone walks on, and anyone a dog charges past jumps. Returns who got a fright. */
export function stepWalkers(walkers: Walker[], dt: number, half: number, chargers: Array<{ x: number; z: number; speed: number }>): Walker[] {
  const frights: Walker[] = [];
  for (const w of walkers) {
    if (w.scared > 0) {
      w.scared -= dt;
      continue;
    }
    w.t += w.dir * w.speed * dt;
    const at = walkerAt(w, half);
    if (chargers.some((c) => c.speed > 3 && Math.hypot(c.x - at.x, c.z - at.z) < 2.5)) {
      w.scared = 1.2;
      frights.push(w);
    }
  }
  return frights;
}

/** The town's roads, for `stepTraffic`: every road crosses every other, with lights at each crossing. */
export function townRoads(roads: number[], half: number): Road {
  return {
    crossings: roads,
    lights: (axis, road, at) => (axis === "ns" ? roads.indexOf(road) * roads.length + roads.indexOf(at) : roads.indexOf(at) * roads.length + roads.indexOf(road)),
    half,
  };
}
