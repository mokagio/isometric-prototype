/**
 * A mission is one map: the blue base at the south end, the red base and its
 * flag at the north, and whatever the theme puts between. Missions are a
 * formula of the era and how many have been won, so the ladder never runs out,
 * and a map is a pure function of its seed, so nothing about it is saved.
 *
 * North is -z, as in Battle of the Gods: the hero starts facing yaw π.
 */

export type Era = "ww2" | "modern";
export type Theme = "fields" | "beach" | "town" | "snow" | "desert" | "forest";
export type VehicleKind = "jeep" | "tank" | "heli" | "plane" | "boat" | "ship" | "sub";

export const ERAS: Era[] = ["ww2", "modern"];
export const ERA_NAMES: Record<Era, string> = { ww2: "World War II", modern: "Modern Day" };

const CAMPAIGN: Record<Era, Array<{ theme: Theme; name: string }>> = {
  ww2: [
    { theme: "fields", name: "Farm Fields" },
    { theme: "beach", name: "Beach Landing" },
    { theme: "town", name: "The Village" },
    { theme: "snow", name: "Snowy Forest" },
    { theme: "desert", name: "Desert Fort" },
    { theme: "forest", name: "Deep Woods" },
  ],
  modern: [
    { theme: "desert", name: "Desert Outpost" },
    { theme: "town", name: "City Streets" },
    { theme: "forest", name: "Jungle Camp" },
    { theme: "snow", name: "Mountain Base" },
    { theme: "beach", name: "Island Harbour" },
    { theme: "fields", name: "Green Valley" },
  ],
};

/** The battlefield's size in metres: across, and from base to base on the first mission. */
export const MAP_WIDTH = 200;
export const MAP_LENGTH = 320;

export interface Mission {
  era: Era;
  /** How many missions of this era came before it. */
  n: number;
  name: string;
  theme: Theme;
  seed: number;
  width: number;
  length: number;
  guards: number;
  redTanks: number;
  /** Red's battleships out at sea. */
  redShips: number;
  /** Red's submarines. */
  redSubs: number;
  vehicles: VehicleKind[];
}

/**
 * Helicopters were not flying in the Second World War, so that era goes
 * without. The gunboat, the warship and the submarine are at the docks from
 * the very first mission, since every map has the sea.
 */
export function vehiclesFor(era: Era, n: number): VehicleKind[] {
  const all: VehicleKind[] = era === "ww2" ? ["jeep", "tank", "plane"] : ["jeep", "tank", "heli", "plane"];
  return [...all.slice(0, Math.min(all.length, n + 1)), ...MOORED];
}

/** What waits at the docks rather than in the hangar or the garage. */
export const MOORED: VehicleKind[] = ["boat", "ship", "sub"];

export function missionAt(era: Era, n: number): Mission {
  const list = CAMPAIGN[era];
  const step = list[n % list.length]!;
  const round = Math.floor(n / list.length);
  return {
    era,
    n,
    name: round === 0 ? step.name : `${step.name} ${round + 1}`,
    theme: step.theme,
    seed: hash(`${era}:${n}`),
    width: MAP_WIDTH,
    length: MAP_LENGTH + Math.min(n, 8) * 12,
    guards: Math.min(26, 6 + n * 2),
    redTanks: n < 2 ? 0 : Math.min(3, Math.floor(n / 2)),
    redShips: n < 1 ? 0 : Math.min(3, 1 + Math.floor(n / 3)),
    redSubs: n < 2 ? 0 : Math.min(2, Math.floor(n / 4) + 1),
    vehicles: vehiclesFor(era, n),
  };
}

// ---------------------------------------------------------------------------
// The map

export interface Circle {
  x: number;
  z: number;
  r: number;
  /** Height: a bullet or a helicopter above this passes over. */
  h: number;
  kind: "tree" | "rock" | "tent" | "medic";
}

export interface Rect {
  x: number;
  z: number;
  /** Full width along x and depth along z. */
  w: number;
  d: number;
  h: number;
  /** Water is never solid to a bullet: it only keeps people and cars out. */
  kind: "house" | "sandbag" | "crate" | "wall" | "water";
}

