import { describe, expect, it } from "vitest";
import { pushOut } from "../army/missions";
import { challengeRooms, makeDungeon, ratSpeed, ratsIn, ROOM_W, roomAt, stepDungeon, type Dungeon } from "./dungeon";
import { layoutFarm, MISSIONS } from "./farm";
import {
  BUNNY_R,
  CATCH,
  difficulty,
  DISTRACT_TIME,
  FLINCH,
  harm,
  HOP_SPEED,
  IDLE,
  LEVELS,
  LURE_HEAR,
  NOTICE,
  MAX_POOP,
  newGame,
  offer,
  POOP_PER_CARROT,
  SEARCH_TIME,
  sees,
  step,
  THROW,
  TUNNEL_TIME,
  WEAPONS,
  type Game,
  type Input,
} from "./game";

const run = (g: Game, seconds: number, input: Input = IDLE): void => {
  for (let t = 0; t < seconds; t += 1 / 30) step(g, 1 / 30, input);
};
const press = (g: Game): void => step(g, 1 / 30, { ...IDLE, act: true });
const fire = (g: Game, aimYaw = Math.PI): void => step(g, 1 / 30, { ...IDLE, fire: true, aimYaw });
/** A game with every farmer parked far away in the north-west corner, looking at nothing. */
const quiet = (n = 0, arms: Parameters<typeof newGame>[2] = []): Game => {
  const g = newGame(n, layoutFarm(), arms);
  g.farm.patrol = [{ x: -70, z: -70 }];
  for (const f of g.farmers) Object.assign(f, { x: -70, z: -70, next: 0 });
  return g;
};
/** One farmer standing in the open, and a bunny with a full tummy and both weapons. */
const duel = (n = 0): Game => {
  const g = newGame(n, layoutFarm(), ["pistol", "bazooka"]);
  g.farmers.length = 1;
  g.bunny.poop = MAX_POOP;
  g.bunny.held = 0;
  put(g, 0, 40);
  Object.assign(g.farmers[0]!, { x: 0, z: 30 });
  distract(g);
  return g;
};
/** Every farmer staring at a carrot on the far side of him from the bunny. */
const distract = (g: Game): void => {
  for (const f of g.farmers) Object.assign(f, { mind: "distracted", distracted: DISTRACT_TIME, goal: { x: f.x, z: f.z - 1.6 }, yaw: Math.PI });
};
const put = (g: Game, x: number, z: number): void => {
  g.bunny.x = x;
  g.bunny.z = z;
};

describe("the farm", () => {
  it("can be crossed on foot from the burrow to every carrot field, hole, weapon and thing to steal", () => {
    const farm = layoutFarm();
    const open = (x: number, z: number): boolean => {
      const p = pushOut(farm, x, z, BUNNY_R);
      return Math.hypot(p.x - x, p.z - z) < 0.01;
    };
    const key = (x: number, z: number): string => `${x},${z}`;
    const seen = new Set<string>();
    const q: Array<[number, number]> = [[Math.round(farm.home.x), Math.round(farm.home.z)]];
    seen.add(key(...q[0]!));
    while (q.length) {
      const [x, z] = q.shift()!;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const k = key(x + dx, z + dz);
        if (seen.has(k) || !open(x + dx, z + dz)) continue;
        seen.add(k);
        q.push([x + dx, z + dz]);
      }
    }
    const near = (p: { x: number; z: number }): boolean => {
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (seen.has(key(Math.round(p.x) + dx, Math.round(p.z) + dz))) return true;
      return false;
    };
    for (const h of farm.holes) expect(near(h), `hole ${h.x},${h.z}`).toBe(true);
    for (const t of Object.values(farm.things)) expect(near(t), t.name).toBe(true);
    for (const w of farm.weapons) expect(near(w), w.id).toBe(true);
    for (const p of farm.patrol) expect(near(p), `patrol ${p.x},${p.z}`).toBe(true);
    expect(farm.carrots.filter(near).length).toBeGreaterThan(farm.carrots.length * 0.9);
  });
});

