import { describe, expect, it } from "vitest";
import {
  canSee,
  FRIEND_SPOT,
  KEY_SPOT,
  MY_LOCKER,
  centreOf,
  corridorSpot,
  distances,
  inCorridor,
  JANITOR_START,
  LOCKED,
  makeFloor,
  MUD_SPOT,
  pagePlaces,
  PAGES,
  PAGES_PER_PART,
  partAt,
  pushOut,
  RING,
  ROOMS,
  SCIENCE,
  START,
  STAIRS_Z,
  TEACHERS,
  W,
  walkable,
} from "./floor";
import { advanceHall, angry, decodeHall, freshHall, friendLines, goalText, takePage, teacherLines, type Hall, type HallEvent } from "./hall";
import { AFTER_CATCH_CALM, ALERT_TIME, JANITOR_SPEED, LOSE_TIME, makeJanitor, MOP_SPEED, updateJanitor, WAIT_GAP, type Seen } from "./janitor";
import { makeWalker, wander } from "./wander";

const at = (field: Int16Array, p: { x: number; z: number }): number => field[Math.floor(p.x) + Math.floor(p.z) * W]!;
const seeded = (s = 1): (() => number) => {
  let seed = s;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
};
const PAGE_LIST = pagePlaces();

describe("the ground floor", () => {
  it("is a square of corridors you can walk all the way round with every door open, but for the stairs", () => {
    const floor = makeFloor(3);
    const reach = distances(floor, START.x, START.z);
    // Each corner of the square.
    for (const c of [
      { x: RING.x1 - 1, z: RING.z1 - 1 },
      { x: RING.x1 - 1, z: RING.z0 + 1 },
      { x: RING.x0 + 1, z: RING.z0 + 1 },
    ]) {
      expect(at(reach, c), `${c.x},${c.z}`).toBeGreaterThan(0);
    }
    // The stairs close the square: from the foot of the stairs, the corner just past them is the whole way round.
    const west = distances(floor, RING.x0 + 1.5, STAIRS_Z - 2);
    expect(at(west, { x: RING.x0 + 1.5, z: RING.z1 - 1 })).toBeGreaterThan(100);
  });

  it("lets you stand at the front door, the janitor's start, every teacher's spot and the sink", () => {
    const floor = makeFloor();
    for (const p of [START, JANITOR_START, ...TEACHERS, MUD_SPOT]) expect(walkable(floor, Math.floor(p.x), Math.floor(p.z)), `${p.x},${p.z}`).toBe(true);
  });

  it("has no locked doors: every part of the square is open from the start", () => {
    const reach = distances(makeFloor(), START.x, START.z);
    LOCKED.forEach((d, i) => {
      const c = centreOf(d.cells);
      const beyond = { x: c.x + d.through.x * 2, z: c.z + d.through.z * 2 };
      expect(at(reach, beyond), `past door ${i + 1}`).toBeGreaterThan(0);
      expect(partAt(beyond.x, beyond.z)).toBe(i + 1);
    });
  });

  it("puts Sam, his key and your locker where you can get to them", () => {
    const floor = makeFloor();
    const reach = distances(floor, START.x, START.z);
    for (const p of [FRIEND_SPOT, KEY_SPOT, MY_LOCKER.reach]) expect(at(reach, p), `${p.x},${p.z}`).toBeGreaterThan(0);
    expect(walkable(floor, Math.floor(MY_LOCKER.x), Math.floor(MY_LOCKER.z) - 1)).toBe(false);
  });

  it("has the science lab in the first part, straight ahead of the front door", () => {
    expect(SCIENCE.part).toBe(0);
    expect(at(distances(makeFloor(0), START.x, START.z), MUD_SPOT)).toBeGreaterThan(0);
  });

  it("only ever has the one floor: the stairs are roped off", () => {
    const floor = makeFloor(3);
    expect(walkable(floor, RING.x0 + 1, STAIRS_Z)).toBe(false);
    const p = pushOut(floor, RING.x0 + 2, STAIRS_Z + 0.2, 0.3);
    expect(p.z).toBeLessThanOrEqual(STAIRS_Z - 0.3 + 1e-9);
  });

  it("reaches every classroom from its part", () => {
    const floor = makeFloor(3);
    const reach = distances(floor, START.x, START.z);
    for (const r of ROOMS) expect(at(reach, centreOf(r.door)), r.name).toBeGreaterThan(0);
  });

  it("can't see through walls, but can over desks", () => {
    const floor = makeFloor();
    expect(canSee(floor, 30, 50, 40, 50, 20)).toBe(true);
    expect(canSee(floor, 26, 50, 26, 40, 20)).toBe(false);
  });
});

