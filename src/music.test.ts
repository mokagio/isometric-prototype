import { describe, expect, it } from "vitest";
import { CARROT_CAPER, SNEAKY_CELLAR } from "./bunny/songs";
import { GALLOPING_MAIL, TIPTOE_POSTIE } from "./mail/songs";
import { CLOSING_TIME, RUN_FOR_IT } from "./munch/songs";
import { freq, steps } from "./music";

describe("music", () => {
  it("knows where the notes are", () => {
    expect(freq("A4")).toBeCloseTo(440);
    expect(freq("C4")).toBeCloseTo(261.63, 1);
    expect(freq("Bb3")).toBeCloseTo(freq("A#3"));
    expect(freq("A5")).toBeCloseTo(880);
    expect(() => freq("H2")).toThrow();
  });

  it("reads a line as one entry per sixteenth, ignoring the bar lines", () => {
    expect(steps("C4 . | E4 .")).toEqual(["C4", null, "E4", null]);
  });

  it("every song's notes are real notes, its lead fills whole bars, and its bass and drums loop evenly inside it", () => {
    for (const s of [CARROT_CAPER, SNEAKY_CELLAR, TIPTOE_POSTIE, GALLOPING_MAIL, CLOSING_TIME, RUN_FOR_IT]) {
      const lead = steps(s.lead);
      const bass = steps(s.bass);
      const drums = steps(s.drums);
      expect(lead.length % 16).toBe(0);
      expect(lead.length % bass.length).toBe(0);
      expect(lead.length % drums.length).toBe(0);
      for (const n of [...lead, ...bass]) if (n) expect(Number.isFinite(freq(n))).toBe(true);
      for (const d of drums) if (d) expect("kshw").toContain(d);
    }
  });
});