describe("levels", () => {
  it("there are fifty, each wanting one of the things, going round them in turn", () => {
    expect(LEVELS).toBe(50);
    expect(new Set(MISSIONS).size).toBe(MISSIONS.length);
    expect(newGame(0).thing.id).not.toBe(newGame(1).thing.id);
    expect(newGame(MISSIONS.length).thing.id).toBe(newGame(0).thing.id);
  });

  it("each is at least as hard as the one before, and the last is much harder than the first", () => {
    for (let n = 1; n < LEVELS; n++) {
      const a = difficulty(n - 1);
      const b = difficulty(n);
      expect(b.farmers).toBeGreaterThanOrEqual(a.farmers);
      expect(b.speed).toBeGreaterThanOrEqual(a.speed);
      expect(b.hp).toBeGreaterThanOrEqual(a.hp);
      expect(b.sight).toBeGreaterThanOrEqual(a.sight);
      expect(b.knockout).toBeLessThanOrEqual(a.knockout);
      expect(b.surprise).toBeLessThanOrEqual(a.surprise);
      // A sprinting farmer is quicker than a bunny, so being seen is trouble: hedges and holes are the way out.
      expect(b.speed).toBeGreaterThan(HOP_SPEED);
    }
    const first = difficulty(0);
    const last = difficulty(LEVELS - 1);
    expect(last.farmers).toBeGreaterThan(first.farmers);
    expect(last.hp).toBeGreaterThan(first.hp * 3);
    expect(newGame(LEVELS - 1).farmers.length).toBe(last.farmers);
  });

  it("is won by bringing the thing home", () => {
    const g = quiet();
    put(g, g.thing.x, g.thing.z);
    expect(offer(g)).toBe("grab");
    press(g);
    expect(g.bunny.holding).toBe(true);
    put(g, g.farm.home.x, g.farm.home.z);
    run(g, 1 / 30);
    expect(g.done).toBe(true);
    expect(g.events.some((e) => e.type === "level")).toBe(true);
  });
});

describe("carrots and poop", () => {
  it("each carrot eaten makes poop, until the bunny is stuffed", () => {
    const g = quiet();
    let i = 0;
    while (offer(g) !== "stuffed" && i < 40) {
      const c = g.farm.carrots[i++]!;
      put(g, c.x, c.z);
      press(g);
    }
    expect(g.bunny.poop).toBeLessThanOrEqual(MAX_POOP);
    expect(g.bunny.poop).toBeGreaterThan(MAX_POOP - POOP_PER_CARROT);
    expect(offer(g)).toBe("stuffed");
  });

  it("weapons are found lying on the farm, and kept for later levels", () => {
    const g = quiet();
    expect(g.bunny.arms).toEqual([]);
    const pistol = g.farm.weapons.find((w) => w.id === "pistol")!;
    put(g, pistol.x, pistol.z);
    run(g, 1 / 30);
    expect(g.bunny.arms).toEqual(["pistol"]);
    expect(newGame(5, layoutFarm(), g.bunny.arms).bunny.arms).toEqual(["pistol"]);
  });

  it("shooting with no poop does nothing", () => {
    const g = duel();
    g.bunny.poop = 0;
    fire(g);
    expect(g.poops.length).toBe(0);
    expect(g.events.some((e) => e.type === "empty")).toBe(true);
  });
});

