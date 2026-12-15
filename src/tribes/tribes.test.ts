import { describe, expect, it } from "vitest";
import { BUILDINGS, centreOf, cornerFor, footprint, garrison, MENU, village } from "./buildings";
import {
  armyCap,
  build,
  fromSave,
  hall,
  harvest,
  liveNode,
  newGame,
  open,
  PER_BARRACKS,
  placement,
  PLENTY,
  raid,
  RAID_FIRST,
  ruler,
  sideOf,
  REGROW,
  setOrder,
  step,
  toSave,
  train,
  trainBlocked,
  type Game,
  type GameEvent,
  type Input,
} from "./game";
import { heightAt, HOME_H, HOME_R, MATERIALS, nodeAt, NODES, REGION, siteAt, SITE_R, WATER, type Material } from "./world";

const SEEDS = [1, 7, 20261215, 99991];
const STILL: Input = { move: { x: 0, z: 0 }, swing: false };

/** The first village in the ring round home. */
function nearVillage(seed: number): NonNullable<ReturnType<typeof siteAt>> {
  for (let rz = -1; rz <= 1; rz++) for (let rx = -1; rx <= 1; rx++) {
    const s = siteAt(seed, rx, rz);
    if (s) return s;
  }
  throw new Error("no village");
}

function run(g: Game, seconds: number, input: Input = STILL, dt = 1 / 30): GameEvent[] {
  const all: GameEvent[] = [];
  for (let t = 0; t < seconds; t += dt) all.push(...step(g, input, dt));
  return all;
}

/** A spot near home that a building of this kind can go on. */
function spotFor(g: Game, kind: Parameters<typeof placement>[1]): { i: number; j: number } {
  for (let r = 6; r < 40; r++) {
    for (let a = 0; a < 16; a++) {
      const { i, j } = cornerFor(kind, Math.cos((a / 16) * Math.PI * 2) * r, Math.sin((a / 16) * Math.PI * 2) * r);
      if (placement(g, kind, i, j).ok) return { i, j };
    }
  }
  throw new Error(`nowhere for a ${kind}`);
}

function rich(g: Game): void {
  for (const m of MATERIALS) g.stock[m] = 500;
}

describe("the land", () => {
  it("is the same every time from the same seed, and different from another", () => {
    const a = Array.from({ length: 50 }, (_, k) => heightAt(3, k * 7, k * 3));
    expect(Array.from({ length: 50 }, (_, k) => heightAt(3, k * 7, k * 3))).toEqual(a);
    expect(Array.from({ length: 50 }, (_, k) => heightAt(4, k * 7, k * 3))).not.toEqual(a);
  });

  it("is flat, dry and clear round your hall", () => {
    for (const seed of SEEDS) {
      for (let j = -HOME_R; j <= HOME_R; j++) {
        for (let i = -HOME_R; i <= HOME_R; i++) {
          if (Math.hypot(i + 0.5, j + 0.5) > HOME_R) continue;
          expect(heightAt(seed, i, j)).toBe(HOME_H);
          expect(nodeAt(seed, i, j)).toBeNull();
        }
      }
    }
  });

  it("has some of every material within a short walk of home", () => {
    for (const seed of SEEDS) {
      const found = new Set<Material>();
      for (let j = -44; j <= 44; j++) for (let i = -44; i <= 44; i++) {
        const n = nodeAt(seed, i, j);
        if (n) found.add(NODES[n].gives);
      }
      expect([...found].sort(), `seed ${seed}`).toEqual([...MATERIALS].sort());
    }
  });

  it("never grows two nodes side by side", () => {
    for (let j = -30; j < 30; j++) for (let i = -30; i < 30; i++) {
      if (!nodeAt(7, i, j)) continue;
      expect(nodeAt(7, i + 1, j)).toBeNull();
      expect(nodeAt(7, i, j + 1)).toBeNull();
    }
  });

  it("has sea and hills somewhere", () => {
    const hs = [];
    for (let j = -300; j < 300; j += 5) for (let i = -300; i < 300; i += 5) hs.push(heightAt(1, i, j));
    expect(Math.min(...hs)).toBeLessThan(WATER);
    expect(Math.max(...hs)).toBeGreaterThan(14);
  });
});

