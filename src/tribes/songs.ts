import type { Song } from "../music";

/** A march for gathering and building: bright, steady, and a slide whistle up at the end of each loop. */
export const BUILDERS_MARCH: Song = {
  bpm: 120,
  lead: `C5 . E5 . G5 . E5 . | F5 . A5 . C6 . A5 . | G5 . E5 . C5 . E5 . | D5 . . . G4 . . .
         C5 . E5 . G5 . C6 . | B5 . G5 . A5 . F5 . | E5 . G5 . D5 . B4 . | C5 . . . C5 . . .`,
  bass: `C3 . . . G2 . . . F2 . . . C3 . . . | C3 . . . G2 . . . G2 . . . D3 . . .
         C3 . . . G2 . . . G2 . . . F2 . . . | G2 . . . G2 . . . C3 . . . C3 . . .`,
  drums: "k . h . s . h . k . k . s . h w",
  whistle: "up",
};