describe("fighting the farmer", () => {
  it("a pistol shot at a distracted farmer costs one poop and takes one off his health; he flinches and keeps staring", () => {
    const g = duel();
    const f = g.farmers[0]!;
    fire(g);
    expect(g.bunny.poop).toBe(MAX_POOP - WEAPONS.pistol.cost);
    run(g, 0.5);
    expect(f.hp).toBe(f.max - WEAPONS.pistol.damage);
    expect(f.mind).toBe("distracted");
    expect(FLINCH).toBeGreaterThan(0);
  });

  it("poop does nothing to a farmer who is not distracted: he stands surprised a moment, then sprints at you", () => {
    const g = duel();
    const f = g.farmers[0]!;
    Object.assign(f, { mind: "patrol", distracted: 0 });
    g.farm.patrol = [{ x: f.x, z: f.z }];
    fire(g);
    run(g, 0.5);
    expect(f.hp).toBe(f.max);
    expect(f.mind).toBe("chase");
    const at = { x: f.x, z: f.z };
    f.surprise = g.hard.surprise;
    run(g, g.hard.surprise * 0.5);
    expect(Math.hypot(f.x - at.x, f.z - at.z)).toBeLessThan(0.01);
    run(g, g.hard.surprise);
    expect(Math.hypot(f.x - at.x, f.z - at.z)).toBeGreaterThan(1);
  });

  it("a thrown carrot distracts a farmer near where it lands, and he walks over to stare at it", () => {
    const g = newGame(0);
    const f = g.farmers[0]!;
    put(g, 0, 50);
    Object.assign(f, { x: -10, z: 30, mind: "patrol" });
    g.farm.rects.push({ x: -5, z: 40, w: 30, d: 0.5, h: 3, kind: "wall" });
    expect(sees(g)).toBe(false);
    expect(offer(g)).toBe("throw");
    step(g, 1 / 30, { ...IDLE, act: true, aimYaw: Math.PI });
    expect(g.lure).not.toBeNull();
    expect(f.mind).toBe("distracted");
    expect(offer(g)).toBe(null);
    run(g, 4);
    expect(Math.hypot(f.x - g.lure!.x, f.z - g.lure!.z)).toBeLessThan(2.5);
    run(g, DISTRACT_TIME);
    expect(f.mind).toBe("patrol");
    // Too far away to hear it land, a farmer carries on.
    const h = newGame(0);
    Object.assign(h.farmers[0]!, { x: -60, z: -60 });
    put(h, 0, 50);
    step(h, 1 / 30, { ...IDLE, act: true, aimYaw: Math.PI });
    expect(h.farmers[0]!.mind).not.toBe("distracted");
    expect(THROW).toBeLessThan(LURE_HEAR);
  });

  it("a distracted farmer only notices a bunny right beside him", () => {
    const g = duel();
    const f = g.farmers[0]!;
    put(g, f.x + NOTICE + 2, f.z);
    expect(sees(g, f)).toBe(false);
    put(g, f.x + NOTICE - 1, f.z);
    expect(sees(g, f)).toBe(true);
  });

  it("the bazooka uses more poop and hits everyone near where it lands", () => {
    const g = duel(30);
    g.farmers.push({ ...g.farmers[0]!, x: 1.5, z: 30, goal: { x: 1.5, z: 28.4 } });
    g.bunny.held = 1;
    const before = g.farmers.map((f) => f.hp);
    fire(g);
    expect(g.bunny.poop).toBe(MAX_POOP - WEAPONS.bazooka.cost);
    run(g, 1);
    g.farmers.forEach((f, i) => expect(f.hp).toBe(before[i]! - WEAPONS.bazooka.damage));
  });

  it("with no health left he is knocked out: no seeing, no catching, until he gets up again with it all back", () => {
    const g = duel();
    const f = g.farmers[0]!;
    harm(g, 0, f.max);
    expect(f.down).toBe(0);
    expect(sees(g, f)).toBe(false);
    put(g, f.x, f.z + CATCH * 0.5);
    run(g, 1);
    expect(g.where).toBe("farm");
    run(g, g.hard.knockout);
    expect(f.down).toBe(-1);
    expect(f.hp).toBe(f.max);
  });

  it("each weapon fires from its own button, whichever was last in hand", () => {
    const g = duel();
    g.bunny.held = 0;
    step(g, 1 / 30, { ...IDLE, fire: true, use: "bazooka", aimYaw: Math.PI });
    expect(g.poops[0]?.weapon).toBe("bazooka");
    expect(g.bunny.poop).toBe(MAX_POOP - WEAPONS.bazooka.cost);
    run(g, WEAPONS.bazooka.rate);
    step(g, 1 / 30, { ...IDLE, fire: true, use: "pistol", aimYaw: Math.PI });
    expect(g.poops.some((p) => p.weapon === "pistol")).toBe(true);
    // A weapon not found yet does not fire.
    const h = quiet(0, ["pistol"]);
    h.bunny.poop = MAX_POOP;
    step(h, 1 / 30, { ...IDLE, fire: true, use: "bazooka", aimYaw: Math.PI });
    expect(h.poops.length).toBe(0);
  });

  it("the gun aims itself at a farmer in front of the camera", () => {
    const g = duel();
    const f = g.farmers[0]!;
    f.x = 5;
    distract(g);
    fire(g);
    run(g, 1);
    expect(f.hp).toBeLessThan(f.max);
  });
});

