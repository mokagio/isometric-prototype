import { hash, type Material, type Site } from "./world";

/**
 * Buildings are picked from a menu and put down whole. Each takes a
 * rectangle of columns (its footprint), costs materials, and does one thing.
 * The tribes' villages are built from the same kinds.
 */
export type BuildingKind = "hall" | "house" | "farm" | "barracks" | "tower" | "wall" | "forge" | "castle" | "statue";

export type Cost = Partial<Record<Material, number>>;

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  icon: string;
  /** Footprint, in columns along x and z. */
  w: number;
  d: number;
  cost: Cost;
  /** What it's for, on the build menu. */
  blurb: string;
  /** Blows it takes to knock down. */
  hp: number;
  /** Whether people can walk over it: only the farm's field. */
  walkable?: boolean;
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  hall: { kind: "hall", name: "Town Hall", icon: "🏛️", w: 5, d: 5, cost: {}, blurb: "Your tribe's home. Villagers bring what they gather here.", hp: 60 },
  house: { kind: "house", name: "House", icon: "🏠", w: 3, d: 3, cost: { wood: 8 }, blurb: "Two villagers move in and gather for you.", hp: 20 },
  farm: { kind: "farm", name: "Farm", icon: "🌾", w: 4, d: 4, cost: { wood: 6 }, blurb: "Grows food all by itself.", hp: 10, walkable: true },
  barracks: { kind: "barracks", name: "Barracks", icon: "⚔️", w: 4, d: 4, cost: { wood: 12, stone: 6 }, blurb: "Train soldiers here: up to six for each barracks.", hp: 30 },
  tower: { kind: "tower", name: "Tower", icon: "🗼", w: 2, d: 2, cost: { stone: 12, wood: 4 }, blurb: "Shoots arrows at enemies who come near.", hp: 30 },
  wall: { kind: "wall", name: "Wall", icon: "🧱", w: 1, d: 1, cost: { stone: 2 }, blurb: "One block of wall. Build lots!", hp: 12 },
  forge: { kind: "forge", name: "Forge", icon: "🔨", w: 3, d: 3, cost: { stone: 10, iron: 4 }, blurb: "Lets the barracks train knights.", hp: 25 },
  castle: { kind: "castle", name: "Castle", icon: "🏰", w: 6, d: 6, cost: { stone: 30, gold: 10 }, blurb: "The fanciest building: your whole army gets two more hearts.", hp: 80 },
  statue: { kind: "statue", name: "Gold Statue", icon: "🗿", w: 2, d: 2, cost: { gold: 5, stone: 5 }, blurb: "Just to show off.", hp: 15 },
};

/** What the build menu offers, in order. */
export const MENU: readonly BuildingKind[] = ["house", "farm", "barracks", "tower", "wall", "forge", "castle", "statue"];

export interface Building {
  id: number;
  kind: BuildingKind;
  /** The footprint's corner column. */
  i: number;
  j: number;
  /** "you", or the village's site id. */
  owner: string;
  hp: number;
}

export function footprint(b: { kind: BuildingKind; i: number; j: number }): { i0: number; j0: number; i1: number; j1: number } {
  const def = BUILDINGS[b.kind];
  return { i0: b.i, j0: b.j, i1: b.i + def.w - 1, j1: b.j + def.d - 1 };
}

export function centreOf(b: { kind: BuildingKind; i: number; j: number }): { x: number; z: number } {
  const def = BUILDINGS[b.kind];
  return { x: b.i + def.w / 2, z: b.j + def.d / 2 };
}

/** Where a building of this kind goes so that it is centred on (x, z). */
export function cornerFor(kind: BuildingKind, x: number, z: number): { i: number; j: number } {
  const def = BUILDINGS[kind];
  return { i: Math.round(x - def.w / 2), j: Math.round(z - def.d / 2) };
}

export function covers(b: { kind: BuildingKind; i: number; j: number }, i: number, j: number): boolean {
  const f = footprint(b);
  return i >= f.i0 && i <= f.i1 && j >= f.j0 && j <= f.j1;
}

/** How near the edge of a building's footprint a point is: 0 on its edge, negative inside. */
export function gapTo(b: { kind: BuildingKind; i: number; j: number }, x: number, z: number): number {
  const f = footprint(b);
  const dx = Math.max(f.i0 - x, 0, x - (f.i1 + 1));
  const dz = Math.max(f.j0 - z, 0, z - (f.j1 + 1));
  if (dx === 0 && dz === 0) return -Math.min(x - f.i0, f.i1 + 1 - x, z - f.j0, f.j1 + 1 - z);
  return Math.hypot(dx, dz);
}

export type Stock = Record<Material, number>;

export function emptyStock(): Stock {
  return { wood: 0, stone: 0, food: 0, iron: 0, gold: 0 };
}

export function canAfford(stock: Stock, cost: Cost): boolean {
  return (Object.keys(cost) as Material[]).every((m) => stock[m] >= (cost[m] ?? 0));
}

export function pay(stock: Stock, cost: Cost): Stock {
  const out = { ...stock };
  for (const m of Object.keys(cost) as Material[]) out[m] -= cost[m] ?? 0;
  return out;
}

/** "🪵 8 · 🪨 6" for a menu. */
export const ICONS: Record<Material, string> = { wood: "🪵", stone: "🪨", food: "🍖", iron: "⛓️", gold: "🪙" };
export function costText(cost: Cost): string {
  const parts = (Object.keys(cost) as Material[]).map((m) => `${ICONS[m]} ${cost[m]}`);
  return parts.length ? parts.join(" · ") : "free";
}

/**
 * A village: its hall in the middle, houses round it, towers further out the
 * tougher it is. Laid out the same every time from the site, so leaving and
 * coming back finds it as it was.
 */
export function village(seed: number, s: Site): Array<{ kind: BuildingKind; i: number; j: number }> {
  const out: Array<{ kind: BuildingKind; i: number; j: number }> = [];
  const put = (kind: BuildingKind, x: number, z: number): void => {
    out.push({ kind, ...cornerFor(kind, x, z) });
  };
  put("hall", s.x, s.z);
  const turn = hash(seed, s.rx, s.rz, 31) * Math.PI * 2;
  const houses = 2 + Math.min(s.ring, 3);
  for (let k = 0; k < houses; k++) {
    const a = turn + (k / houses) * Math.PI * 2;
    put(k === 0 ? "barracks" : "house", s.x + Math.cos(a) * 9, s.z + Math.sin(a) * 9);
  }
  const towers = Math.min(Math.max(0, s.ring - 1), 4);
  for (let k = 0; k < towers; k++) {
    const a = turn + Math.PI / 4 + (k / Math.max(1, towers)) * Math.PI * 2;
    put("tower", s.x + Math.cos(a) * 14, s.z + Math.sin(a) * 14);
  }
  return out;
}

/** How many soldiers guard a village, and how tough each is: more, and tougher, every ring out. */
export function garrison(ring: number): { soldiers: number; archers: number; hearts: number } {
  const all = Math.min(3 + ring * 2, 16);
  const archers = ring >= 2 ? Math.floor(all / 3) : 0;
  return { soldiers: all - archers, archers, hearts: 3 + ring };
}

/** What beating a village is worth. */
export function loot(ring: number): Partial<Stock> {
  return { gold: 4 + ring * 3, iron: 3 + ring * 2, food: 10 + ring * 4 };
}
