import { GRAVITY, type Bullet, type Team } from "./combat";
import type { Era, VehicleKind } from "./missions";

/**
 * Every weapon is a row in a table, not a piece of code: a new one is a new
 * row. The code that fires them only ever reads these numbers.
 */
export type WeaponId = "rifle" | "assault" | "sniper" | "grenade" | "medkit" | "flamer" | "rocket";

export interface WeaponSpec {
  name: string;
  icon: string;
  /** Seconds between shots. */
  rate: number;
  damage: number;
  /** Metres a second the shot leaves at. */
  speed: number;
  /** How far off the aim a shot can wander, in radians. */
  spread: number;
  /** Blast radius where it lands, or 0 for a bullet that hits one thing. */
  splash: number;
  /** Thrown in an arc that falls, rather than fired straight. */
  lob: boolean;
  /** How far auto-aim looks for a target. */
  range: number;
  /** Hearts it gives back instead of doing harm. */
  heals: number;
  /** Seconds it sets whoever it hits on fire for, losing a heart every second. */
  burn: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  rifle: { name: "Rifle", icon: "🎯", rate: 0.42, damage: 1, speed: 70, spread: 0.02, splash: 0, lob: false, range: 46, heals: 0, burn: 0 },
  assault: { name: "Assault rifle", icon: "🔫", rate: 0.16, damage: 1, speed: 70, spread: 0.035, splash: 0, lob: false, range: 46, heals: 0, burn: 0 },
  sniper: { name: "Sniper", icon: "🔭", rate: 1.6, damage: 2, speed: 140, spread: 0.002, splash: 0, lob: false, range: 90, heals: 0, burn: 0 },
  grenade: { name: "Grenade", icon: "💣", rate: 1.0, damage: 3, speed: 16, spread: 0.04, splash: 4.5, lob: true, range: 24, heals: 0, burn: 0 },
  medkit: { name: "Medkit", icon: "➕", rate: 1.0, damage: 0, speed: 0, spread: 0, splash: 0, lob: false, range: 0, heals: 3, burn: 0 },
  // A stream of flame: short reach, no harm from the flame itself, but whoever it touches burns.
  flamer: { name: "Flamethrower", icon: "🔥", rate: 0.07, damage: 0, speed: 20, spread: 0.12, splash: 0, lob: false, range: 11, heals: 0, burn: 4 },
  rocket: { name: "Rocket launcher", icon: "🚀", rate: 1.2, damage: 5, speed: 38, spread: 0.01, splash: 4.5, lob: false, range: 60, heals: 0, burn: 0 },
};

/** Each era's everyday gun. */
export function rifleFor(era: Era): WeaponId {
  return era === "ww2" ? "rifle" : "assault";
}

/**
 * What the hero carries, and from which rank: an entry is unlocked once you
 * have won `from` missions. `ammo` null means it never runs out.
 */
export const HERO_KIT: Array<{ weapon: WeaponId | "era-rifle"; from: number; ammo: number | null }> = [
  { weapon: "era-rifle", from: 0, ammo: null },
  { weapon: "grenade", from: 0, ammo: 3 },
  { weapon: "medkit", from: 1, ammo: 1 },
  { weapon: "sniper", from: 2, ammo: null },
];

/**
 * What upgrade barrels hold: a weapon and how much of it, or an upgrade for
 * a kind of vehicle. The first barrel in every mission is the flamethrower,
 * the second the rocket launcher and the third a tank upgrade; the rest are
 * drawn from the whole list.
 */
export type Loot = { weapon: WeaponId; ammo: number | null; upgrade?: undefined } | { upgrade: VehicleKind; weapon?: undefined };

export const LOOT: Loot[] = [
  { weapon: "flamer", ammo: null },
  { weapon: "rocket", ammo: 4 },
  { upgrade: "tank" },
  { weapon: "grenade", ammo: 3 },
  { weapon: "medkit", ammo: 1 },
  { weapon: "sniper", ammo: null },
  { upgrade: "jeep" },
  { upgrade: "plane" },
  { upgrade: "heli" },
  { upgrade: "boat" },
  { upgrade: "tank" },
  { upgrade: "ship" },
  { upgrade: "sub" },
];

export function lootIn(barrel: number, rnd: () => number): Loot {
  return { ...(LOOT[barrel] ?? LOOT[Math.floor(rnd() * LOOT.length)]!) };
}