describe("the farmer", () => {
  it("chases a bunny he can see, but not one behind a hedge", () => {
    const g = newGame(0);
    const f = g.farmers[0]!;
    const hedge = g.farm.rects.find((r) => r.kind === "wall" && r.w > 10 && r.h > 1.2)!;
    Object.assign(f, { x: hedge.x, z: hedge.z - 6 });
    put(g, hedge.x, hedge.z + 1.2);
    expect(sees(g)).toBe(false);
    put(g, hedge.x + hedge.w / 2 + 4, hedge.z - 6);
    expect(sees(g)).toBe(true);
    run(g, 1 / 30);
    expect(f.mind).toBe("chase");
  });

  it("hears a carrot eaten near him and comes to look", () => {
    const g = newGame(0);
    const f = g.farmers[0]!;
    const c = g.farm.carrots[0]!;
    put(g, c.x, c.z);
    Object.assign(f, { x: c.x + 8, z: c.z, mind: "patrol" });
    g.farm.rects.push({ x: c.x + 4, z: c.z, w: 0.5, d: 6, h: 3, kind: "wall" });
    expect(sees(g)).toBe(false);
    press(g);
    expect(f.mind).toBe("search");
  });

  it("loses you down a hole, which comes out far from him, and gives up in the end", () => {
    const g = newGame(0);
    const f = g.farmers[0]!;
    const h = g.farm.holes[3]!;
    put(g, h.x, h.z);
    Object.assign(f, { x: h.x + 6, z: h.z });
    run(g, 1 / 30);
    expect(f.mind).toBe("chase");
    press(g);
    run(g, 1 / 30);
    expect(f.mind).toBe("search");
    run(g, TUNNEL_TIME);
    const out = g.farm.holes[g.bunny.exit]!;
    expect(g.bunny.x).toBe(out.x);
    expect(Math.hypot(out.x - f.x, out.z - f.z)).toBeGreaterThan(g.hard.sight);
    run(g, SEARCH_TIME + 1);
    expect(f.mind).toBe("patrol");
  });

  it("catches you: into the dungeon, and the thing goes back where it was", () => {
    const g = newGame(0);
    put(g, 10, 30);
    g.bunny.holding = true;
    Object.assign(g.farmers[0]!, { x: 10.5, z: 30 });
    run(g, 1 / 30);
    expect(g.where).toBe("dungeon");
    expect(g.cell).not.toBeNull();
    expect(g.events.some((e) => e.type === "caught")).toBe(true);
    expect(g.bunny.holding).toBe(false);
  });

  it("several farmers start spread round the farm, and walk their rounds", () => {
    const g = newGame(30);
    expect(g.farmers.length).toBeGreaterThan(1);
    const [a, b] = g.farmers;
    expect(Math.hypot(a!.x - b!.x, a!.z - b!.z)).toBeGreaterThan(20);
    put(g, g.farm.home.x, g.farm.home.z);
    const start = g.farmers.map((f) => f.next);
    run(g, 40);
    g.farmers.forEach((f, i) => expect(f.next).not.toBe(start[i]));
  });
});