/**
 * A building you can walk into: four walls with a doorway in the one facing
 * the middle lane, and a roof. Its walls are thin `wall` rects in
 * `Layout.rects`, so they stop people and bullets alike.
 */
export interface Room {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Which way the doorway faces: -1 for the west wall, 1 for the east. */
  door: -1 | 1;
}

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export interface Layout {
  mission: Mission;
  /** Half the width and half the length: the map is |x| ≤ halfW, |z| ≤ halfL. */
  halfW: number;
  halfL: number;
  blue: { x: number; z: number };
  red: { x: number; z: number };
  circles: Circle[];
  rects: Rect[];
  guards: Spot[];
  redTanks: Spot[];
  redShips: Spot[];
  redSubs: Spot[];
  vehicles: Array<Spot & { kind: VehicleKind }>;
  start: Spot;
  /** The sea along the east side: ships sail where x is between these. */
  sea: { x0: number; x1: number };
  river: River;
  /** Your camp's medic tent: stand beside it to heal. */
  medic: { x: number; z: number };
  rooms: Room[];
  /** Upgrade barrels: one inside every building, and a couple out in the open. */
  barrels: Array<{ x: number; z: number }>;
  /** The aircraft hangar, west of your flag: planes and helicopters. */
  hangar: Shed;
  /** The garage, east of your flag: jeeps and tanks. */
  garage: Shed;
}

/**
 * A big shed by your base with its doors on the north side, toward the field.
 * In the garage, jeeps and tanks drive out of the doors; in the hangar,
 * aircraft go up through the roof, which opens for them.
 */
export interface Shed {
  name: "hangar" | "garage";
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  /** Width of the doorway in the north wall. */
  door: number;
  /** What it keeps, whether or not this mission has unlocked it yet. */
  kinds: VehicleKind[];
}

/**
 * The river runs across the middle of the map from the west edge into the
 * sea. It is `water` rects with gaps where the bridges are, so people and
 * cars cross only on a bridge, and boats cannot get past one.
 */
export interface River {
  z: number;
  /** Half its width. */
  half: number;
  bridges: Array<{ x: number; half: number }>;
}

export const RIVER_HALF = 12;
export const HANGAR = { w: 20, d: 16, h: 9, door: 12 };
/** In front of the hangar doors stays clear this far, so a tank can always drive out. */
export const APRON = 30;

/** Thickness of a building's walls, and the width of its doorway. */
export const WALL = 0.4;
export const DOOR = 2.4;
/** Every map has at least this many buildings you can go into. */
export const MIN_ROOMS = 2;

/** How far the sea reaches out past the east edge of the land. */
export const SEA = 44;
/** How close to the medic tent counts as beside it. */
export const MEDIC_REACH = 4.5;

/** Bases are kept clear of scenery to this radius, so the flag is never behind a tree. */
export const BASE_CLEAR = 15;
/** The sandbag ring around each flag. */
export const BAG_RING = 10;
/** A lane up the middle stays open, so a jeep or a tank can always drive from base to base. */
export const LANE = 6;
/** Half a bridge's width: the one on the middle lane is wider than the lane, so base to base is still one straight drive. */
export const BRIDGE_HALF = LANE + 2;

