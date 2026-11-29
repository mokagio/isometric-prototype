import type { Song } from "../music";

/** A bouncy oom-pah tune for sneaking about the farm; it speeds up while a farmer is after you. */
export const CARROT_CAPER: Song = {
  bpm: 132,
  lead: `F5 . A5 . C6 . A5 . | Bb5 . G5 . E5 . C5 . | F5 . A5 . C6 . F6 . | E6 . C6 . A5 . . .
         D6 . Bb5 . G5 . Bb5 . | C6 . A5 . F5 . A5 . | G5 . E5 . C5 . E5 . | F5 . . . F5 . . .`,
  bass: `F2 . . . C3 . . . F2 . . . C3 . . . | F2 . . . C3 . . . C2 . . . G2 . . .
         Bb2 . . . F3 . . . F2 . . . C3 . . . | C2 . . . G2 . . . F2 . . . C3 . . .`,
  drums: "k . h . s . h w k . h . s . w w",
  whistle: "up",
};

/** Tiptoeing round the dungeon: plucky, minor, and a slide whistle down at the end. */
export const SNEAKY_CELLAR: Song = {
  bpm: 100,
  lead: "D5 . . F5 . . A5 . | . . G5 . F5 . E5 . | D5 . . F5 . . A5 . | Bb5 . A5 . G5 . A5 .",
  bass: "D2 . . . A2 . . . D2 . . . A2 . . . | Bb1 . . . F2 . . . A1 . . . E2 . . .",
  drums: "w . . w . . h . w . . w . . h .",
  whistle: "down",
};
