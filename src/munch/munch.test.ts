import { describe, expect, it } from "vitest";
import { pushOut } from "../army/missions";
import { booAt, DOOR, MASCOT_SPEED, newCatch, nightAt, stepCatch, TOUCH, type CatchGame, type CatchInput } from "./catcher";
import { cellOf, distances, HALF_L, layoutRestaurant, openCells } from "./restaurant";
import { CATCH, CLOWN_LEVEL, FOV, LEVELS, MASCOTS, levelAt, mascotSpeed, newThief, RUN, sees, stepThief, thiefOffer, type ThiefGame, type ThiefInput } from "./thief";

const STILL: ThiefInput = { move: { x: 0, z: 0 }, yaw: Math.PI, act: false };
const run = (g: ThiefGame, seconds: number, input = STILL): void => {
  for (let t = 0; t < seconds && !g.done; t += 1 / 30) stepThief(g, 1 / 30, input);
};
const press = (g: ThiefGame): void => stepThief(g, 1 / 30, { ...STILL, yaw: g.yaw, act: true });
/** A level with its mascots parked far off, facing the wall. */
const alone = (n = 0): ThiefGame => {
  const g = newThief(n);
  for (const m of g.mascots) Object.assign(m, { x: 18, z: -13, yaw: Math.PI });
  g.place.patrol = [{ x: 18, z: -13 }];
  for (const m of g.mascots) m.next = 0;
  return g;
};

describe("the restaurant", () => {
  it("lets a mascot walk from its den to every hiding place, every food spot and the way out", () => {
    const r = layoutRestaurant();
    r.exit.h = 0;
    const open = openCells(r);
    for (const den of r.dens) {
      const d = distances(open, cellOf(den.x, den.z));
      for (const h of r.hides) expect(d[cellOf(h.door.x, h.door.z)], `${h.kind} at ${h.x},${h.z}`).toBeGreaterThanOrEqual(0);
      for (const p of r.patrol) expect(d[cellOf(p.x, p.z)], `patrol ${p.x},${p.z}`).toBeGreaterThanOrEqual(0);
      expect(d[cellOf(DOOR.x, DOOR.z)]).toBeGreaterThanOrEqual(0);
    }
  });

  it("every food spot is within reach of somewhere you can stand", () => {
    const r = layoutRestaurant();
    for (const f of r.foodSpots) {
      let ok = false;
      for (let a = 0; a < Math.PI * 2 && !ok; a += 0.3) {
        for (const reach of [0.8, 1.2, 1.6]) {
          const x = f.x + Math.sin(a) * reach;
          const z = f.z + Math.cos(a) * reach;
          const p = pushOut(r, x, z, 0.35);
          if (Math.hypot(p.x - x, p.z - z) < 0.01) ok = true;
        }
      }
      expect(ok, `${f.x},${f.z}`).toBe(true);
    }
  });
});