describe("the homework pages", () => {
  it("are ten, four in the first part and three in each of the next two", () => {
    expect(PAGES).toBe(10);
    expect(PAGE_LIST).toHaveLength(10);
    PAGES_PER_PART.forEach((n, part) => expect(PAGE_LIST.filter((p) => p.part === part)).toHaveLength(n));
  });

  it("each lie where you can walk right up to it once its part is open, in its own part", () => {
    for (const p of PAGE_LIST) {
      const reach = distances(makeFloor(p.part), START.x, START.z);
      expect(at(reach, p), `page ${p.id}`).toBeGreaterThan(0);
      expect(partAt(p.x, p.z)).toBe(p.part);
    }
  });

  it("aren't too hard: one in each part lies out in the corridor", () => {
    for (let part = 0; part < 3; part++) expect(PAGE_LIST.some((p) => p.part === part && inCorridor(p.x, p.z))).toBe(true);
  });

  it("lie in the same places every game", () => {
    expect(pagePlaces()).toEqual(PAGE_LIST);
  });
});

describe("the story inside", () => {
  const play = (h: Hall, ...events: HallEvent[]): Hall => events.reduce((acc, e) => advanceHall(acc, e), h);

  it("goes mud, footprints, chase, Sam, key, locker, hand it in", () => {
    let h = freshHall();
    expect(angry(h)).toBe(false);
    for (const e of ["makeMud", "spotted", "talkSam", "takeKey", "openLocker", "give"] as const) {
      // Nothing later in the story counts before its turn.
      expect(advanceHall(h, "give")).toEqual(h.step === "give" ? { ...h, step: "done" } : h);
      h = advanceHall(h, e);
    }
    expect(h.step).toBe("done");
  });

  it("doesn't need a single bonus page to hand the homework in", () => {
    const h = play(freshHall(), "makeMud", "spotted", "talkSam", "takeKey", "openLocker", "give");
    expect(h).toEqual({ step: "done", found: [] });
    expect(goalText(h, PAGES)).toMatch(/0 of 10/);
  });

  it("has Sam explain the locker and the lost key", () => {
    const lines = friendLines(play(freshHall(), "makeMud", "spotted")).join(" ");
    expect(lines).toMatch(/locker/);
    expect(lines).toMatch(/key/);
  });

  it("ignores pages until the chase is on, then counts each once", () => {
    expect(takePage(freshHall(), 0).found).toEqual([]);
    let h = play(freshHall(), "makeMud", "spotted");
    h = takePage(takePage(h, 3), 3);
    expect(h.found).toEqual([3]);
  });

  it("gives a gold star for bonus pages at hand-in", () => {
    const h = { ...play(freshHall(), "makeMud", "spotted", "talkSam", "takeKey", "openLocker"), found: [1, 2] };
    expect(teacherLines(0, h, PAGES).join(" ")).toMatch(/2 extra pages/);
  });

  it("reads back a save, forgets muddy shoes, and starts over on a broken one", () => {
    expect(decodeHall(JSON.stringify({ step: "locker", found: [1, 2, 2, 99] }), PAGES)).toEqual({ step: "locker", found: [1, 2] });
    expect(decodeHall(JSON.stringify({ step: "track", found: [] }), PAGES).step).toBe("mud");
    expect(decodeHall(JSON.stringify({ opened: 2, step: "unlock" }), PAGES)).toEqual(freshHall());
    expect(decodeHall("{nope", PAGES)).toEqual(freshHall());
  });
});