export function layoutMission(m: Mission): Layout {
  const rnd = rng(m.seed);
  const halfW = m.width / 2;
  const halfL = m.length / 2;
  const blue = { x: 0, z: halfL - 14 };
  const red = { x: 0, z: -halfL + 14 };
  const circles: Circle[] = [];
  const rects: Rect[] = [];

  const vehicles: Layout["vehicles"] = [];
  const parking: Record<VehicleKind, { x: number; z: number }> = {
    jeep: { x: 15, z: blue.z - 2 },
    tank: { x: -16, z: blue.z - 2 },
    heli: { x: 26, z: blue.z + 4 },
    plane: { x: -30, z: blue.z + 6 },
    // Moored at the docks, close enough to the beach to climb aboard.
    boat: { x: halfW + 4, z: blue.z - 4 },
    ship: { x: halfW + 6, z: blue.z - 30 },
    sub: { x: halfW + 3.5, z: blue.z + 8 },
  };
  // Only what floats waits out in the open; everything else is in the hangar or the garage.
  for (const kind of m.vehicles) if (MOORED.includes(kind)) vehicles.push({ kind, ...parking[kind], yaw: Math.PI });
  const river: River = { z: 0, half: RIVER_HALF, bridges: [{ x: -halfW * 0.5, half: 6 }, { x: 0, half: BRIDGE_HALF }] };
  const hangar: Shed = { name: "hangar", x: -26, z: blue.z + 1, ...HANGAR, kinds: m.era === "ww2" ? ["plane"] : ["heli", "plane"] };
  const garage: Shed = { name: "garage", x: 27, z: blue.z + 1, ...HANGAR, kinds: ["jeep", "tank"] };
  const sheds = [hangar, garage];

  const clear = (x: number, z: number, r: number): boolean => {
    if (Math.abs(x) < LANE + r) return false;
    // Nothing on the river's banks, and both ends of every bridge stay open.
    if (Math.abs(z - river.z) < river.half + r + 3) return false;
    for (const b of river.bridges) if (Math.abs(x - b.x) < b.half + r + 2 && Math.abs(z - river.z) < river.half + r + 14) return false;
    if (Math.hypot(x - blue.x, z - blue.z) < BASE_CLEAR + r) return false;
    if (Math.hypot(x - red.x, z - red.z) < BASE_CLEAR + r) return false;
    // Every vehicle gets a clear run north out of its parking spot, and the plane a whole runway.
    for (const v of vehicles) {
      const run = v.kind === "plane" ? 70 : 35;
      if (Math.abs(x - v.x) < 5 + r && z < v.z + 7 + r && z > v.z - run) return false;
    }
    for (const c of circles) if (Math.hypot(x - c.x, z - c.z) < c.r + r + 1.5) return false;
    for (const q of rects) if (Math.abs(x - q.x) < q.w / 2 + r + 2 && Math.abs(z - q.z) < q.d / 2 + r + 2) return false;
    for (const q of rooms) if (Math.abs(x - q.x) < q.w / 2 + r + 3 && Math.abs(z - q.z) < q.d / 2 + r + 3) return false;
    for (const h of sheds) if (Math.abs(x - h.x) < h.w / 2 + r + 3 && z < h.z + h.d / 2 + r + 3 && z > h.z - h.d / 2 - APRON - r) return false;
    return Math.abs(x) < halfW - r - 2 && Math.abs(z) < halfL - r - 2;
  };

  // The river, in pieces between the bridges, from the west edge to the sea.
  let from = -halfW - 2;
  for (const b of [...river.bridges].sort((a, c) => a.x - c.x)) {
    rects.push({ x: (from + b.x - b.half) / 2, z: river.z, w: b.x - b.half - from, d: river.half * 2, h: 0, kind: "water" });
    from = b.x + b.half;
  }
  rects.push({ x: (from + halfW + 2) / 2, z: river.z, w: halfW + 2 - from, d: river.half * 2, h: 0, kind: "water" });

  // Sandbags round both flags, open toward the field so you can run in.
  for (const base of [blue, red]) {
    const facing = base === blue ? Math.PI : 0;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const off = Math.abs(wrapAngle(a - facing));
      if (off < 0.5) continue;
      rects.push({ x: base.x + Math.sin(a) * BAG_RING, z: base.z + Math.cos(a) * BAG_RING, w: 2.4, d: 2.4, h: 1.1, kind: "sandbag" });
    }
  }
  // The sheds' walls: thick, tall, with the wide doorway facing north.
  for (const { x, z, w, d, h, door } of sheds) {
    const t = 0.6;
    rects.push({ x, z: z + d / 2 - t / 2, w, d: t, h, kind: "wall" });
    for (const s2 of [-1, 1]) rects.push({ x: x + s2 * (w / 2 - t / 2), z, w: t, d, h, kind: "wall" });
    const piece = (w - door) / 2;
    for (const s2 of [-1, 1]) rects.push({ x: x + s2 * (door / 2 + piece / 2), z: z - d / 2 + t / 2, w: piece, d: t, h, kind: "wall" });
  }

  // Two tents behind each flag; in your camp, the right-hand one is the medic's.
  const medic = { x: blue.x + 6, z: blue.z + 5 };
  for (const base of [blue, red]) {
    const back = base === blue ? 1 : -1;
    for (const side of [-1, 1]) {
      const kind = base === blue && side === 1 ? "medic" : "tent";
      circles.push({ x: base.x + side * 6, z: base.z + back * 5, r: 2, h: 2.4, kind });
    }
  }

  const theme = THEME_SCENERY[m.theme];
  const rooms: Room[] = [];
  const addRoom = (x: number, z: number, w: number, d: number, h: number): void => {
    const door: -1 | 1 = x > 0 ? -1 : 1;
    rooms.push({ x, z, w, d, h, door });
    const t = WALL;
    rects.push({ x, z: z - d / 2 + t / 2, w, d: t, h, kind: "wall" });
    rects.push({ x, z: z + d / 2 - t / 2, w, d: t, h, kind: "wall" });
    rects.push({ x: x - door * (w / 2 - t / 2), z, w: t, d, h, kind: "wall" });
    // The doorway's wall comes in two pieces either side of the gap.
    const piece = (d - DOOR) / 2;
    for (const s2 of [-1, 1]) rects.push({ x: x + door * (w / 2 - t / 2), z: z + s2 * (DOOR / 2 + piece / 2), w: t, d: piece, h, kind: "wall" });
  };
  if (theme.houses > 0) {
    // Houses line both sides of the middle lane, like a street; some have their doors open.
    for (let z = -halfL + 30; z < halfL - 30; z += 13) {
      for (const side of [-1, 1]) {
        if (rnd() > theme.houses) continue;
        const w = 7 + rnd() * 4;
        const d = 7 + rnd() * 3;
        const x = side * (LANE + 6 + w / 2 + rnd() * 8);
        if (!clear(x, z, Math.max(w, d) / 2)) continue;
        if (rnd() < 0.45) addRoom(x, z, w, d, 5);
        else rects.push({ x, z, w, d, h: 5 + rnd() * 4, kind: "house" });
      }
    }
  }
  // Every map gets a few huts to go into, wherever there is room for them.
  for (let tries = 0; rooms.length < MIN_ROOMS + (theme.houses > 0.5 ? 0 : 1) && tries < 200; tries++) {
    const side = rooms.length % 2 === 0 ? 1 : -1;
    const x = side * (LANE + 10 + rnd() * (halfW - LANE - 22));
    const z = (rnd() * 2 - 1) * (halfL - 40);
    if (clear(x, z, 5)) addRoom(x, z, 8, 7, 4.2);
  }
  // The theme's counts are for a 96 by 150 field; a bigger one gets more, so it is no emptier.
  const area = (m.width * m.length) / (96 * 150);
  scatter(Math.round(theme.trees * area), 1.1, 7, "tree");
  scatter(Math.round(theme.rocks * area), 1.6, 2.2, "rock");
  // A barrel in the back of every building, and two out in the open.
  const barrels: Layout["barrels"] = rooms.map((r) => ({ x: r.x - r.door * (r.w / 2 - 1.4), z: r.z }));
  for (let tries = 0, placed = 0; placed < 2 && tries < 100; tries++) {
    const x = (rnd() * 2 - 1) * (halfW - 8);
    const z = (rnd() * 2 - 1) * (halfL - 40);
    if (!clear(x, z, 1.5)) continue;
    barrels.push({ x, z });
    placed++;
  }

  // Crates for cover, a few to a field.
  for (let i = 0; i < Math.round(10 * area); i++) {
    const x = (rnd() * 2 - 1) * (halfW - 6);
    const z = (rnd() * 2 - 1) * (halfL - 30);
    if (clear(x, z, 1.5)) rects.push({ x, z, w: 1.8, d: 1.8, h: 1.4, kind: "crate" });
  }

  function scatter(count: number, r: number, h: number, kind: Circle["kind"]): void {
    for (let tries = 0, placed = 0; placed < count && tries < count * 20; tries++) {
      const rr = r * (0.8 + rnd() * 0.6);
      const x = (rnd() * 2 - 1) * halfW;
      const z = (rnd() * 2 - 1) * halfL;
      if (!clear(x, z, rr)) continue;
      circles.push({ x, z, r: rr, h, kind });
      placed++;
    }
  }

  // Guards: a third ring the red flag, the rest stand in camps up the field.
  const guards: Spot[] = [];
  const atBase = Math.ceil(m.guards / 3);
  for (let i = 0; i < atBase; i++) {
    const a = (i / atBase) * Math.PI * 2 + rnd() * 0.3;
    const r = 5 + rnd() * 3;
    guards.push(walkable({ x: red.x + Math.sin(a) * r, z: red.z + Math.cos(a) * r, yaw: 0 }));
  }
  const camps = Math.max(1, Math.round((m.guards - atBase) / 3));
  for (let c = 0; c < camps; c++) {
    const z = red.z + 24 + ((blue.z - 40 - (red.z + 24)) * (c + 0.5)) / camps;
    const x = (rnd() * 2 - 1) * (halfW - 16);
    for (let i = 0; i < 3 && guards.length < m.guards; i++) {
      guards.push(walkable({ x: x + (rnd() * 2 - 1) * 4, z: z + (rnd() * 2 - 1) * 4, yaw: 0 }));
    }
  }
  while (guards.length < m.guards) guards.push(walkable({ x: red.x + (rnd() * 2 - 1) * 8, z: red.z + 6 + rnd() * 6, yaw: 0 }));

  const redTanks: Spot[] = [];
  for (let i = 0; i < m.redTanks; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    redTanks.push(walkable({ x: side * (14 + i * 4), z: red.z + 22 + i * 10, yaw: 0 }));
  }

  // Red's battleships lie off the coast on red's half of the map, its submarines further out.
  const redShips: Spot[] = [];
  for (let i = 0; i < m.redShips; i++) redShips.push({ x: halfW + SEA / 2, z: red.z + 30 + i * 35, yaw: Math.PI });
  const redSubs: Spot[] = [];
  for (let i = 0; i < m.redSubs; i++) redSubs.push({ x: halfW + SEA * 0.8, z: red.z + 50 + i * 40, yaw: Math.PI });

  const layout: Layout = {
    mission: m,
    halfW,
    halfL,
    blue,
    red,
    circles,
    rects,
    guards,
    redTanks,
    redShips,
    redSubs,
    vehicles,
    start: { x: blue.x, z: blue.z + 3, yaw: Math.PI },
    sea: { x0: halfW, x1: halfW + SEA },
    river,
    medic,
    rooms,
    barrels,
    hangar,
    garage,
  };
  return layout;

  function walkable(s: Spot): Spot {
    const p = pushOut({ halfW, halfL, circles, rects } as Layout, s.x, s.z, 0.5);
    return { x: p.x, z: p.z, yaw: s.yaw };
  }
}

