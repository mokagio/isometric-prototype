import { describe, expect, it } from "vitest";
import { pushOut } from "../army/missions";
import { layoutCity, levelAt, PAD_R } from "./city";
import type { World } from "./ecs";
import { CRATE_REACH, HERO_HEARTS, HERO_SPEED, HURT_TIME, IDLE, MAX_ZOMBIES, RUN_OVER, setupWorld, SLEEP, stepWorld, zombieBodies, type PlayerInput } from "./systems";
import { WEAPONS } from "./weapons";
import { nextMind, SEARCH_TIME, ZOMBIES } from "./zombies";

const still = (): number => 0.5;
const run = (w: World, seconds: number, input: PlayerInput = IDLE): void => {
  for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, input, still);
};
/** A level with nobody in it but you, to set up one thing at a time. */
const empty = (n = 0): World => {
  const w = setupWorld(levelAt(n));
  for (const e of w.entities.filter((x) => x.kind === "zombie")) w.remove(e);
  w.nextHorde = 1e9;
  return w;
};
const putZombie = (w: World, kind: "walker" | "runner" | "brute", x: number, z: number): ReturnType<World["add"]> =>
  w.add({ kind: "zombie", place: { x, y: 0, z, yaw: 0 }, moving: false, health: { hp: ZOMBIES[kind].hp, max: ZOMBIES[kind].hp, down: -1, shield: 0 }, zombie: { kind, mind: "wander", goal: null, searching: 0, cool: 0 } });

describe("levels", () => {
  it("never run out, and each city is the same every time it is played", () => {
    expect(levelAt(20).name).toBeTruthy();
    expect(layoutCity(levelAt(3)).rects).toEqual(layoutCity(levelAt(3)).rects);
    expect(levelAt(5).length).toBeGreaterThan(levelAt(0).length);
    expect(levelAt(5).walkers).toBeGreaterThan(levelAt(0).walkers);
    expect(levelAt(0).runners).toBe(0);
    expect(levelAt(0).brutes).toBe(0);
    expect(levelAt(4).brutes).toBeGreaterThan(0);
  });

  it("always has a way through on foot from where you start to the helicopter", () => {
    for (let n = 0; n < 10; n++) {
      const c = layoutCity(levelAt(n));
      const step = 1;
      const key = (x: number, z: number): string => `${x},${z}`;
      const open = (x: number, z: number): boolean => {
        const p = pushOut(c, x, z, 0.45);
        return Math.hypot(p.x - x, p.z - z) < 0.01;
      };
      const seen = new Set<string>();
      const q: Array<[number, number]> = [[Math.round(c.start.x), Math.round(c.start.z)]];
      let found = false;
      while (q.length && !found) {
        const [x, z] = q.shift()!;
        if (Math.hypot(x - c.pad.x, z - c.pad.z) < PAD_R) found = true;
        for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]] as const) {
          const nx = x + dx;
          const nz = z + dz;
          if (seen.has(key(nx, nz)) || !open(nx, nz)) continue;
          seen.add(key(nx, nz));
          q.push([nx, nz]);
        }
      }
      expect(found, `level ${n}`).toBe(true);
    }
  });

  it("starts nobody near you, and nobody inside a building", () => {
    for (let n = 0; n < 6; n++) {
      const c = layoutCity(levelAt(n));
      expect(c.walkers.length).toBe(levelAt(n).walkers);
      for (const z of c.walkers) {
        expect(Math.hypot(z.x - c.start.x, z.z - c.start.z)).toBeGreaterThanOrEqual(45);
        const p = pushOut(c, z.x, z.z, 0.6);
        expect(Math.hypot(p.x - z.x, p.z - z.z)).toBeLessThan(0.01);
      }
    }
  });
});