describe("the janitor", () => {
  const run = (j: ReturnType<typeof makeJanitor>, secs: number, floor: ReturnType<typeof makeFloor>, hero: Seen, rand = seeded()): string[] => {
    const all: string[] = [];
    for (let t = 0; t < secs; t += 0.02) all.push(...updateJanitor(j, 0.02, floor, hero, rand));
    return all;
  };
  const wanted = (x: number, z: number, safe = false): Seen => ({ x, z, safe, wanted: true });

  it("wanders the corridors mopping, never staying in one place", () => {
    const floor = makeFloor();
    const j = makeJanitor(JANITOR_START);
    const spots = new Set<string>();
    for (let k = 0; k < 30; k++) {
      run(j, 1, floor, { x: START.x, z: START.z, safe: false, wanted: false });
      spots.add(`${Math.round(j.x / 4)},${Math.round(j.z / 4)}`);
    }
    expect(spots.size).toBeGreaterThan(3);
    expect(MOP_SPEED).toBeLessThan(JANITOR_SPEED);
  });

  it("minds nobody before the mud, even right next to him", () => {
    const floor = makeFloor();
    const j = makeJanitor(JANITOR_START);
    expect(run(j, 5, floor, { x: j.x + 1, z: j.z, safe: false, wanted: false })).toEqual([]);
    expect(j.state).toBe("mop");
  });

  it("once he's after you, shouts when he sees you and then runs", () => {
    const floor = makeFloor();
    const j = makeJanitor(JANITOR_START);
    const hero = wanted(JANITOR_START.x - 6, JANITOR_START.z);
    expect(run(j, 0.1, floor, hero)).toEqual(["alert"]);
    const x = j.x;
    run(j, ALERT_TIME - 0.2, floor, hero);
    expect(j.x).toBe(x);
    run(j, 0.8, floor, hero);
    expect(j.x).toBeLessThan(x - 1);
  });

  it("is slower than you, so running away works", () => {
    expect(JANITOR_SPEED).toBeLessThan(5.6);
  });

  it("catches a kid who stands still, then leaves them be for a while", () => {
    const floor = makeFloor();
    const j = makeJanitor(JANITOR_START);
    j.state = "chase";
    const events = run(j, 5, floor, wanted(JANITOR_START.x - 8, JANITOR_START.z));
    expect(events).toContain("caught");
    expect(j.state).toBe("mop");
    expect(j.calm).toBeGreaterThan(AFTER_CATCH_CALM - 5);
  });

  it("gives up when he loses sight of you", () => {
    const floor = makeFloor();
    const j = makeJanitor(JANITOR_START);
    j.state = "chase";
    // Hidden in the far corner of a classroom, out of sight and too far to reach in time.
    const events = run(j, LOSE_TIME + 0.5, floor, wanted(13.5, 61.5));
    expect(events).toContain("lost");
    expect(j.state).toBe("mop");
  });

  it("keeps his distance while you stand by a teacher", () => {
    const floor = makeFloor();
    const j = makeJanitor(JANITOR_START);
    j.state = "chase";
    const t = TEACHERS[0]!;
    const events = run(j, 8, floor, wanted(t.x, t.z, true));
    expect(events).not.toContain("caught");
    expect(events).toContain("wait");
    expect(Math.hypot(j.x - t.x, j.z - t.z)).toBeGreaterThan(WAIT_GAP - 0.5);
  });
});

describe("the kids in the corridors", () => {
  it("wander from spot to spot and pause", () => {
    const floor = makeFloor();
    const w = makeWalker(22, 49.5, 0.3);
    const rand = seeded(5);
    let arrived = 0;
    for (let t = 0; t < 240; t += 0.05) if (wander(w, 0.05, floor, rand, 2, [1, 2])) arrived++;
    expect(arrived).toBeGreaterThan(1);
    expect(corridorSpot(floor, 22, 49.5, rand)).not.toBeNull();
  });
});