describe("levels", () => {
  it("there are thirty, each wanting more food, with more and quicker mascots", () => {
    expect(LEVELS).toBe(30);
    for (let n = 1; n < LEVELS; n++) {
      if (n === CLOWN_LEVEL || n === CLOWN_LEVEL + 1) continue;
      const a = levelAt(n - 1);
      const b = levelAt(n);
      expect(b.need).toBeGreaterThanOrEqual(a.need);
      expect(b.mascots).toBeGreaterThanOrEqual(a.mascots);
      expect(b.chase).toBeGreaterThanOrEqual(a.chase);
      expect(b.need).toBeLessThanOrEqual(b.food);
    }
    expect(levelAt(LEVELS - 1).mascots).toBeGreaterThan(levelAt(0).mascots);
  });

  it("every everyday mascot walks in once before any of them comes back", () => {
    for (const k of ["vanilla", "strawberry", "chocolate", "chips", "cookie", "senior", "sundae"] as const) expect(MASCOTS).toContain(k);
    const dealt = Array.from({ length: LEVELS }, (_, n) => (n === CLOWN_LEVEL ? [] : newThief(n).mascots.map((m) => m.kind))).flat();
    expect(dealt.slice(0, MASCOTS.length)).toEqual(MASCOTS);
  });

  it("one of the first few levels is Rumbles the clown's, alone, and he can still be outrun", () => {
    expect(CLOWN_LEVEL).toBeLessThan(5);
    const g = newThief(CLOWN_LEVEL);
    expect(g.mascots.map((m) => m.kind)).toEqual(["rumbles"]);
    expect(newThief(CLOWN_LEVEL + 1).mascots.some((m) => m.kind === "rumbles")).toBe(false);
    expect(newThief(LEVELS - 1).mascots.some((m) => m.kind === "rumbles")).toBe(false);
    g.anger = 1;
    g.mascots[0]!.mind = "chase";
    expect(mascotSpeed(g, g.mascots[0]!)).toBeLessThan(RUN);
  });

  it("you can always outrun a mascot, however angry", () => {
    const g = newThief(LEVELS - 1);
    g.anger = 1;
    for (const m of g.mascots) {
      m.mind = "chase";
      expect(mascotSpeed(g, m)).toBeLessThan(RUN);
    }
  });
});

describe("stealing", () => {
  it("each grab scores, makes the mascots angrier, and enough of them open the way out", () => {
    const g = alone(0);
    let before = 0;
    for (let i = 0; i < g.level.need; i++) {
      const f = g.food[i]!;
      Object.assign(g, { x: f.x, z: f.z + 1.2 });
      if (thiefOffer(g) !== "grab") Object.assign(g, { x: f.x, z: f.z - 1.2 });
      expect(thiefOffer(g)).toBe("grab");
      press(g);
      expect(g.anger).toBeGreaterThan(before);
      before = g.anger;
    }
    expect(g.points).toBeGreaterThan(0);
    expect(g.exitOpen).toBe(true);
    Object.assign(g, { x: 0, z: HALF_L - 2 });
    run(g, 1, { ...STILL, move: { x: 0, z: 1 } });
    expect(g.done).toBe("escaped");
  });

  it("the way out stays shut until then", () => {
    const g = alone(0);
    Object.assign(g, { x: 0, z: HALF_L - 2 });
    run(g, 1, { ...STILL, move: { x: 0, z: 1 } });
    expect(g.done).toBe(null);
  });

  it("a grab is heard by a mascot nearby, which comes to look", () => {
    const g = alone(0);
    const f = g.food[0]!;
    const m = g.mascots[0]!;
    Object.assign(m, { x: f.x + 8, z: f.z, yaw: 0, mind: "patrol" });
    Object.assign(g, { x: f.x, z: f.z + 1.2 });
    if (thiefOffer(g) !== "grab") Object.assign(g, { x: f.x, z: f.z - 1.2 });
    press(g);
    expect(["listen", "chase"]).toContain(m.mind);
  });
});

