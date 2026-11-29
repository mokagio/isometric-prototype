import type { Fire, Thing } from "./fire";
import type { Bullet, Team } from "./combat";
import type { Flag } from "./flags";
import type { Era, Layout, VehicleKind } from "./missions";
import type { Upgrades, Vehicle } from "./vehicles";
import type { Loot, RoleId, WeaponId } from "./weapons";

/**
 * An entity system. Everything in a battle — the hero, every soldier, every
 * vehicle — is one `Entity`: an id, a team and a place, plus whichever
 * components it has snapped on. Systems (`systems.ts`) each do one job for
 * every entity that has the parts that job needs, so a grenadier is a soldier
 * with different numbers in its `arms`, not a new kind of thing with code of
 * its own.
 */

export interface Place {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Hit points. People have these; a vehicle's live in its `car`. */
export interface Health {
  hp: number;
  max: number;
  /** Seconds since knocked out, or -1 while standing. */
  down: number;
  /** Seconds left in which another hit does not count. */
  shield: number;
}

/** What someone is carrying to fight with. */
export interface Arms {
  /** Everything carried, in the order the switch button goes round them, with how many are left (null: no end). */
  pack: Array<{ weapon: WeaponId; ammo: number | null }>;
  /** Which of the pack is in hand. */
  held: number;
  cool: number;
  /** Seconds since the last shot, for the recoil and the muzzle flash. */
  shot: number;
}

/**
 * How a computer soldier thinks: a state machine. `mind` is the state it is
 * in, and `brain.ts` decides when something that happens moves it to another.
 */
export type Mind = "guard" | "raid" | "carry" | "chase" | "retreat" | "squad";

export interface Brain {
  mind: Mind;
  home: { x: number; z: number };
  /** A squad soldier's place in the line behind you. */
  slot: number;
  /** Seconds the current enemy has been in sight. */
  spotted: number;
  /** Seconds spent beside the medic tent since the last heart came back. */
  healed: number;
}

export interface Entity {
  id: number;
  team: Team;
  kind: "hero" | "soldier" | "vehicle" | "barrel";
  place: Place;
  moving: boolean;
  role?: RoleId;
  health?: Health;
  arms?: Arms;
  brain?: Brain;
  /** A vehicle. Its `place` is the very same object, so moving one moves the other. */
  car?: Vehicle;
  /** The hero only: the vehicle they are in, or null on foot. */
  riding?: Entity | null;
  /** On fire: seconds left burning, and seconds since the last heart it cost. */
  burning?: { left: number; tick: number };
  /** An upgrade barrel's contents. */
  loot?: Loot;
  /** The hero only: under a parachute, having jumped out of something in the air. */
  chute?: boolean;
  /** An aircraft rising up out of the hangar, not yet flying on its own. */
  launch?: { t: number };
}

export type GameEvent =
  | { type: "shot"; x: number; z: number; loud: boolean; lob?: boolean; flame?: boolean }
  | { type: "loot"; weapon: WeaponId; ammo: number | null; isNew: boolean; x: number; z: number }
  | { type: "ignite"; id: number }
  | { type: "upgrade"; kind: VehicleKind; up: Upgrades | null; x: number; z: number }
  | { type: "boom"; x: number; y: number; z: number; r: number }
  | { type: "spark"; x: number; y: number; z: number; hit: boolean }
  | { type: "hurt"; id: number }
  | { type: "scorched"; thing: Thing }
  | { type: "down"; id: number }
  | { type: "wreck"; id: number }
  | { type: "heal"; id: number; x: number; z: number }
  | { type: "flag"; what: "taken" | "dropped" | "returned" | "captured"; team: Team; by: number | null }
  | { type: "raid"; size: number };

export type Order = "follow" | "hold" | "charge";

export class World {
  entities: Entity[] = [];
  bullets: Bullet[] = [];
  fires: Fire[] = [];
  /** What happened this tick, for the screen and the speakers to react to. Cleared at the start of each. */
  events: GameEvent[] = [];
  order: Order = "follow";
  /** Seconds into the mission. */
  clock = 0;
  /** Seconds until red sends its next raid at your flag. */
  nextRaid = 0;
  result: { won: boolean; why: string } | null = null;
  /** Seconds the hangar roof stays open for something going up through it. */
  roof = 0;
  /** What barrels have made of each kind of your vehicles: their mark, and whether a flamethrower is fitted. */
  upgrades: Partial<Record<VehicleKind, Upgrades>> = {};
  private next = 1;

  constructor(
    readonly layout: Layout,
    readonly era: Era,
    readonly flags: Record<Team, Flag>,
  ) {}

  add(e: Omit<Entity, "id">): Entity {
    const full = { ...e, id: this.next++ } as Entity;
    this.entities.push(full);
    return full;
  }

  get(id: number): Entity | undefined {
    return this.entities.find((e) => e.id === id);
  }

  remove(e: Entity): void {
    this.entities = this.entities.filter((x) => x !== e);
  }

  /** Every entity that has all of these components. */
  with<K extends keyof Entity>(...keys: K[]): Array<Entity & Required<Pick<Entity, K>>> {
    return this.entities.filter((e) => keys.every((k) => e[k] !== undefined && e[k] !== null)) as Array<Entity & Required<Pick<Entity, K>>>;
  }

  hero(): Entity {
    return this.entities.find((e) => e.kind === "hero")!;
  }

  emit(e: GameEvent): void {
    this.events.push(e);
  }
}

/** Still in the fight: standing, or not yet a wreck. A barrel is never in the fight. */
export function alive(e: Entity): boolean {
  if (e.kind === "barrel") return false;
  if (e.health) return e.health.down < 0;
  if (e.car) return e.car.wreck < 0;
  return true;
}
