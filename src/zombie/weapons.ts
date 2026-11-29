import { WEAPONS as ARMY, type WeaponSpec } from "../army/weapons";

/**
 * What the hero can carry, as data in Red vs Blue's own `WeaponSpec`, plus how
 * many pellets a shot sprays. The pistol never runs out; everything else is
 * found in the supply crates.
 */

export type WeaponId = "pistol" | "shotgun" | "smg" | "grenade" | "medkit";

export interface Gun extends WeaponSpec {
  /** Pellets in one shot: a shotgun sprays several, each its own bullet. */
  pellets: number;
}

export const WEAPONS: Record<WeaponId, Gun> = {
  pistol: { name: "Pistol", icon: "🔫", rate: 0.32, damage: 1, speed: 80, spread: 0.02, splash: 0, lob: false, range: 40, heals: 0, burn: 0, pellets: 1 },
  shotgun: { name: "Shotgun", icon: "💥", rate: 0.8, damage: 1, speed: 70, spread: 0.11, splash: 0, lob: false, range: 18, heals: 0, burn: 0, pellets: 6 },
  smg: { name: "Machine gun", icon: "🔫", rate: 0.09, damage: 1, speed: 80, spread: 0.05, splash: 0, lob: false, range: 40, heals: 0, burn: 0, pellets: 1 },
  grenade: { ...ARMY.grenade, damage: 4, splash: 5, pellets: 1 },
  medkit: { ...ARMY.medkit, pellets: 1 },
};

/** A crate's contents. */
export interface Supply {
  weapon: WeaponId;
  ammo: number;
}

/** What crates hold, in turn: the first a shotgun, so the first crate you open always changes the game. */
export const SUPPLIES: Supply[] = [
  { weapon: "shotgun", ammo: 12 },
  { weapon: "medkit", ammo: 1 },
  { weapon: "smg", ammo: 90 },
  { weapon: "grenade", ammo: 3 },
  { weapon: "shotgun", ammo: 12 },
  { weapon: "medkit", ammo: 1 },
];

export function supplyIn(crate: number): Supply {
  return { ...SUPPLIES[crate % SUPPLIES.length]! };
}

export const START_PACK: Array<{ weapon: WeaponId; ammo: number | null }> = [{ weapon: "pistol", ammo: null }];
