import type { Song } from "../music";

/** The mailman's round: a jaunty tiptoe past the dogs. */
export const TIPTOE_POSTIE: Song = {
  bpm: 116,
  lead: "G5 . . B5 . . D6 . | . . B5 . G5 . . . | A5 . . C6 . . E6 . | D6 . B5 . A5 . . .",
  bass: "G2 . . . D3 . . . G2 . . . D3 . . . | A2 . . . E3 . . . D2 . . . A2 . . .",
  drums: "k . w . s . w . k . w w s . w .",
  whistle: "up",
};

/** The dog's chase: a gallop in a minor key, quicker while the mailman is running. */
export const GALLOPING_MAIL: Song = {
  bpm: 150,
  lead: `C5 C5 Eb5 . G5 . C6 . | Bb5 . G5 . Eb5 . G5 . | Ab5 Ab5 C6 . Eb6 . C6 . | B5 . G5 . D5 . G5 .
         C5 C5 Eb5 . G5 . C6 . | D6 . C6 . Bb5 . Ab5 . | G5 . F5 . Eb5 . D5 . | C5 . G4 . C5 . . .`,
  bass: `C2 . G2 . C2 . G2 . C2 . G2 . C2 . G2 . | Ab1 . Eb2 . Ab1 . Eb2 . G1 . D2 . G1 . D2 .
         C2 . G2 . C2 . G2 . Bb1 . F2 . Ab1 . Eb2 . | G1 . D2 . G1 . B1 . C2 . G2 . C2 . . .`,
  drums: "k h s h k h s h k h s h k s s s",
  whistle: "up",
};
