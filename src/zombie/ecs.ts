import type { Bullet } from "../army/combat";
import type { Vehicle } from "../army/vehicles";
import type { City } from "./city";
import type { Supply, WeaponId } from "./weapons";
import type { ZombieKind, ZombieMind } from "./zombies";

/**
 * The same entity system as Red vs Blue's: everything in the city is an
 * `Entity` (an id and a place) plus whichever parts it has. A zombie has
 * `health` and a `zombie` brain, a car has `car`, a crate has `supply`.
 * Systems in `systems.ts` each do one job for every entity that has the parts
 * that job needs.
 */

export interface Place {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface Health {
  hp: number;
  max: number;
  /** Seconds since knocked down, or -1 while standing. */
  down: number;
  /** Seconds of not being hurt again, after a bite. */
  shield: number;
}

export interface Arms {
  pack: Array<{ weapon: WeaponId; ammo: number | null }>;
  held: number;
  cool: number;
  /** Seconds since the last shot, for the muzzle flash. */
  shot: number;
}

export interface ZombieBrain {
  kind: ZombieKind;
  mind: ZombieMind;
  /** Where it is heading: you, where it last saw or heard you, or somewhere to wander to. */
  goal: { x: number; z: number } | null;
  /** Seconds spent searching without finding you. */
  searching: number;
  /** Seconds until it can bite again. */
  cool: number;
}

export interface Entity {
  id: number;
  kind: "hero" | "zombie" | "car" | "crate";
  place: Place;
  moving: boolean;
  health?: Health;
  arms?: Arms;
  zombie?: ZombieBrain;
  /** A car. Its `place` is the very same object, so moving one moves the other. */
  car?: Vehicle;
  /** The hero only: the car they are in, or null on foot. */
  riding?: Entity | null;
  supply?: Supply;
  /** A car's colour. */
  paint?: number;
}

export type GameEvent =
  | { type: "shot"; x: number; z: number; loud: boolean; lob?: boolean }
  | { type: "bite"; id: number; x: number; z: number }
  | { type: "hurt"; id: number }
  | { type: "down"; id: number; by: "shot" | "car" }
  | { type: "boom"; x: number; y: number; z: number; r: number }
  | { type: "spark"; x: number; y: number; z: number; hit: boolean }
  | { type: "wreck"; id: number }
  | { type: "supply"; what: Supply; x: number; z: number }
  | { type: "horde"; size: number }
  | { type: "heal"; x: number; z: number }
  | { type: "horn"; x: number; z: number };

export class World {
  entities: Entity[] = [];
  bullets: Bullet[] = [];
  events: GameEvent[] = [];
  /** The last loud thing, which every zombie within earshot comes to look at. */
  noise: { x: number; z: number; r: number; age: number } | null = null;
  clock = 0;
  /** Seconds until the next horde comes in from the edge of the city. */
  nextHorde = 0;
  result: { won: boolean; why: string } | null = null;
  private next = 1;

  constructor(readonly city: City) {}

  add(e: Omit<Entity, "id">): Entity {
    const full = { ...e, id: this.next++ } as Entity;
    this.entities.push(full);
    return full;
  }

  get(id: number): Entity | undefined {
    return this.entities.find((e) => e.id === id);
  }

  remove(e: Entity): void {
    const i = this.entities.indexOf(e);
    if (i >= 0) this.entities.splice(i, 1);
  }

  hero(): Entity {
    return this.entities.find((e) => e.kind === "hero")!;
  }

  /** Every entity that has all of the named parts, typed so they are there. */
  with<K extends keyof Entity>(...parts: K[]): Array<Entity & Required<Pick<Entity, K>>> {
    return this.entities.filter((e) => parts.every((p) => e[p] !== undefined && e[p] !== null)) as Array<Entity & Required<Pick<Entity, K>>>;
  }

  emit(e: GameEvent): void {
    this.events.push(e);
  }
}

export function alive(e: Entity): boolean {
  return !e.health || e.health.down < 0;
}
