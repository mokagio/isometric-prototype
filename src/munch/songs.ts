import type { Song } from "../music";

/** A music box playing the restaurant's jingle, slowly, slightly wrong. */
export const CLOSING_TIME: Song = {
  bpm: 72,
  voice: "musicbox",
  lead: `E5 . G5 . B5 . . . | A5 . G5 . E5 . . . | F5 . A5 . C6 . . . | B5 . A5 . F5 . . .
         E5 . G5 . B5 . E6 . | D#6 . B5 . G5 . . . | F5 . E5 . D#5 . . . | E5 . . . . . . .`,
  bass: "E2 . . . . . . . | B1 . . . . . . . | F2 . . . . . . . | B1 . . . . . . .",
  drums: "w . . . . . . . . . . . . . . .",
};

/** Something is after you: low, quick, and urgent. */
export const RUN_FOR_IT: Song = {
  bpm: 150,
  lead: "E5 F5 E5 . E5 F5 E5 . | G5 F5 E5 . D#5 . E5 . | E5 F5 E5 . E5 F5 E5 . | A5 G5 F5 . E5 . . .",
  bass: "E2 E2 . E2 E2 . E2 . | E2 E2 . E2 F2 . E2 .",
  drums: "k . h k s . h . k . h k s . s s",
};