/** The hero's kit at the start of a mission: what rank brings, and everything ever found in a barrel. */
export function heroPack(era: Era, wins: number, found: WeaponId[] = []): Array<{ weapon: WeaponId; ammo: number | null }> {
  const pack = HERO_KIT.filter((k) => wins >= k.from).map((k) => ({ weapon: k.weapon === "era-rifle" ? rifleFor(era) : k.weapon, ammo: k.ammo }));
  for (const weapon of found) {
    if (pack.some((k) => k.weapon === weapon)) continue;
    const loot = LOOT.find((l) => l.weapon === weapon);
    pack.push({ weapon, ammo: loot?.weapon ? loot.ammo : null });
  }
  return pack;
}

// ---------------------------------------------------------------------------
// Roles: what kind of soldier someone is. Also just a table.

export type RoleId = "rifleman" | "sniper" | "grenadier";

export interface RoleSpec {
  label: string;
  /** Null means the era's rifle. */
  weapon: WeaponId | null;
  hp: number;
  speed: number;
  /** How far they can see an enemy. */
  sight: number;
  /** How close they get before stopping to fight. */
  keep: number;
}

export const ROLES: Record<RoleId, RoleSpec> = {
  rifleman: { label: "Rifleman", weapon: null, hp: 2, speed: 4.2, sight: 34, keep: 18 },
  sniper: { label: "Sniper", weapon: "sniper", hp: 2, speed: 3.6, sight: 60, keep: 50 },
  grenadier: { label: "Grenadier", weapon: "grenade", hp: 3, speed: 4.0, sight: 26, keep: 16 },
};

export function roleWeapon(role: RoleId, era: Era): WeaponId {
  return ROLES[role].weapon ?? rifleFor(era);
}

/** Your squad, in the order they join you: a rifleman, then a grenadier, then a sniper. Healing is the medic tent's job. */
const SQUAD_ORDER: RoleId[] = ["rifleman", "grenadier", "sniper", "rifleman", "rifleman", "grenadier"];
export function squadRole(slot: number): RoleId {
  return SQUAD_ORDER[slot % SQUAD_ORDER.length]!;
}

/** Red's guards: snipers turn up from the second mission, grenadiers from the third. */
export function redRole(n: number, i: number): RoleId {
  if (n >= 1 && i % 6 === 2) return "sniper";
  if (n >= 2 && i % 6 === 4) return "grenadier";
  return "rifleman";
}

// ---------------------------------------------------------------------------
// Firing

/**
 * The shot a weapon makes from one point toward another. A thrown weapon is
 * aimed to come down on the spot: its upward speed is whatever keeps it in
 * the air for the time its forward speed needs to get there.
 */
export function shoot(
  spec: WeaponSpec,
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  who: { team: Team; id: number },
  rnd: () => number,
  extraSpread = 0,
): Bullet {
  const spread = spec.spread + extraSpread;
  const yaw = Math.atan2(to.x - from.x, to.z - from.z) + (rnd() * 2 - 1) * spread;
  const flat = Math.hypot(to.x - from.x, to.z - from.z);
  if (spec.lob) {
    const reach = Math.min(flat, spec.range) * (1 + (rnd() * 2 - 1) * spread);
    const t = Math.max(0.4, reach / spec.speed);
    const vy = ((to.y - from.y) + 0.5 * GRAVITY * t * t) / t;
    return { team: who.team, x: from.x, y: from.y, z: from.z, vx: Math.sin(yaw) * spec.speed, vy, vz: Math.cos(yaw) * spec.speed, damage: spec.damage, splash: spec.splash, falls: true, life: 6, from: who.id, burn: spec.burn };
  }
  const pitch = Math.atan2(to.y - from.y, flat) + (rnd() * 2 - 1) * spread * 0.5;
  return {
    team: who.team,
    x: from.x,
    y: from.y,
    z: from.z,
    vx: Math.sin(yaw) * Math.cos(pitch) * spec.speed,
    vy: Math.sin(pitch) * spec.speed,
    vz: Math.cos(yaw) * Math.cos(pitch) * spec.speed,
    damage: spec.damage,
    splash: spec.splash,
    falls: false,
    // A flame dies out at the end of its reach; a bullet flies on a little past it.
    life: spec.burn > 0 ? spec.range / spec.speed : Math.max(1.2, spec.range / spec.speed + 0.3),
    from: who.id,
    burn: spec.burn,
  };
}