const THEME_SCENERY: Record<Theme, { trees: number; rocks: number; houses: number }> = {
  fields: { trees: 40, rocks: 8, houses: 0.15 },
  beach: { trees: 14, rocks: 22, houses: 0.1 },
  town: { trees: 10, rocks: 4, houses: 0.85 },
  snow: { trees: 70, rocks: 14, houses: 0.08 },
  desert: { trees: 4, rocks: 40, houses: 0.25 },
  forest: { trees: 110, rocks: 10, houses: 0 },
};

// ---------------------------------------------------------------------------
// What is solid

/** Slide a circle of radius `r` out of anything solid and back inside the map. */
export function pushOut(l: Pick<Layout, "halfW" | "halfL" | "circles" | "rects">, x: number, z: number, r: number): { x: number; z: number } {
  let px = Math.max(-l.halfW + r, Math.min(l.halfW - r, x));
  let pz = Math.max(-l.halfL + r, Math.min(l.halfL - r, z));
  for (const c of l.circles) {
    const dx = px - c.x;
    const dz = pz - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + r;
    if (d < min) {
      if (d < 1e-6) {
        px = c.x + min;
      } else {
        px = c.x + (dx / d) * min;
        pz = c.z + (dz / d) * min;
      }
    }
  }
  for (const q of l.rects) {
    const hx = q.w / 2 + r;
    const hz = q.d / 2 + r;
    const dx = px - q.x;
    const dz = pz - q.z;
    if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
      // Out along whichever side is nearest.
      if (hx - Math.abs(dx) < hz - Math.abs(dz)) px = q.x + Math.sign(dx || 1) * hx;
      else pz = q.z + Math.sign(dz || 1) * hz;
    }
  }
  return { x: px, z: pz };
}