describe("mascots", () => {
  it("see you in front of them, not behind", () => {
    const g = alone(0);
    const m = g.mascots[0]!;
    Object.assign(m, { x: 0, z: 5, yaw: 0 });
    Object.assign(g, { x: 0, z: 9 });
    expect(sees(g, m)).toBe(true);
    m.yaw = Math.PI;
    expect(sees(g, m)).toBe(false);
    expect(FOV).toBeLessThan(Math.PI / 2);
  });

  it("chase you, and catching you ends the level", () => {
    const g = alone(0);
    const m = g.mascots[0]!;
    Object.assign(m, { x: 3.5, z: 5, yaw: 0 });
    Object.assign(g, { x: 3.5, z: 8 });
    run(g, 3);
    expect(g.done).toBe("caught");
    expect(g.events.some((e) => e.type === "caught")).toBe(true);
    expect(CATCH).toBeGreaterThan(0);
  });

  it("walk past a hiding place they did not see you go into", () => {
    const g = alone(0);
    const h = g.place.hides.find((s) => s.kind === "table")!;
    Object.assign(g, { x: h.door.x, z: h.door.z });
    press(g);
    expect(g.hidden).toBe(h);
    const m = g.mascots[0]!;
    Object.assign(m, { x: h.x, z: h.z - 3, mind: "patrol" });
    g.place.patrol = [{ x: h.x + 6, z: h.z - 3 }, { x: h.x - 6, z: h.z - 3 }];
    m.next = 0;
    run(g, 8);
    expect(g.done).toBe(null);
  });

  it("but one that watched you hide comes and pulls you out", () => {
    const g = alone(0);
    const h = g.place.hides.find((s) => s.kind === "table" && s.x === 0)!;
    const m = g.mascots[0]!;
    Object.assign(g, { x: h.door.x, z: h.door.z });
    Object.assign(m, { x: h.door.x, z: h.door.z - 5, yaw: 0, mind: "patrol" });
    expect(sees(g, m)).toBe(true);
    press(g);
    run(g, 6);
    expect(g.done).toBe("caught");
  });

  it("now and then a face looms in the dark ahead, but only while nothing is chasing you", () => {
    const g = alone(0);
    g.peek = 0.01;
    run(g, 0.1);
    expect(g.done).toBe(null);
    expect(g.events.some((e) => e.type === "peek") || g.peek > 1).toBe(true);
  });
});

describe("playing the mascot", () => {
  const IDLE: CatchInput = { move: { x: 0, z: 0 }, act: false };
  const runCatch = (g: CatchGame, seconds: number, input = IDLE): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepCatch(g, 1 / 30, input);
  };

  it("kids come in through the door, go for the food, and run out with it", () => {
    const g = newCatch(0);
    Object.assign(g, { x: 18, z: -13 });
    runCatch(g, 3);
    expect(g.kids.length).toBeGreaterThan(0);
    runCatch(g, 60);
    expect(g.escaped).toBeGreaterThan(0);
  });

  it("a kid you touch is caught, and its food goes back", () => {
    const g = newCatch(0);
    runCatch(g, 2.5);
    const k = g.kids[0]!;
    Object.assign(k, { x: 3.5, z: 0 });
    k.holding = g.food[0]!;
    g.food[0]!.taken = true;
    Object.assign(g, { x: k.x + TOUCH * 0.5, z: k.z });
    runCatch(g, 1 / 30);
    expect(k.mind).toBe("caught");
    expect(g.food[0]!.taken).toBe(false);
    expect(g.points).toBeGreaterThan(0);
  });

  it("a kid that sees you hides, and if you saw it hide, BOO gets it", () => {
    const g = newCatch(0);
    runCatch(g, 2.5);
    const k = g.kids[0]!;
    const h = g.place.hides.find((s) => s.kind === "table")!;
    Object.assign(k, { x: h.door.x, z: h.door.z - 0.5, mind: "sneak", holding: null });
    Object.assign(g, { x: h.door.x, z: h.door.z - 6 });
    runCatch(g, 2);
    expect(k.mind).toBe("hiding");
    expect(k.watched).toBe(true);
    Object.assign(g, { x: h.door.x, z: h.door.z - 1 });
    expect(booAt(g)).toBe(k);
    stepCatch(g, 1 / 30, { ...IDLE, act: true });
    expect(k.mind).toBe("caught");
  });

  it("is lost when too many get away, and won when every kid is dealt with", () => {
    const g = newCatch(0);
    g.escaped = g.night.allowed + 1;
    runCatch(g, 1 / 30);
    expect(g.done).toBe("lost");
    const h = newCatch(0);
    h.coming = 0;
    runCatch(h, 1 / 30);
    expect(h.done).toBe("won");
    for (let n = 0; n < LEVELS; n++) expect(nightAt(n).run).toBeLessThan(MASCOT_SPEED);
  });
});
