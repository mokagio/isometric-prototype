import type { Era, VehicleKind } from "./missions";
import { MAX_MARK, type Upgrades } from "./vehicles";
import { WEAPONS, type WeaponId } from "./weapons";

/**
 * Each era is its own campaign: how many missions of it have been won, which
 * is also the rank. Weapons found in upgrade barrels are kept for good, in
 * both eras.
 */
export type Save = Record<Era, number> & { found: WeaponId[]; upgrades: Partial<Record<VehicleKind, Upgrades>> };

export const SAVE_KEY = "army:save";

export function freshSave(): Save {
  return { ww2: 0, modern: 0, found: [], upgrades: {} };
}

export function decodeSave(raw: string | null): Save {
  const out = freshSave();
  if (!raw) return out;
  try {
    const d = JSON.parse(raw) as Record<string, unknown>;
    if (typeof d !== "object" || d === null) return out;
    for (const era of ["ww2", "modern"] as const) {
      const v = d[era];
      if (typeof v === "number" && Number.isInteger(v) && v >= 0) out[era] = v;
    }
    if (Array.isArray(d.found)) out.found = d.found.filter((x): x is WeaponId => typeof x === "string" && x in WEAPONS);
    const ups = d.upgrades as Record<string, { mark?: unknown; fire?: unknown }> | undefined;
    if (ups && typeof ups === "object") {
      for (const kind of ["jeep", "tank", "heli", "plane", "boat", "ship", "sub"] as const) {
        const u = ups[kind];
        if (u && typeof u.mark === "number" && Number.isInteger(u.mark) && u.mark >= 1 && u.mark <= MAX_MARK) out.upgrades[kind] = { mark: u.mark, fire: u.fire === true };
      }
    }
  } catch {
    // a broken save starts both campaigns again
  }
  return out;
}

export function loadSave(): Save {
  try {
    return decodeSave(localStorage.getItem(SAVE_KEY));
  } catch {
    return freshSave();
  }
}

export function storeSave(save: Save): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // storage unavailable — the campaign just won't be remembered
  }
}