/** Whether a point at height `y` is inside something. */
export function solidAt(l: Pick<Layout, "circles" | "rects">, x: number, z: number, y: number): boolean {
  for (const c of l.circles) if (y < c.h && Math.hypot(x - c.x, z - c.z) < c.r * (c.kind === "tree" ? 0.5 : 1)) return true;
  for (const q of l.rects) if (y < q.h && Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2) return true;
  return false;
}

/** Whether a straight shot at height `y` from one point reaches the other. */
export function clearShot(l: Pick<Layout, "circles" | "rects">, ax: number, az: number, bx: number, bz: number, y = 1.3): boolean {
  const d = Math.hypot(bx - ax, bz - az);
  const steps = Math.ceil(d / 0.5);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (solidAt(l, ax + (bx - ax) * t, az + (bz - az) * t, y)) return false;
  }
  return true;
}

/**
 * Where to head for on the way to `goal`: straight there on the same bank,
 * otherwise to the nearer end of the nearest bridge, then across it.
 */
export function viaBridge(river: River | undefined, from: { x: number; z: number }, goal: { x: number; z: number }): { x: number; z: number } {
  if (!river) return goal;
  const side = (z: number): number => (z < river.z - river.half ? -1 : z > river.z + river.half ? 1 : 0);
  const a = side(from.z);
  const b = side(goal.z);
  if (a === b || b === 0) return goal;
  const bridge = river.bridges.reduce((best, c) => (Math.abs(c.x - from.x) + Math.abs(c.x - goal.x) < Math.abs(best.x - from.x) + Math.abs(best.x - goal.x) ? c : best));
  const lane = Math.max(bridge.x - bridge.half + 1.5, Math.min(bridge.x + bridge.half - 1.5, from.x));
  // In the river's band already (so on the bridge): carry on across.
  if (a === 0) return { x: lane, z: river.z + b * (river.half + 3) };
  const end = { x: lane, z: river.z + a * (river.half + 2) };
  return Math.abs(from.x - lane) < 1 && Math.abs(from.z - end.z) < 2 ? { x: lane, z: river.z - a * (river.half + 3) } : end;
}

