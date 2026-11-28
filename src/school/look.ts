import type { Build, Uniform } from "../gods/figure";

/** What the player picks on the way in: every choice is an index into one of these lists. */
export const SKINS = [0xf2d0b0, 0xe0ac7e, 0xc98e5c, 0x9a6440, 0x6a4028];
export const HAIRS = [0x2a1c12, 0x5a3a22, 0xa0642e, 0xe0b85a, 0xc8462a, 0x2f5fb8];
export const STYLES = ["short", "long", "bald"] as const;
export const SHIRTS = [0x2f6fb5, 0xd8382c, 0x3f9a3a, 0xf2c230, 0x8a4ab8, 0xf08aa8, 0x2aa8a8, 0x7a1f2e];
export const BANDS = [null, 0xf4f1e8, 0xd8382c, 0x2f6fb5, 0xf2c230] as const;

/** Grey shorts, white socks, a white shirt and the school's navy tie; only the jumper is the kid's own. */
export const SCHOOL_UNIFORM: Uniform = { legs: 0x5a5e66, long: false, socks: 0xf4f1e8, shirt: 0xf8f6f0, tie: 0x1f2a5a };

export interface Look {
  skin: number;
  hair: number;
  style: number;
  shirt: number;
  band: number;
}

export const DEFAULT_LOOK: Look = { skin: 1, hair: 1, style: 0, shirt: 0, band: 0 };

const LIMITS: Record<keyof Look, number> = { skin: SKINS.length, hair: HAIRS.length, style: STYLES.length, shirt: SHIRTS.length, band: BANDS.length };

/** Anything out of range falls back to the default, so an old or edited save still dresses somebody. */
export function cleanLook(raw: unknown): Look {
  const out = { ...DEFAULT_LOOK };
  if (typeof raw !== "object" || raw === null) return out;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(LIMITS) as Array<keyof Look>) {
    const v = r[k];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < LIMITS[k]) out[k] = v;
  }
  return out;
}

/** Step one choice round its list, either way. */
export function cycle(look: Look, key: keyof Look, by: number): Look {
  const n = LIMITS[key];
  return { ...look, [key]: (((look[key] + by) % n) + n) % n };
}

/** The doll that look dresses: a kid in the school uniform, jumper in the picked colour, no sword, no shield. */
export function kidBuild(look: Look): Build {
  return {
    body: "flesh",
    skin: SKINS[look.skin]!,
    hair: HAIRS[look.hair]!,
    hairStyle: STYLES[look.style]!,
    beard: null,
    band: BANDS[look.band] ?? null,
    tunic: SHIRTS[look.shirt]!,
    sandals: 0x1a1a22,
    eyes: 0x1b1b2a,
    eyeGlow: false,
    bulk: 0.9,
    shield: null,
    weapon: "sword",
    blade: 0x000000,
    cape: null,
    uniform: SCHOOL_UNIFORM,
  };
}