describe("the tribes", () => {
  it("leaves home to you, and always puts a village in the first ring", () => {
    for (const seed of SEEDS) {
      expect(siteAt(seed, 0, 0)).toBeNull();
      let ring1 = 0;
      for (let rz = -1; rz <= 1; rz++) for (let rx = -1; rx <= 1; rx++) if (siteAt(seed, rx, rz)) ring1++;
      expect(ring1, `seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it("goes on forever, further out", () => {
    let far = 0;
    for (let rx = 20; rx < 30; rx++) for (let rz = -5; rz < 5; rz++) if (siteAt(1, rx, rz)) far++;
    expect(far).toBeGreaterThan(10);
  });

  it("builds every village on dry, flat ground with no trees in the way", () => {
    for (let rz = -3; rz <= 3; rz++) for (let rx = -3; rx <= 3; rx++) {
      const s = siteAt(1, rx, rz);
      if (!s) continue;
      expect(s.h).toBeGreaterThan(WATER);
      for (const b of village(1, s)) {
        const f = footprint(b);
        for (let j = f.j0; j <= f.j1; j++) for (let i = f.i0; i <= f.i1; i++) {
          expect(heightAt(1, i, j), `${s.id} ${b.kind}`).toBe(s.h);
          expect(nodeAt(1, i, j)).toBeNull();
        }
        expect(Math.floor(centreOf(b).x / REGION)).toBe(rx);
      }
    }
  });

  it("gets tougher every ring out", () => {
    for (let ring = 1; ring < 8; ring++) {
      const a = garrison(ring);
      const b = garrison(ring + 1);
      expect(b.soldiers + b.archers).toBeGreaterThanOrEqual(a.soldiers + a.archers);
      expect(b.hearts).toBeGreaterThan(a.hearts);
    }
  });
});

describe("building", () => {
  it("starts you with a hall at home and some food", () => {
    const g = newGame("survival", 1);
    expect(hall(g).owner).toBe("you");
    expect(g.stock.food).toBeGreaterThan(0);
    expect(g.stock.wood).toBe(0);
  });

  it("costs materials, and says why when it can't go somewhere", () => {
    const g = newGame("survival", 1);
    const at = spotFor({ ...g, stock: { ...g.stock, wood: 99 } } as Game, "house");
    expect(placement(g, "house", at.i, at.j).why).toMatch(/materials/);
    g.stock.wood = 8;
    expect(build(g, "house", at.i, at.j)).toBe(true);
    expect(g.stock.wood).toBe(0);
    expect(placement(g, "house", at.i, at.j).why).toMatch(/built there/);
    const s = siteAt(1, 1, 0) ?? siteAt(1, 0, 1) ?? siteAt(1, 1, 1);
    if (s) expect(placement({ ...g, stock: { ...g.stock, wood: 99 } } as Game, "house", Math.floor(s.x) + 3, Math.floor(s.z) + 3).ok).toBe(false);
  });

  it("won't build on the sea", () => {
    const g = newGame("creative", 1);
    let wet: { i: number; j: number } | null = null;
    for (let j = -300; j < 300 && !wet; j += 3) for (let i = -300; i < 300 && !wet; i += 3) if (heightAt(1, i, j) < WATER - 1) wet = { i, j };
    expect(wet).not.toBeNull();
    expect(placement(g, "wall", wet!.i, wet!.j).why).toMatch(/water/);
  });

  it("moves two villagers into each new house, who fetch materials to the hall", () => {
    const g = newGame("survival", 1);
    rich(g);
    const at = spotFor(g, "house");
    build(g, "house", at.i, at.j);
    expect(g.units.filter((u) => u.kind === "villager")).toHaveLength(2);
    const before = { ...g.stock };
    const events = run(g, 60);
    expect(events.some((e) => e.e === "deposit")).toBe(true);
    const gained = MATERIALS.reduce((n, m) => n + g.stock[m] - before[m], 0);
    expect(gained).toBeGreaterThan(6);
  });

  it("grows food on a farm, on its own", () => {
    const g = newGame("survival", 1);
    rich(g);
    const at = spotFor(g, "farm");
    build(g, "farm", at.i, at.j);
    const food = g.stock.food;
    run(g, 20);
    expect(g.stock.food).toBeGreaterThan(food);
  });

  it("lists every building in the menu but the hall", () => {
    expect(MENU).not.toContain("hall");
    expect(MENU.length).toBe(Object.keys(BUILDINGS).length - 1);
  });
});

describe("gathering by hand", () => {
  it("gives one material a swing, uses a node up, and grows it back later", () => {
    const g = newGame("survival", 1);
    let tree: { i: number; j: number } | null = null;
    for (let j = -30; j < 30 && !tree; j++) for (let i = -30; i < 30 && !tree; i++) if (nodeAt(1, i, j) === "tree") tree = { i, j };
    expect(tree).not.toBeNull();
    const { i, j } = tree!;
    // Stand beside it and face it.
    const side = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ].find(([di, dj]) => open(g, i + di!, j + dj!))!;
    g.hero.x = i + side[0]! + 0.5;
    g.hero.z = j + side[1]! + 0.5;
    g.hero.yaw = Math.atan2(-side[0]!, -side[1]!);
    run(g, 3, { move: { x: 0, z: 0 }, swing: true });
    expect(g.stock.wood).toBe(NODES.tree.hits);
    expect(liveNode(g, i, j)).toBeNull();
    g.time += REGROW + 1;
    run(g, 0.1);
    expect(liveNode(g, i, j)).toBe("tree");
  });

  it("can't harvest where nothing grows", () => {
    expect(harvest(newGame("survival", 1), 0, 0, [], "hero")).toBeNull();
  });
});

describe("the army", () => {
  it("trains soldiers only at a barracks, knights only with a forge, and only as many as the barracks hold", () => {
    const g = newGame("survival", 1);
    rich(g);
    expect(trainBlocked(g, "sword")).toMatch(/full/);
    const b = spotFor(g, "barracks");
    build(g, "barracks", b.i, b.j);
    expect(trainBlocked(g, "knight")).toMatch(/Forge/);
    for (let k = 0; k < PER_BARRACKS; k++) expect(train(g, "sword")).not.toBeNull();
    expect(train(g, "archer")).toBeNull();
    expect(armyCap(g)).toBe(PER_BARRACKS);
  });

  it("follows you about", () => {
    const g = newGame("survival", 1);
    rich(g);
    const b = spotFor(g, "barracks");
    build(g, "barracks", b.i, b.j);
    const u = train(g, "sword")!;
    run(g, 6);
    expect(Math.hypot(u.x - g.hero.x, u.z - g.hero.z)).toBeLessThan(4);
  });

  it("charges a village, beats it, and brings home its loot", () => {
    for (const seed of SEEDS) charge(seed);
  });

  function charge(seed: number): void {
    const s = nearVillage(seed);
    const g = newGame("survival", seed);
    rich(g);
    const b = spotFor(g, "barracks");
    build(g, "barracks", b.i, b.j);
    const f = spotFor(g, "forge");
    build(g, "forge", f.i, f.j);
    const army = Array.from({ length: PER_BARRACKS }, () => train(g, "knight")!);
    // March them most of the way there, out of sight of the guards.
    const a = Math.atan2(s.z, s.x);
    g.hero.x = s.x - Math.cos(a) * 30;
    g.hero.z = s.z - Math.sin(a) * 30;
    for (const u of army) {
      u.x = g.hero.x;
      u.z = g.hero.z;
    }
    const gold = g.stock.gold;
    setOrder(g, "charge");
    const events = run(g, 60);
    expect(g.beaten.has(s.id), `seed ${seed}`).toBe(true);
    expect(events.some((e) => e.e === "beat")).toBe(true);
    expect(g.stock.gold).toBeGreaterThan(gold);
    expect(g.units.some((u) => u.owner === s.id)).toBe(false);
    expect(g.order).toBe("follow");
    // It's yours now: blue, unguarded, and it stays that way after you leave and come back.
    for (const b of g.buildings.filter((x) => x.owner === s.id)) expect(sideOf(g, b)).toBe("you");
    const back = { x: g.hero.x, z: g.hero.z };
    g.hero.x += 2000;
    run(g, 0.2);
    expect(g.awake.has(s.id)).toBe(false);
    g.hero.x = back.x;
    g.hero.z = back.z;
    run(g, 0.2);
    expect(g.units.some((u) => u.base === s.id)).toBe(false);
    expect(ruler(g, s.id)).toBe("you");
    // And it's your land to build on now.
    const by = { kind: "house" as const, ...cornerFor("house", s.x + 6, s.z + 12) };
    expect(placement(g, by.kind, by.i, by.j).why ?? "").not.toMatch(/land/);
  }

  it("charges from far off round every tree in the way, rather than walking into one", () => {
    let tried = 0;
    for (const seed of SEEDS) {
      const s = nearVillage(seed);
      for (let k = 0; k < 4; k++) {
        const g = newGame("survival", seed);
        rich(g);
        const b = spotFor(g, "barracks");
        build(g, "barracks", b.i, b.j);
        const f = spotFor(g, "forge");
        build(g, "forge", f.i, f.j);
        const army = Array.from({ length: PER_BARRACKS }, () => train(g, "knight")!);
        // Start 90 m off, somewhere they can stand.
        const a = (k / 4) * Math.PI * 2 + 0.4;
        let x = s.x + Math.cos(a) * 90;
        let z = s.z + Math.sin(a) * 90;
        let r = 90;
        while (!open(g, Math.floor(x), Math.floor(z)) && r < 120) {
          r += 1;
          x = s.x + Math.cos(a) * r;
          z = s.z + Math.sin(a) * r;
        }
        if (!open(g, Math.floor(x), Math.floor(z))) continue;
        tried++;
        g.hero.x = x;
        g.hero.z = z;
        for (const u of army) {
          u.x = x;
          u.z = z;
        }
        setOrder(g, "charge");
        // Whichever village is nearest, they get there and take it.
        for (let t = 0; t < 100 && g.beaten.size === 0; t++) run(g, 1);
        expect(g.beaten.size, `seed ${seed}, from ${Math.round((a * 180) / Math.PI)}°`).toBeGreaterThan(0);
      }
    }
    expect(tried).toBeGreaterThan(10);
  }, 30_000);

  it("is chased by guards near their village, but not far from it", () => {
    const s = nearVillage(1);
    const g = newGame("survival", 1);
    g.hero.x = s.x + 60;
    g.hero.z = s.z;
    run(g, 5);
    expect(g.hero.hp).toBe(g.hero.max);
    expect(g.units.some((u) => u.owner === s.id)).toBe(true);
    g.hero.x = s.x + 8;
    run(g, 5);
    expect(g.hero.hp).toBeLessThan(g.hero.max);
  });
});

/** A world with two villages of different tribes close enough to raid each other, and the hero standing between them. */
function rivals(): { g: Game; a: string; b: string } {
  for (let seed = 1; seed < 200; seed++) {
    const g = newGame("survival", seed);
    for (let rz = -2; rz <= 2; rz++) for (let rx = -2; rx <= 2; rx++) {
      const a = siteAt(seed, rx, rz);
      const b = siteAt(seed, rx + 1, rz);
      if (!a || !b || a.name === b.name || Math.hypot(a.x - b.x, a.z - b.z) > 140) continue;
      g.hero.x = (a.x + b.x) / 2;
      g.hero.z = (a.z + b.z) / 2 + 60;
      run(g, 0.1);
      if (g.awake.has(a.id) && g.awake.has(b.id)) return { g, a: a.id, b: b.id };
    }
  }
  throw new Error("no rivals");
}

describe("the tribes fighting each other", () => {
  it("send raids at each other's villages on their own", () => {
    const { g } = rivals();
    const events = run(g, RAID_FIRST + 25);
    expect(events.some((e) => e.e === "raid")).toBe(true);
    expect(g.units.some((u) => u.raid)).toBe(true);
  });

  it("fight: the raided village's guards and the raiders both fall", () => {
    const { g, a, b } = rivals();
    g.raidClock.clear();
    for (const id of [a, b]) g.raidClock.set(id, 999);
    raid(g, a, b, 6);
    const events = run(g, 40);
    const fell = (side: string): number => events.filter((e) => e.e === "kill" && e.owner === side).length;
    expect(fell(a)).toBeGreaterThan(0);
    expect(fell(b)).toBeGreaterThan(0);
  });

  it("can conquer a village, which turns the conquerors' colour and is guarded by them", () => {
    const { g, a, b } = rivals();
    for (const id of [a, b]) g.raidClock.set(id, 999);
    for (const u of raid(g, a, b, 8)) u.hp = u.max = 200;
    const events = run(g, 90);
    expect(events.some((e) => e.e === "conquer")).toBe(true);
    expect(ruler(g, b)).toBe(a);
    for (const x of g.buildings.filter((x) => x.owner === b)) expect(sideOf(g, x)).toBe(a);
    // Their land now, and named after them.
    const site = g.awake.get(b)!;
    const by = cornerFor("wall", site.x + 6, site.z + 12);
    expect(placement(g, "wall", by.i, by.j).why).toBe(`That's the ${g.awake.get(a)!.name} tribe's land`);
    const guards = g.units.filter((u) => u.base === b);
    expect(guards.length).toBeGreaterThan(0);
    for (const u of guards) expect(u.owner).toBe(a);
    // And you can still take it off them.
    const back = fromSave("survival", JSON.parse(JSON.stringify(toSave(g))), 0);
    expect(ruler(back, b)).toBe(a);
  });

  it("never raids you", () => {
    const { g } = rivals();
    const events = run(g, 120);
    for (const e of events) if (e.e === "raid") expect(e.to.name).not.toBe("Blue");
    expect(g.units.some((u) => u.raid && ruler(g, u.raid) === "you")).toBe(false);
  });
});

describe("creative mode", () => {
  it("has plenty of everything, never spent, and no tribes", () => {
    const g = newGame("creative", 1);
    const at = spotFor(g, "castle");
    expect(build(g, "castle", at.i, at.j)).toBe(true);
    expect(g.stock.gold).toBe(PLENTY);
    g.hero.x = 200;
    g.hero.z = 200;
    run(g, 2);
    expect(g.units.some((u) => u.owner !== "you")).toBe(false);
  });
});

describe("saving", () => {
  it("brings back the town, its villagers, the army and what's in store", () => {
    const g = newGame("survival", 5);
    rich(g);
    const h = spotFor(g, "house");
    build(g, "house", h.i, h.j);
    const b = spotFor(g, "barracks");
    build(g, "barracks", b.i, b.j);
    train(g, "archer");
    g.beaten.add("1,0");
    const back = fromSave("survival", JSON.parse(JSON.stringify(toSave(g))), 0);
    expect(back.seed).toBe(5);
    expect(back.stock).toEqual(g.stock);
    expect(back.buildings.map((x) => x.kind).sort()).toEqual(g.buildings.map((x) => x.kind).sort());
    expect(back.units.filter((u) => u.kind === "villager")).toHaveLength(2);
    expect(back.units.filter((u) => u.kind === "archer")).toHaveLength(1);
    expect(back.beaten.has("1,0")).toBe(true);
  });

  it("starts afresh from a broken save", () => {
    expect(fromSave("survival", { v: 9 }, 42).seed).toBe(42);
    expect(fromSave("survival", null, 42).buildings).toHaveLength(1);
    expect(fromSave("survival", { v: 1, seed: 3, buildings: [{ kind: "rocket", i: 0, j: 0 }] }, 42).buildings).toHaveLength(1);
  });
});

describe("the site's flat ground", () => {
  it("reaches past the village's furthest building", () => {
    const s = nearVillage(1);
    for (const b of village(1, s)) {
      const f = footprint(b);
      expect(Math.hypot(f.i1 + 1 - s.x, f.j1 + 1 - s.z)).toBeLessThan(SITE_R + 1);
    }
  });
});
