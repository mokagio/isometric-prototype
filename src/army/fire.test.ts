import { describe, expect, it } from "vitest";
import { CATCH, FLAME_REACH, igniteNear, inFire, MAX_FIRES, SPREAD_EVERY, SPREAD_REACH, stepFires, THING_BURN, WRECK_BURN, type Fire } from "./fire";
import type { Circle, Rect } from "./missions";
import { missionAt } from "./missions";
import { harm, IDLE, setupWorld, stepWorld } from "./systems";

const tree = (x: number, z: number): Circle => ({ x, z, r: 1.1, h: 7, kind: "tree" });
const always = (): number => 0;

describe("fire", () => {
  it("a flame landing by something that burns sets it alight, and nothing else", () => {
    const t = tree(0, 0);
    const rock: Circle = { x: 5, z: 0, r: 1.5, h: 2, kind: "rock" };
    const crate: Rect = { x: 0, z: 10, w: 1.8, d: 1.8, h: 1.4, kind: "crate" };
    const l = { circles: [t, rock], rects: [crate] };
    const fires: Fire[] = [];
    expect(igniteNear(l, fires, 5, 0)).toBeNull();
    expect(igniteNear(l, fires, 0, t.r + FLAME_REACH * 0.9)?.thing).toBe(t);
    expect(igniteNear(l, fires, 0, 10 + 0.9 + FLAME_REACH * 0.5)?.thing).toBe(crate);
    // Already alight: a second flame lights nothing new.
    expect(igniteNear(l, fires, 0, t.r)).toBeNull();
  });

  it("spreads to whatever will burn close by, and no further", () => {
    const near = tree(0, 0);
    const next = tree(1.1 * 1.6 + SPREAD_REACH, 0);
    const far = tree(60, 0);
    const l = { circles: [near, next, far], rects: [] };
    const fires: Fire[] = [];
    igniteNear(l, fires, 0, 0);
    stepFires(l, fires, SPREAD_EVERY + 0.01, always);
    expect(fires.map((f) => f.thing)).toEqual([near, next]);
    for (let t = 0; t < 60; t++) stepFires(l, fires, 1, always);
    expect(far.burnt).toBeFalsy();
  });

  it("burns out, leaves it charred, and a charred thing never burns again", () => {
    const t = tree(0, 0);
    const l = { circles: [t], rects: [] };
    const fires: Fire[] = [];
    igniteNear(l, fires, 0, 0);
    const { out } = stepFires(l, fires, THING_BURN + 0.1, always);
    expect(out).toEqual([t]);
    expect(fires).toEqual([]);
    expect(t.burnt).toBe(true);
    expect(igniteNear(l, fires, 0, 0)).toBeNull();
  });

  it("stops spreading at MAX_FIRES, so a forest burns a patch at a time", () => {
    const forest = Array.from({ length: 200 }, (_, i) => tree((i % 20) * 3, Math.floor(i / 20) * 3));
    const l = { circles: forest, rects: [] };
    const fires: Fire[] = [];
    igniteNear(l, fires, 0, 0);
    for (let t = 0; t < 40; t++) {
      stepFires(l, fires, 0.5, always);
      expect(fires.length).toBeLessThanOrEqual(MAX_FIRES);
    }
  });

  it("only catches someone standing in it, not on a floor above it", () => {
    const f: Fire = { x: 0, y: 0, z: 0, r: 2, h: 3, left: 5, spreadIn: 5 };
    expect(inFire(f, { x: 1, y: 0, z: 0 })).toBe(true);
    expect(inFire(f, { x: 5, y: 0, z: 0 })).toBe(false);
    expect(inFire(f, { x: 1, y: 7, z: 0 })).toBe(false);
  });
});

describe("fire in a battle", () => {
  const run = (w: ReturnType<typeof setupWorld>, seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, IDLE, () => 0.5);
  };
  const quiet = (): ReturnType<typeof setupWorld> => {
    const w = setupWorld(missionAt("ww2", 3), 0);
    for (const e of w.entities.filter((x) => x.team === "red" || x.kind === "barrel")) w.remove(e);
    return w;
  };

  it("a vehicle blown up under you throws you clear of its flames", () => {
    const w = quiet();
    const boat = w.entities.find((e) => e.car?.kind === "boat")!;
    const hero = w.hero();
    hero.riding = boat;
    boat.car!.manned = true;
    harm(w, boat, 999);
    expect(hero.riding).toBeNull();
    expect(w.fires.some((f) => inFire(f, hero.place))).toBe(false);
  });

  it("a vehicle that is blown up burns, and walking into it sets you on fire", () => {
    const w = quiet();
    const boat = w.entities.find((e) => e.car?.kind === "boat")!;
    // Right up against the beach, so the flames reach the sand.
    boat.place.x = w.layout.sea.x0 + 2;
    harm(w, boat, 999);
    expect(w.fires.some((f) => f.car === boat.id && f.left === WRECK_BURN)).toBe(true);
    const hero = w.hero();
    const before = hero.health!.hp;
    Object.assign(hero.place, { x: w.layout.sea.x0 - 0.5, y: 0, z: boat.place.z });
    run(w, 1 / 30);
    expect(hero.burning).toBeTruthy();
    // Out of the flames again, it burns on for CATCH seconds: a heart a second.
    Object.assign(hero.place, { x: boat.place.x - 30, z: boat.place.z });
    run(w, CATCH + 1);
    expect(hero.health!.hp).toBe(before - Math.floor(CATCH));
    expect(hero.burning).toBeFalsy();
  });

  it("the flamethrower sets a tree alight", () => {
    const w = quiet();
    const hero = w.hero();
    const t = w.layout.circles.find((c) => c.kind === "tree")!;
    hero.arms!.pack = [{ weapon: "flamer", ammo: null }];
    hero.arms!.held = 0;
    // Stand a few metres off, facing it.
    const yaw = Math.atan2(t.x - (t.x + 5), 0);
    Object.assign(hero.place, { x: t.x + 5, y: 0, z: t.z, yaw });
    for (let i = 0; i < 60 && !w.fires.some((f) => f.thing === t); i++) stepWorld(w, 1 / 30, { ...IDLE, firing: true, aimYaw: yaw }, () => 0.5);
    expect(w.fires.some((f) => f.thing === t)).toBe(true);
  });
});