/** Whether a vessel of radius `r` fits on the water here: the sea, or the river short of any bridge. */
export function afloat(l: Pick<Layout, "halfW" | "halfL"> & { sea?: Layout["sea"]; river?: River }, x: number, z: number, r: number): boolean {
  const sea = l.sea ?? { x0: l.halfW, x1: l.halfW + SEA };
  if (x >= sea.x0 + r && x <= sea.x1 - r && Math.abs(z) <= l.halfL + 10) return true;
  const river = l.river;
  if (!river || Math.abs(z - river.z) > river.half - r || x < -l.halfW + r || x > sea.x0 + r) return false;
  return river.bridges.every((b) => Math.abs(x - b.x) >= b.half + r);
}

/** How far a vessel's side is from the nearest beach or riverbank. */
export function toShore(l: Pick<Layout, "sea" | "river">, x: number, z: number): number {
  return x > l.sea.x0 ? x - l.sea.x0 : l.river.half - Math.abs(z - l.river.z);
}

// ---------------------------------------------------------------------------
// The flag

/** How close you must get to the red flag to grab it. */
export const GRAB = 2.4;
/** How close to your own flag counts as home. */
export const CAPTURE = 7;

export function canGrab(red: { x: number; z: number }, who: { x: number; z: number; y: number }): boolean {
  return who.y < 3 && Math.hypot(who.x - red.x, who.z - red.z) < GRAB;
}

export function isHome(blue: { x: number; z: number }, who: { x: number; z: number; y: number }): boolean {
  return who.y < 4 && Math.hypot(who.x - blue.x, who.z - blue.z) < CAPTURE;
}

// ---------------------------------------------------------------------------

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function wrapAngle(a: number): number {
  const t = Math.PI * 2;
  return ((((a + Math.PI) % t) + t) % t) - Math.PI;
}