describe("the dungeon", () => {
  /** Walk straight toward a point for a while. */
  const walkTo = (d: Dungeon, x: number, z: number, seconds = 4, act = false): void => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      const dx = x - d.x;
      const dz = z - d.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) break;
      stepDungeon(d, 1 / 30, { x: dx / len, z: dz / len }, false, HOP_SPEED, 1.3);
    }
    if (act) stepDungeon(d, 1 / 30, { x: 0, z: 0 }, true, HOP_SPEED, 1.3);
  };
  /** Through the doorway on a room's far side, by way of its middle. */
  const through = (d: Dungeon, i: number): void => {
    const r = d.rooms[i]!;
    walkTo(d, r.x + ROOM_W / 2 - 1.5, 0);
    walkTo(d, r.x + ROOM_W / 2 + 1.5, 0);
  };

  it("grows a room every few levels, and a rat or two, but never too many or too fast", () => {
    expect(challengeRooms(0)).toBe(1);
    expect(challengeRooms(LEVELS - 1)).toBeGreaterThan(challengeRooms(0));
    expect(challengeRooms(LEVELS - 1)).toBeLessThanOrEqual(5);
    expect(ratsIn(0, 1)).toBe(0);
    for (let n = 0; n < LEVELS; n++) {
      expect(challengeRooms(n + 1)).toBeGreaterThanOrEqual(challengeRooms(n));
      expect(ratsIn(n, 1)).toBeLessThanOrEqual(3);
      expect(ratSpeed(n)).toBeLessThan(HOP_SPEED / 2);
    }
    expect(makeDungeon(LEVELS - 1).rooms.length).toBe(challengeRooms(LEVELS - 1) + 2);
  });

  it("a gate stops you until its lever is pulled", () => {
    const d = makeDungeon(1);
    const i = d.rooms.findIndex((r) => r.opener === "lever");
    expect(i).toBeGreaterThan(0);
    const room = d.rooms[i]!;
    Object.assign(d, { x: room.x, z: 0 });
    through(d, i);
    expect(roomAt(d)).toBe(i);
    walkTo(d, room.item!.x, room.item!.z, 4, true);
    expect(room.got).toBe(true);
    expect(room.gate!.h).toBe(0);
    through(d, i);
    expect(roomAt(d)).toBe(i + 1);
  });

  it("a gate opens when its key is carried up to it", () => {
    const d = makeDungeon(0);
    const i = d.rooms.findIndex((r) => r.opener === "key");
    const room = d.rooms[i]!;
    Object.assign(d, { x: room.x, z: 0 });
    through(d, i);
    expect(roomAt(d)).toBe(i);
    walkTo(d, room.item!.x, room.item!.z);
    expect(room.got).toBe(true);
    through(d, i);
    expect(roomAt(d)).toBe(i + 1);
  });

  it("a rat sends you back to the room's door", () => {
    const d = makeDungeon(20);
    const i = d.rooms.findIndex((r) => r.rats.length > 0);
    const room = d.rooms[i]!;
    const rat = room.rats[0]!;
    Object.assign(d, { x: rat.x, z: rat.z + 0.2 });
    stepDungeon(d, 1 / 30, { x: 0, z: 0 }, false, HOP_SPEED, 1.3);
    expect(d.x).toBeCloseTo(room.x - ROOM_W / 2 + 1);
  });

  it("can be got out of on every level, and the way-out hole puts you back on the farm far from the farmers", () => {
    for (const n of [0, 9, 25, LEVELS - 1]) {
      const g = newGame(n);
      g.where = "dungeon";
      g.cell = makeDungeon(n);
      const d = g.cell;
      for (const r of d.rooms) r.rats.length = 0;
      for (let i = 0; i < d.rooms.length - 1; i++) {
        const room = d.rooms[i]!;
        if (room.item) walkTo(d, room.item.x, room.item.z, 6, room.opener === "lever");
        through(d, i);
        expect(roomAt(d), `level ${n} room ${i}`).toBe(i + 1);
      }
      walkTo(d, d.exit.x, d.exit.z);
      step(g, 1 / 30, { ...IDLE, act: true });
      expect(g.where, `level ${n}`).toBe("farm");
      expect(g.farm.holes.some((h) => h.x === g.bunny.x && h.z === g.bunny.z)).toBe(true);
    }
  });
});