describe("zombie minds", () => {
  it("hunt what they see, search where they last saw or heard you, and give up in the end", () => {
    expect(nextMind("wander", true, false, 0)).toBe("hunt");
    expect(nextMind("wander", false, true, 0)).toBe("search");
    expect(nextMind("hunt", false, false, 0)).toBe("search");
    expect(nextMind("search", false, false, 1)).toBe("search");
    expect(nextMind("search", false, false, SEARCH_TIME + 0.1)).toBe("wander");
    expect(nextMind("search", true, false, 3)).toBe("hunt");
  });

  it("a runner is slower than you, so you can always get away if you keep going", () => {
    for (const s of Object.values(ZOMBIES)) expect(s.speed).toBeLessThan(HERO_SPEED);
  });

  it("one that sees you comes for you and bites, a heart at a time", () => {
    const w = empty();
    const hero = w.hero();
    const z = putZombie(w, "walker", hero.place.x, hero.place.z - 6);
    run(w, 5);
    expect(z.zombie!.mind).toBe("hunt");
    expect(hero.health!.hp).toBeLessThan(HERO_HEARTS);
    expect(HERO_HEARTS - hero.health!.hp).toBeLessThanOrEqual(Math.ceil(5 / Math.max(HURT_TIME, ZOMBIES.walker.rate)));
  });

  it("a gunshot brings one that cannot see you", () => {
    const w = empty();
    const hero = w.hero();
    const z = putZombie(w, "walker", hero.place.x + 30, hero.place.z - 5);
    z.place.x = hero.place.x;
    z.place.z = hero.place.z - ZOMBIES.walker.sight - 8;
    run(w, 0.2);
    expect(z.zombie!.mind).toBe("wander");
    run(w, 0.1, { ...IDLE, firing: true, aimYaw: 0 });
    run(w, 0.1);
    expect(z.zombie!.mind).not.toBe("wander");
  });

  it("ones far off stand still until you come near", () => {
    const w = empty();
    const hero = w.hero();
    const z = putZombie(w, "walker", hero.place.x, hero.place.z - SLEEP - 10);
    const before = { ...z.place };
    run(w, 3);
    expect(z.place.x).toBe(before.x);
    expect(z.place.z).toBe(before.z);
  });
});

describe("fighting", () => {
  it("a walker goes down to two pistol shots, and the shotgun sprays pellets", () => {
    expect(ZOMBIES.walker.hp).toBe(2 * WEAPONS.pistol.damage);
    expect(WEAPONS.shotgun.pellets).toBeGreaterThan(1);
    const w = empty();
    const hero = w.hero();
    const z = putZombie(w, "walker", hero.place.x, hero.place.z - 12);
    for (let t = 0; t < 3 && z.health!.down < 0; t += 1 / 30) stepWorld(w, 1 / 30, { ...IDLE, firing: true, aimYaw: Math.PI }, still);
    expect(z.health!.down).toBeGreaterThanOrEqual(0);
    expect(zombieBodies(w).some((b) => b.e === z)).toBe(false);
  });

  it("walking into a supply crate gives you what is inside", () => {
    const w = empty();
    const hero = w.hero();
    const crate = w.entities.find((e) => e.supply)!;
    const what = crate.supply!.weapon;
    Object.assign(hero.place, { x: crate.place.x + CRATE_REACH * 0.5, z: crate.place.z });
    run(w, 1 / 30);
    expect(w.entities.includes(crate)).toBe(false);
    expect(hero.arms!.pack.some((k) => k.weapon === what)).toBe(true);
  });

  it("a car knocks a walker flat, but a brute stops it dead", () => {
    const w = empty();
    const hero = w.hero();
    const car = w.entities.find((e) => e.car)!;
    hero.riding = car;
    car.car!.manned = true;
    Object.assign(car.place, { x: 0, z: 60, yaw: Math.PI, speed: 15 });
    const walker = putZombie(w, "walker", 0, 58);
    run(w, 1 / 30);
    expect(walker.health!.down).toBeGreaterThanOrEqual(0);
    const brute = putZombie(w, "brute", car.place.x, car.place.z - 2.5);
    car.car!.speed = 15;
    run(w, 1 / 30);
    expect(brute.health!.down).toBe(-1);
    expect(Math.abs(car.car!.speed)).toBeLessThan(RUN_OVER);
  });

  it("a horde turns up out of sight every so often, never more than MAX_ZOMBIES standing", () => {
    const w = setupWorld(levelAt(2));
    const hero = w.hero();
    hero.health!.hp = hero.health!.max = 1e9;
    const before = w.entities.filter((e) => e.zombie).length;
    w.nextHorde = 0.01;
    run(w, 0.05);
    expect(w.entities.filter((e) => e.zombie).length).toBeGreaterThan(before);
    w.nextHorde = 0;
    for (let i = 0; i < 40; i++) {
      w.nextHorde = 0;
      run(w, 1 / 30);
    }
    expect(w.entities.filter((e) => e.zombie && e.health!.down < 0).length).toBeLessThanOrEqual(MAX_ZOMBIES);
  });
});

describe("the escape", () => {
  it("reaching the helipad wins", () => {
    const w = empty();
    Object.assign(w.hero().place, { x: w.city.pad.x + 1, z: w.city.pad.z });
    run(w, 1 / 30);
    expect(w.result?.won).toBe(true);
  });

  it("losing every heart loses", () => {
    const w = empty();
    const hero = w.hero();
    putZombie(w, "brute", hero.place.x, hero.place.z - 1.5);
    run(w, 30);
    expect(w.result?.won).toBe(false);
  });
});
