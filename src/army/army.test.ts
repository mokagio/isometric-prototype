import { describe, expect, it } from "vitest";
import { nextMind, raidPlan, REACT, sendRaid } from "./brain";
import { blast, BULLET_SPEED, drop, fire, formation, pickTarget, stepBullets, type Target } from "./combat";
import { World } from "./ecs";
import { CAPTURE, makeFlag, RETURN_TIME, stepFlag, type Toucher } from "./flags";
import { bodies, hangarStatus, harm, HERO_HEARTS, IDLE, inHangar, launchFromHangar, LIFT_PLANE, LOOT_REACH, REFIT, REST_TIME, setupWorld, SHORE, stepWorld, swapWeapon, type PlayerInput } from "./systems";
import { heroPack, lootIn, redRole, ROLES, shoot, squadRole, WEAPONS } from "./weapons";
import { BAG_RING, BASE_CLEAR, canGrab, clearShot, DOOR, ERAS, isHome, LANE, layoutMission, MAP_LENGTH, MAP_WIDTH, flight, LEVEL, MEDIC_REACH, MIN_ROOMS, missionAt, MOORED, pushOut, solidAt, STEP, TOWER, TOWER_LEVELS, TOWERS, vehiclesFor, viaBridge, type Tower } from "./missions";
import { canCommand, MAX_SQUAD, promotion, rankName, squadSize } from "./ranks";
import { decodeSave } from "./save";
import { canBoard, damage, drive, makeVehicle, MAX_MARK, SKY_MARGIN, SPECS, stats, steerToward, thinkGunner, upgrade, vehicleName, DIVE, SURFACE_TIME } from "./vehicles";

const empty = { halfW: 50, halfL: 80, circles: [], rects: [] };
const still = (): number => 0.5;

describe("ranks", () => {
  it("a Private fights alone, and the first win brings one soldier to command", () => {
    expect(rankName(0)).toBe("Private");
    expect(canCommand(0)).toBe(false);
    expect(rankName(1)).toBe("Corporal");
    expect(squadSize(1)).toBe(1);
    expect(canCommand(1)).toBe(true);
  });

  it("the squad stops growing at MAX_SQUAD and the rank at General", () => {
    expect(squadSize(50)).toBe(MAX_SQUAD);
    expect(rankName(50)).toBe("General");
    expect(promotion(50)).toBeNull();
    expect(promotion(0)).toEqual({ rank: "Corporal", squad: 1 });
  });
});

describe("missions", () => {
  it("never runs out, and every map is the same each time it is played", () => {
    for (const era of ERAS) {
      for (const n of [0, 5, 6, 40]) {
        const m = missionAt(era, n);
        expect(m.name.length).toBeGreaterThan(0);
        expect(layoutMission(m)).toEqual(layoutMission(missionAt(era, n)));
      }
    }
    expect(missionAt("ww2", 6).name).toBe("Farm Fields 2");
  });

  it("World War II gets no helicopter, and each mission adds a vehicle until all are open", () => {
    expect(vehiclesFor("ww2", 0)).toEqual(["jeep", ...MOORED]);
    expect(vehiclesFor("ww2", 9)).toEqual(["jeep", "tank", "plane", ...MOORED]);
    expect(vehiclesFor("modern", 9)).toEqual(["jeep", "tank", "heli", "plane", ...MOORED]);
  });

  it("keeps both flags clear and the middle lane open, so base to base is always drivable", () => {
    for (const era of ERAS) {
      for (let n = 0; n < 12; n++) {
        const l = layoutMission(missionAt(era, n));
        for (const c of l.circles) {
          if (c.kind === "tent") continue;
          expect(Math.abs(c.x)).toBeGreaterThanOrEqual(LANE);
          expect(Math.hypot(c.x - l.red.x, c.z - l.red.z)).toBeGreaterThanOrEqual(BASE_CLEAR);
        }
        for (const q of l.rects) {
          if (q.kind === "sandbag") continue;
          expect(Math.abs(q.x) - q.w / 2).toBeGreaterThanOrEqual(LANE);
        }
        // A straight run up the middle at waist height meets nothing but the sandbag gaps.
        expect(clearShot(l, 0, l.blue.z - BAG_RING - 2, 0, l.red.z + BAG_RING + 2, 0.5)).toBe(true);
        expect(clearShot(l, 0, l.blue.z, 0, l.red.z, 0.5)).toBe(true);
      }
    }
  });

  it("parks every vehicle where it can drive straight out toward the red base", () => {
    for (const era of ERAS) {
      const l = layoutMission(missionAt(era, 9));
      for (const spot of l.vehicles) {
        const v = makeVehicle(1, spot.kind, "blue", spot.x, spot.z, spot.yaw);
        v.manned = true;
        for (let i = 0; i < 120; i++) drive(v, { throttle: 1, steer: 0 }, 1 / 30, l);
        expect(spot.z - v.z, `${era} ${spot.kind}`).toBeGreaterThan(20);
      }
    }
  });

  it("puts every guard and red tank somewhere it can stand", () => {
    const l = layoutMission(missionAt("modern", 7));
    expect(l.guards).toHaveLength(missionAt("modern", 7).guards);
    for (const g of [...l.guards, ...l.redTanks]) expect(solidAt(l, g.x, g.z, 0.5)).toBe(false);
  });

  it("slides a walker out of a wall and back inside the map", () => {
    const l = { ...empty, rects: [{ x: 0, z: 0, w: 4, d: 4, h: 2, kind: "crate" as const }], circles: [{ x: 10, z: 0, r: 1, h: 7, kind: "tree" as const }] };
    expect(pushOut(l, 1.9, 0.1, 0.5).x).toBeCloseTo(2.5);
    expect(Math.hypot(pushOut(l, 10.5, 0, 0.5).x - 10, 0)).toBeCloseTo(1.5);
    expect(pushOut(l, 99, -99, 0.5)).toEqual({ x: 49.5, z: -79.5 });
  });

  it("the flag is grabbed on foot beside it, and only counts home inside your own sandbags", () => {
    expect(canGrab({ x: 0, z: 0 }, { x: 1, z: 1, y: 0 })).toBe(true);
    expect(canGrab({ x: 0, z: 0 }, { x: 1, z: 1, y: 20 })).toBe(false);
    expect(isHome({ x: 0, z: 50 }, { x: 0, z: 45, y: 0 })).toBe(true);
    expect(isHome({ x: 0, z: 50 }, { x: 0, z: 30, y: 0 })).toBe(false);
  });
});

describe("bullets", () => {
  const foe: Target = { id: 2, team: "red", x: 0, z: 20, y: 0, r: 0.45, h: 1.8 };

  it("a straight shot hits the enemy it was aimed at", () => {
    const b = [fire({ x: 0, y: 1.3, z: 0 }, { x: 0, y: 1.2, z: 20 }, { team: "blue", id: 1 }, still)];
    let hits: ReturnType<typeof stepBullets> = [];
    for (let i = 0; i < 60 && hits.length === 0; i++) hits = stepBullets(b, 1 / 60, empty, [foe]);
    expect(hits[0]?.hit).toBe(foe);
    expect(b).toHaveLength(0);
  });

  it("goes through your own side, and stops at a wall", () => {
    const friend = { ...foe, team: "blue" as const, z: 10, id: 3 };
    const wall = { ...empty, rects: [{ x: 0, z: 15, w: 4, d: 1, h: 3, kind: "crate" as const }] };
    const b = [fire({ x: 0, y: 1.3, z: 0 }, { x: 0, y: 1.3, z: 20 }, { team: "blue", id: 1 }, still)];
    let hits: ReturnType<typeof stepBullets> = [];
    for (let i = 0; i < 60 && hits.length === 0; i++) hits = stepBullets(b, 1 / 60, wall, [friend, foe]);
    expect(hits[0]?.hit).toBeNull();
    expect(hits[0]?.z).toBeCloseTo(14.5, 0);
  });

  it("is fast enough that nothing thin is stepped over", () => {
    const b = [fire({ x: 0, y: 1.3, z: 0 }, { x: 0, y: 1.3, z: 20 }, { team: "blue", id: 1 }, still)];
    const hits = stepBullets(b, 0.05, empty, [{ ...foe, z: 3, r: 0.2 }]);
    expect(BULLET_SPEED * 0.05).toBeGreaterThan(0.4);
    expect(hits).toHaveLength(1);
  });

  it("a bomb falls forward from the plane and hurts everyone near where it lands, most at the middle", () => {
    const b = [drop({ x: 0, y: 26, z: 0, vx: 0, vz: -30 }, "blue", 1)];
    let hits: ReturnType<typeof stepBullets> = [];
    for (let i = 0; i < 400 && hits.length === 0; i++) hits = stepBullets(b, 1 / 60, empty, []);
    const land = hits[0]!;
    expect(land.z).toBeLessThan(-30);
    const near: Target = { ...foe, x: land.x, z: land.z };
    const far: Target = { ...foe, id: 5, x: land.x + 5, z: land.z };
    const away: Target = { ...foe, id: 6, x: land.x + 20, z: land.z };
    const dealt = blast(land, [near, far, away]);
    expect(dealt.map((d) => d.target.id)).toEqual([2, 5]);
    expect(dealt[0]!.damage).toBeGreaterThan(dealt[1]!.damage);
  });

  it("auto-aim takes the nearest enemy in front with a clear line, not one behind or behind a wall", () => {
    const behind: Target = { ...foe, id: 7, z: -5 };
    const walled: Target = { ...foe, id: 8, z: 8 };
    const wall = { ...empty, rects: [{ x: 0, z: 6, w: 4, d: 1, h: 3, kind: "crate" as const }] };
    expect(pickTarget({ x: 0, z: 0 }, 0, 1, 40, [behind, walled, foe], wall)).toBeNull();
    expect(pickTarget({ x: 0, z: 0 }, 0, 1, 40, [behind, walled, foe], empty)).toBe(walled);
  });
});

describe("weapons and roles", () => {
  it("a grenade is thrown in an arc that comes down where it was aimed", () => {
    const b = [shoot(WEAPONS.grenade, { x: 0, y: 1.8, z: 0 }, { x: 0, y: 0, z: 15 }, { team: "blue", id: 1 }, still)];
    let hits: ReturnType<typeof stepBullets> = [];
    let top = 0;
    for (let i = 0; i < 300 && hits.length === 0; i++) {
      hits = stepBullets(b, 1 / 60, empty, []);
      top = Math.max(top, b[0]?.y ?? top);
    }
    expect(top).toBeGreaterThan(2.5);
    expect(hits[0]!.z).toBeCloseTo(15, 0);
  });

  it("a sniper shot outranges a rifle", () => {
    expect(WEAPONS.sniper.range).toBeGreaterThan(WEAPONS.rifle.range);
    expect(ROLES.sniper.sight).toBeGreaterThan(ROLES.rifleman.sight);
  });

  it("the hero's kit grows with rank: grenades from the start, a medkit, then a sniper rifle", () => {
    expect(heroPack("ww2", 0).map((k) => k.weapon)).toEqual(["rifle", "grenade"]);
    expect(heroPack("modern", 1).map((k) => k.weapon)).toEqual(["assault", "grenade", "medkit"]);
    expect(heroPack("modern", 5).map((k) => k.weapon)).toContain("sniper");
  });

  it("your squad brings a grenadier second, and red brings snipers and grenadiers on later missions", () => {
    expect(squadRole(1)).toBe("grenadier");
    expect(Array.from({ length: 12 }, (_, i) => redRole(0, i))).not.toContain("sniper");
    expect(Array.from({ length: 12 }, (_, i) => redRole(3, i))).toEqual(expect.arrayContaining(["sniper", "grenadier"]));
  });

  it("switching skips whatever has run out", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const hero = w.hero();
    hero.arms!.pack[1]!.ammo = 0;
    swapWeapon(hero);
    expect(hero.arms!.held).toBe(0);
  });
});

describe("flags", () => {
  const blue: Toucher = { id: 1, team: "blue", x: 0, z: 0, y: 0, alive: true, carries: true };
  const goal = { x: 0, z: 100 };

  it("an enemy picks it up, carries it, and drops it where they fall", () => {
    const f = makeFlag("red", { x: 0, z: 0 });
    expect(stepFlag(f, [blue], goal, 0.1)?.news).toBe("taken");
    const moved = { ...blue, z: 30 };
    stepFlag(f, [moved], goal, 0.1);
    expect(f.z).toBe(30);
    expect(stepFlag(f, [{ ...moved, alive: false }], goal, 0.1)?.news).toBe("dropped");
    expect(f.z).toBe(30);
  });

  it("a friend touching a dropped flag sends it home, and so does leaving it long enough", () => {
    const f = makeFlag("red", { x: 0, z: 0 });
    Object.assign(f, { x: 20, z: 20, dropped: 0 });
    expect(stepFlag(f, [{ ...blue, team: "red", x: 20, z: 20 }], goal, 0.1)?.news).toBe("returned");
    expect(f.x).toBe(0);
    Object.assign(f, { x: 20, z: 20, dropped: 0 });
    expect(stepFlag(f, [], goal, RETURN_TIME)?.news).toBe("returned");
  });

  it("is captured once its carrier reaches their own flag", () => {
    const f = makeFlag("red", { x: 0, z: 0 });
    stepFlag(f, [blue], goal, 0.1);
    expect(stepFlag(f, [{ ...blue, z: goal.z - CAPTURE + 1 }], goal, 0.1)?.news).toBe("captured");
  });
});

describe("red's brains", () => {
  const world = (): World => setupWorld(missionAt("ww2", 3), 0);

  it("a guard stays a guard until its flag is stolen nearby, then gives chase, then goes back", () => {
    const w = world();
    const g = w.entities.find((e) => e.team === "red" && e.brain)!;
    expect(nextMind(g, w)).toBe("guard");
    w.flags.red.carrier = w.hero().id;
    w.hero().place.x = g.place.x;
    w.hero().place.z = g.place.z + 10;
    expect(nextMind(g, w)).toBe("chase");
    g.brain!.mind = "chase";
    w.flags.red.carrier = null;
    expect(nextMind(g, w)).toBe("guard");
  });

  it("a raider that grabs your flag runs for home, and one that gets hurt retreats", () => {
    const w = world();
    const g = w.entities.find((e) => e.team === "red" && e.brain && e.health)!;
    g.brain!.mind = "raid";
    w.flags.blue.carrier = g.id;
    expect(nextMind(g, w)).toBe("carry");
    w.flags.blue.carrier = null;
    g.health!.hp = 1;
    expect(nextMind(g, w)).toBe("retreat");
  });

  it("blue soldiers fall in behind you in pairs, each row further back", () => {
    const leader = { x: 0, z: 0, yaw: Math.PI };
    const a = formation(leader, 0);
    const b = formation(leader, 1);
    expect(a.z).toBeGreaterThan(0);
    expect(a.z).toBeCloseTo(b.z);
    expect(a.x).toBeCloseTo(-b.x);
    expect(formation(leader, 2).z).toBeGreaterThan(a.z);
  });

  it("a raid only ever sends soldiers, never the tanks or the battleship", () => {
    const w = setupWorld(missionAt("modern", 6), 0);
    sendRaid(w, 50);
    for (const e of w.entities.filter((x) => x.brain?.mind === "raid")) expect(e.kind).toBe("soldier");
    expect(w.entities.filter((x) => x.car && x.team === "red").every((x) => x.brain!.mind === "guard")).toBe(true);
  });

  it("red's raids come sooner, more often and bigger on harder missions", () => {
    expect(raidPlan(5).first).toBeLessThan(raidPlan(0).first);
    expect(raidPlan(5).every).toBeLessThan(raidPlan(0).every);
    expect(raidPlan(5).size).toBeGreaterThan(raidPlan(0).size);
  });
});

describe("a whole battle, with nothing on screen", () => {
  const run = (w: World, seconds: number, input: PlayerInput = IDLE): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, input, still);
  };

  it("red's raid party walks the length of the field, steals your flag, and you lose if they get it home", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    // Out of the way and out of sight, so nobody stops the raid.
    const hero = w.hero();
    hero.place.x = w.layout.halfW - 1;
    hero.place.z = w.layout.halfL - 1;
    hero.health!.hp = 999;
    hero.health!.max = 999;
    w.nextRaid = 0;
    let taken = false;
    for (let t = 0; t < 240 && !w.result; t += 1 / 30) {
      stepWorld(w, 1 / 30, IDLE, still);
      if (w.events.some((e) => e.type === "flag" && e.what === "taken" && e.team === "blue")) taken = true;
    }
    expect(taken).toBe(true);
    expect(w.result).toEqual({ won: false, why: "Red carried your flag back to their base." });
  });

  it("you win by carrying their flag home", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const hero = w.hero();
    hero.health!.hp = hero.health!.max = 999;
    hero.place.x = w.layout.red.x;
    hero.place.z = w.layout.red.z + 1;
    run(w, 0.1);
    expect(w.flags.red.carrier).toBe(hero.id);
    hero.place.x = w.layout.blue.x;
    hero.place.z = w.layout.blue.z + 2;
    run(w, 0.1);
    expect(w.result?.won).toBe(true);
  });

  it("a guard who sees you waits REACT, then shoots", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const g = w.entities.find((e) => e.team === "red" && e.brain)!;
    for (const e of w.entities.filter((x) => x.team === "red" && x !== g)) w.remove(e);
    const hero = w.hero();
    hero.place.x = g.place.x;
    hero.place.z = g.place.z + 10;
    let first = -1;
    for (let t = 0; t < 4 && first < 0; t += 1 / 30) {
      stepWorld(w, 1 / 30, IDLE, still);
      if (w.events.some((e) => e.type === "shot")) first = t;
    }
    expect(first).toBeGreaterThanOrEqual(REACT - 0.05);
  });

  it("standing by the medic tent heals you a heart at a time, and nowhere else does", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const hero = w.hero();
    hero.health!.hp = 2;
    Object.assign(hero.place, { x: w.layout.blue.x - 3, z: w.layout.blue.z - 3 });
    run(w, 5);
    expect(hero.health!.hp).toBe(2);
    Object.assign(hero.place, { x: w.layout.medic.x, z: w.layout.medic.z + MEDIC_REACH - 1.5 });
    run(w, REST_TIME * 2 + 0.2);
    expect(hero.health!.hp).toBe(4);
  });

  it("a soldier of yours down to their last heart walks back to the medic tent and gets well", () => {
    const w = setupWorld(missionAt("ww2", 0), 1);
    const s = w.entities.find((e) => e.kind === "soldier" && e.team === "blue")!;
    s.health!.hp = 1;
    s.place.z -= 20;
    run(w, 20);
    expect(s.health!.hp).toBe(s.health!.max);
  });

  it("red's battleship shells you from the sea once you come within its range", () => {
    const w = setupWorld(missionAt("ww2", 2), 0);
    const ship = w.entities.find((e) => e.car?.kind === "ship" && e.team === "red")!;
    const hero = w.hero();
    hero.health!.hp = hero.health!.max = 999;
    Object.assign(hero.place, { x: w.layout.halfW - 2, z: ship.place.z });
    let shelled = false;
    for (let t = 0; t < 20 && !shelled; t += 1 / 30) {
      stepWorld(w, 1 / 30, IDLE, still);
      shelled = w.events.some((e) => e.type === "shot" && e.loud && Math.abs(e.x - ship.place.x) < 1);
    }
    expect(shelled).toBe(true);
    expect(ship.place.x).toBeGreaterThan(w.layout.sea.x0);
  });

  it("the gunboat sails only on the sea, and you can only step off it by the beach", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const boat = w.entities.find((e) => e.car?.kind === "boat")!;
    const hero = w.hero();
    Object.assign(hero.place, { x: w.layout.halfW - 0.5, z: boat.place.z });
    run(w, 0.1, { ...IDLE, act: true });
    expect(hero.riding).toBe(boat);
    // Out to sea and up the coast.
    run(w, 4, { ...IDLE, move: { x: 1, z: -0.3 } });
    expect(boat.place.x).toBeGreaterThan(w.layout.sea.x0 + SHORE);
    run(w, 0.1, { ...IDLE, act: true });
    expect(hero.riding).toBe(boat);
    // Back to the beach, and off.
    run(w, 6, { ...IDLE, move: { x: -1, z: 0 } });
    run(w, 0.1, { ...IDLE, act: true });
    expect(hero.riding).toBeNull();
    expect(hero.place.x).toBeLessThanOrEqual(w.layout.halfW);
  });

  it("losing every heart fails the mission, and a wrecked vehicle throws you out", () => {
    const w = setupWorld(missionAt("ww2", 1), 0);
    const hero = w.hero();
    const tank = launchFromHangar(w, "tank")!;
    harm(w, tank, SPECS.tank.hp);
    expect(hero.riding).toBeNull();
    expect(hero.health!.hp).toBe(HERO_HEARTS - 2);
    hero.health!.shield = 0;
    harm(w, hero, 99);
    expect(w.result?.won).toBe(false);
    expect(bodies(w).some((b) => b.id === hero.id)).toBe(false);
  });

  it("you never shoot yourself with your own grenade, but red's blast hurts you", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const hero = w.hero();
    const all = bodies(w);
    const mine = blast({ bullet: { ...shoot(WEAPONS.grenade, hero.place, hero.place, { team: "blue", id: hero.id }, still) }, hit: null, x: hero.place.x, y: 0, z: hero.place.z }, all);
    expect(mine.some((d) => d.target.id === hero.id)).toBe(false);
    const theirs = blast({ bullet: { ...shoot(WEAPONS.grenade, hero.place, hero.place, { team: "red", id: 9999 }, still) }, hit: null, x: hero.place.x, y: 0, z: hero.place.z }, all);
    expect(theirs.some((d) => d.target.id === hero.id)).toBe(true);
  });
});

describe("vehicles", () => {
  it("a tank turns standing still; a jeep has to be rolling", () => {
    const tank = makeVehicle(1, "tank", "blue", 0, 0, 0);
    const jeep = makeVehicle(2, "jeep", "blue", 10, 0, 0);
    tank.manned = jeep.manned = true;
    drive(tank, { throttle: 0, steer: 1 }, 0.5, empty);
    drive(jeep, { throttle: 0, steer: 1 }, 0.5, empty);
    expect(tank.yaw).not.toBe(0);
    expect(jeep.yaw).toBe(0);
  });

  it("drives like a soldier walks: push the stick sideways and it turns that way and goes there", () => {
    for (const kind of ["tank", "jeep", "heli", "plane"] as const) {
      const v = makeVehicle(1, kind, "blue", 0, 0, 0);
      v.manned = true;
      // A plane has to be up before it can turn.
      if (kind === "plane") Object.assign(v, { y: SPECS.plane.cruise, speed: SPECS.plane.stall });
      // Facing +z, with the stick pushed toward +x.
      for (let i = 0; i < 240; i++) drive(v, steerToward(v, { x: 1, z: 0 }), 1 / 30, { ...empty, halfW: 500, halfL: 500 });
      expect(Math.abs(v.yaw - Math.PI / 2), kind).toBeLessThan(0.15);
      expect(v.x, kind).toBeGreaterThan(8);
    }
  });

  it("a tank turns round on the spot before it drives off backwards from where it faces", () => {
    const v = makeVehicle(1, "tank", "blue", 0, 0, 0);
    expect(steerToward(v, { x: 0, z: -1 }).throttle).toBe(0);
    expect(steerToward(v, { x: 0, z: 0 })).toEqual({ throttle: 0, steer: 0 });
  });

  it("never goes past its top speed", () => {
    for (const kind of ["jeep", "tank"] as const) {
      const v = makeVehicle(1, kind, "blue", 0, 60, Math.PI);
      v.manned = true;
      for (let i = 0; i < 300; i++) drive(v, { throttle: 1, steer: 0 }, 1 / 30, { ...empty, halfL: 1000 });
      expect(v.speed).toBeCloseTo(SPECS[kind].speed);
    }
  });

  it("a helicopter climbs to cruise when flown and comes down to land when left", () => {
    const h = makeVehicle(1, "heli", "blue", 0, 0, 0);
    h.manned = true;
    for (let i = 0; i < 200; i++) drive(h, { throttle: 0, steer: 0 }, 1 / 30, empty);
    expect(h.y).toBeCloseTo(SPECS.heli.cruise);
    h.manned = false;
    for (let i = 0; i < 200; i++) drive(h, { throttle: 0, steer: 0 }, 1 / 30, empty);
    expect(h.y).toBe(0);
  });

  it("a plane takes off down the runway, never stops in the air, and turns back at the edge of the sky", () => {
    const p = makeVehicle(1, "plane", "blue", 0, 70, Math.PI);
    p.manned = true;
    for (let i = 0; i < 300; i++) drive(p, { throttle: 1, steer: 0 }, 1 / 30, empty);
    expect(p.y).toBeGreaterThan(10);
    for (let i = 0; i < 300; i++) drive(p, { throttle: -1, steer: 0 }, 1 / 30, empty);
    expect(p.speed).toBeGreaterThanOrEqual(SPECS.plane.stall);
    for (let i = 0; i < 2000; i++) {
      drive(p, { throttle: 1, steer: 0 }, 1 / 30, empty);
      expect(Math.abs(p.z)).toBeLessThan(empty.halfL + SKY_MARGIN + 60);
    }
  });

  it("can be boarded on the ground beside it, and not once it is a wreck", () => {
    const j = makeVehicle(1, "jeep", "blue", 0, 0, 0);
    expect(canBoard(j, { x: 2, z: 2 })).toBe(true);
    expect(canBoard(j, { x: 12, z: 2 })).toBe(false);
    expect(damage(j, SPECS.jeep.hp)).toBe(true);
    expect(canBoard(j, { x: 2, z: 2 })).toBe(false);
  });

  it("a red tank rolls toward you, stops in range, and only fires once its turret is round", () => {
    const t = makeVehicle(1, "tank", "red", 0, 0, 0);
    const hero = { x: 0, z: -50, y: 0 };
    let shots = 0;
    let firstShotTurret = 0;
    for (let i = 0; i < 900; i++) {
      if (thinkGunner(t, 1 / 30, [hero], { x: 0, z: 0 }, { ...empty, halfL: 200 })) {
        if (shots === 0) firstShotTurret = t.turret;
        shots++;
      }
    }
    expect(Math.hypot(t.x - hero.x, t.z - hero.z)).toBeLessThan(42);
    expect(shots).toBeGreaterThan(1);
    expect(Math.abs(Math.abs(firstShotTurret) - Math.PI)).toBeLessThan(0.11);
  });
});

describe("the aircraft hangar", () => {
  const run = (w: ReturnType<typeof setupWorld>, seconds: number, input: PlayerInput = IDLE): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, input, still);
  };
  const intoHangar = (w: ReturnType<typeof setupWorld>): void => {
    Object.assign(w.hero().place, { x: w.layout.hangar.x, z: w.layout.hangar.z + 4 });
  };

  it("the hangar keeps the aircraft, the garage the jeeps and tanks, and only what floats waits out in the open", () => {
    const w = setupWorld(missionAt("modern", 9), 0);
    expect(w.layout.hangar.kinds).toEqual(["heli", "plane"]);
    expect(w.layout.garage.kinds).toEqual(["jeep", "tank"]);
    expect(setupWorld(missionAt("ww2", 9), 0).layout.hangar.kinds).toEqual(["plane"]);
    expect(w.entities.filter((e) => e.car && e.team === "blue").map((e) => e.car!.kind)).toEqual(MOORED);
  });

  it("you walk in through its doors, but it has no back door", () => {
    const w = setupWorld(missionAt("ww2", 3), 0);
    const l = w.layout;
    const h = l.hangar;
    let p = { x: h.x, z: h.z - h.d / 2 - 6 };
    for (let i = 0; i < 80; i++) p = pushOut(l, p.x, p.z + 0.15, 0.45);
    expect(inHangar(w, { ...p, y: 0 })).toBe(true);
    let q = { x: h.x, z: h.z + h.d / 2 + 4 };
    for (let i = 0; i < 80; i++) q = pushOut(l, q.x, q.z - 0.15, 0.45);
    expect(inHangar(w, { ...q, y: 0 })).toBe(false);
  });

  it("choosing the plane opens the roof and lifts you up through it, then you fly off", () => {
    const w = setupWorld(missionAt("ww2", 5), 0);
    intoHangar(w);
    run(w, 0.05, { ...IDLE, hangar: "plane" });
    const hero = w.hero();
    expect(hero.riding?.car?.kind).toBe("plane");
    expect(w.roof).toBeGreaterThan(0);
    run(w, 1);
    // Straight up while rising: still over the hangar.
    expect(Math.abs(hero.riding!.place.x - w.layout.hangar.x)).toBeLessThan(0.01);
    run(w, LIFT_PLANE / 7 + 1, { ...IDLE, move: { x: 0, z: -1 } });
    expect(hero.riding!.place.y).toBeGreaterThan(w.layout.hangar.h);
    expect(hero.riding!.car!.speed).toBeGreaterThan(0);
    expect(hero.riding!.launch).toBeUndefined();
  });

  it("you can't jump out while the plane is still rising out of the hangar", () => {
    const w = setupWorld(missionAt("ww2", 5), 0);
    intoHangar(w);
    run(w, 0.05, { ...IDLE, hangar: "plane" });
    run(w, 0.1, { ...IDLE, act: true });
    expect(w.hero().riding?.car?.kind).toBe("plane");
  });

  it("a tank drives out of the garage doors and on across the field", () => {
    const w = setupWorld(missionAt("ww2", 5), 0);
    Object.assign(w.hero().place, { x: w.layout.garage.x, z: w.layout.garage.z + 4 });
    run(w, 0.05, { ...IDLE, hangar: "tank" });
    const tank = w.hero().riding!;
    run(w, 8, { ...IDLE, move: { x: 0, z: -1 } });
    expect(tank.place.z).toBeLessThan(w.layout.hangar.z - w.layout.hangar.d / 2 - 10);
  });

  it("only works from inside the building that keeps it", () => {
    const w = setupWorld(missionAt("ww2", 5), 0);
    run(w, 0.05, { ...IDLE, hangar: "jeep" });
    expect(w.hero().riding).toBeNull();
    intoHangar(w);
    run(w, 0.05, { ...IDLE, hangar: "jeep" });
    expect(w.hero().riding).toBeNull();
  });

  it("a vehicle the mission has not unlocked yet stays in", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    intoHangar(w);
    run(w, 0.05, { ...IDLE, hangar: "plane" });
    expect(w.hero().riding).toBeNull();
  });

  it("a vehicle that was blown up takes REFIT seconds to repair before you can have another", () => {
    const w = setupWorld(missionAt("ww2", 5), 0);
    const jeep = launchFromHangar(w, "jeep")!;
    harm(w, jeep, 99);
    expect(hangarStatus(w, "jeep").ready).toBe(false);
    expect(launchFromHangar(w, "jeep")).toBeNull();
    run(w, REFIT + 0.5);
    expect(hangarStatus(w, "jeep").ready).toBe(true);
  });

  it("taking another of a kind sends the one you left lying about back", () => {
    const w = setupWorld(missionAt("ww2", 5), 0);
    launchFromHangar(w, "jeep");
    w.hero().riding!.car!.manned = false;
    w.hero().riding = null;
    launchFromHangar(w, "jeep");
    expect(w.entities.filter((e) => e.car?.kind === "jeep")).toHaveLength(1);
  });
});

describe("vehicle marks and upgrades", () => {
  const run = (w: ReturnType<typeof setupWorld>, seconds: number, input: PlayerInput = IDLE): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, input, still);
  };

  it("a tank upgrade makes Tank 1 into Tank 2, then Tank 3, then fits a flamethrower, then nothing more", () => {
    let up = { mark: 1, fire: false };
    const names: string[] = [vehicleName({ kind: "tank", ...up })];
    for (let i = 0; i < 3; i++) {
      up = upgrade(up, "tank")!;
      names.push(vehicleName({ kind: "tank", ...up }));
    }
    expect(names).toEqual(["Tank 1", "Tank 2", "Tank 3", "Tank 3 🔥"]);
    expect(upgrade(up, "tank")).toBeNull();
  });

  it("only a tank takes a flamethrower: a jeep stops at its top mark", () => {
    expect(upgrade({ mark: MAX_MARK, fire: false }, "jeep")).toBeNull();
  });

  it("each mark has more metal hearts, more damage and more speed", () => {
    const one = stats({ kind: "tank", mark: 1 });
    const three = stats({ kind: "tank", mark: 3 });
    expect(three.hp).toBeGreaterThan(one.hp);
    expect(three.damage).toBeGreaterThan(one.damage);
    expect(three.speed).toBeGreaterThan(one.speed);
  });

  it("the third barrel in every mission holds a tank upgrade", () => {
    expect(lootIn(2, still)).toEqual({ upgrade: "tank" });
  });

  it("opening a tank upgrade barrel upgrades the tank you already have out, armour and all", () => {
    const w = setupWorld(missionAt("ww2", 5), 0);
    const tank = launchFromHangar(w, "tank")!;
    w.hero().riding = null;
    tank.car!.manned = false;
    const before = tank.car!.hp;
    const barrel = w.entities.find((e) => e.kind === "barrel" && e.loot?.upgrade === "tank")!;
    Object.assign(w.hero().place, { x: barrel.place.x, z: barrel.place.z + 0.5 });
    run(w, 0.1);
    expect(tank.car!.mark).toBe(2);
    expect(tank.car!.hp).toBeGreaterThan(before);
    expect(w.upgrades.tank).toEqual({ mark: 2, fire: false });
  });

  it("an upgrade you found is how the vehicle comes out of the garage next mission", () => {
    const w = setupWorld(missionAt("ww2", 5), 0, [], { tank: { mark: 3, fire: true } });
    const tank = launchFromHangar(w, "tank")!;
    expect(tank.car!.mark).toBe(3);
    expect(tank.car!.fire).toBe(true);
  });

  it("a tank with a flamethrower shoots fire instead of shells, and sets red on fire", () => {
    const w = setupWorld(missionAt("ww2", 5), 0, [], { tank: { mark: 3, fire: true } });
    const tank = launchFromHangar(w, "tank")!;
    const g = w.entities.find((e) => e.team === "red" && e.kind === "soldier")!;
    for (const e of w.entities.filter((x) => x.team === "red" && x !== g)) w.remove(e);
    g.health!.hp = g.health!.max = 20;
    Object.assign(tank.car!, { x: g.place.x, z: g.place.z + 10, yaw: Math.PI, turret: Math.PI });
    run(w, 1, { ...IDLE, firing: true, aimYaw: Math.PI });
    expect(w.bullets.every((b) => b.burn > 0)).toBe(true);
    expect(g.burning).toBeDefined();
  });
});

describe("save", () => {
  it("keeps each era's wins and the weapons found, and shrugs off anything broken", () => {
    expect(decodeSave(JSON.stringify({ ww2: 3, modern: 1 }))).toEqual({ ww2: 3, modern: 1, found: [], upgrades: {} });
    expect(decodeSave(JSON.stringify({ ww2: 3, modern: 1, found: ["flamer", "laser"] }))).toEqual({ ww2: 3, modern: 1, found: ["flamer"], upgrades: {} });
    expect(decodeSave(JSON.stringify({ ww2: 0, modern: 0, upgrades: { tank: { mark: 3, fire: true }, jeep: { mark: 9 } } })).upgrades).toEqual({ tank: { mark: 3, fire: true } });
    expect(decodeSave("{nope")).toEqual({ ww2: 0, modern: 0, found: [], upgrades: {} });
    expect(decodeSave(JSON.stringify({ ww2: -2, modern: 1.5 }))).toEqual({ ww2: 0, modern: 0, found: [], upgrades: {} });
  });
});

describe("the battlefield", () => {
  it("is MAP_WIDTH across and at least MAP_LENGTH long, growing with every mission", () => {
    const first = missionAt("ww2", 0);
    expect(first.width).toBe(MAP_WIDTH);
    expect(first.length).toBe(MAP_LENGTH);
    expect(missionAt("ww2", 5).length).toBeGreaterThan(first.length);
  });

  it("a bigger field gets more trees, so it is no emptier", () => {
    const trees = (n: number): number => {
      const l = layoutMission(missionAt("ww2", n));
      return l.circles.filter((c) => c.kind === "tree").length / (l.halfW * l.halfL);
    };
    // Mission 4 is Snowy Forest and 10 is Snowy Forest 2, on a longer map.
    expect(trees(9)).toBeGreaterThan(trees(3) * 0.8);
  });
});

describe("the river", () => {
  const run = (w: ReturnType<typeof setupWorld>, seconds: number, input: PlayerInput = IDLE): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, input, still);
  };
  const north = { ...IDLE, move: { x: 0, z: -1 } };

  it("can only be walked across on a bridge", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const r = w.layout.river;
    const hero = w.hero();
    hero.health!.hp = hero.health!.max = 999;
    Object.assign(hero.place, { x: 30, z: r.z + r.half + 10 });
    run(w, 12, north);
    expect(hero.place.z).toBeGreaterThan(r.z + r.half);
    Object.assign(hero.place, { x: 0, z: r.z + r.half + 10 });
    run(w, 12, north);
    expect(hero.place.z).toBeLessThan(r.z - r.half);
  });

  it("sends anyone on the far bank to a bridge first", () => {
    const r = layoutMission(missionAt("ww2", 0)).river;
    const via = viaBridge(r, { x: 40, z: r.z - r.half - 20 }, { x: 40, z: r.z + r.half + 20 });
    expect(r.bridges.some((b) => Math.abs(via.x - b.x) < b.half)).toBe(true);
    expect(viaBridge(r, { x: 40, z: 50 }, { x: 10, z: 80 })).toEqual({ x: 10, z: 80 });
  });

  it("is no barrier to a red raid, which crosses by a bridge to your flag", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const r = w.layout.river;
    const hero = w.hero();
    hero.health!.hp = hero.health!.max = 999;
    sendRaid(w, 3);
    let crossed = false;
    for (let t = 0; t < 120 && !crossed; t += 1 / 30) {
      stepWorld(w, 1 / 30, IDLE, still);
      crossed = w.entities.some((e) => e.brain?.mind === "raid" && e.place.z > r.z + r.half + 5);
    }
    expect(crossed).toBe(true);
  });

  it("can be sailed up from the sea, but not past a bridge", () => {
    const l = layoutMission(missionAt("ww2", 0));
    const r = l.river;
    const boat = makeVehicle(1, "boat", "blue", l.sea.x0 + 4, r.z, -Math.PI / 2);
    boat.manned = true;
    for (let i = 0; i < 30 * 30; i++) drive(boat, { throttle: 1, steer: 0 }, 1 / 30, l);
    expect(boat.x).toBeLessThan(l.sea.x0);
    expect(Math.abs(boat.z - r.z)).toBeLessThan(r.half);
    const nearest = Math.max(...r.bridges.map((b) => b.x));
    expect(boat.x).toBeGreaterThan(nearest);
  });

  it("lets you step off a boat by the riverbank", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const r = w.layout.river;
    const boat = w.entities.find((e) => e.car?.kind === "boat")!;
    const hero = w.hero();
    Object.assign(boat.place, { x: 40, z: r.z + r.half - 2.5 });
    hero.riding = boat;
    boat.car!.manned = true;
    run(w, 0.1, { ...IDLE, act: true });
    expect(hero.riding).toBeNull();
    expect(Math.abs(hero.place.z - r.z)).toBeGreaterThanOrEqual(r.half);
  });
});

describe("watchtowers", () => {
  const tick = (w: ReturnType<typeof setupWorld>, input: PlayerInput = IDLE): void => stepWorld(w, 1 / 30, input, still);
  /** Walk the hero toward a spot, as a thumb on the stick would. */
  const walkTo = (w: ReturnType<typeof setupWorld>, x: number, z: number): void => {
    const p = w.hero().place;
    for (let t = 0; t < 4 && Math.hypot(x - p.x, z - p.z) > 0.25; t += 1 / 30) {
      const d = Math.hypot(x - p.x, z - p.z);
      const k = Math.min(1, d / 0.5) / d;
      tick(w, { ...IDLE, move: { x: (x - p.x) * k, z: (z - p.z) * k } });
    }
  };
  const fresh = (): { w: ReturnType<typeof setupWorld>; t: Tower } => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const hero = w.hero();
    hero.health!.hp = hero.health!.max = 999;
    // Nobody else about, so nothing gets in the way of the climb.
    for (const e of w.entities.filter((x) => x.team === "red" || x.kind === "barrel")) w.remove(e);
    const t = w.layout.towers[0]!;
    Object.assign(hero.place, { x: t.x, y: 0, z: t.z + TOWER.d / 2 + 2 });
    return { w, t };
  };

  it("every map has them, each with a barrel on at least one floor", () => {
    for (const era of ERAS) {
      for (let n = 0; n < 12; n++) {
        const l = layoutMission(missionAt(era, n));
        expect(l.towers.length).toBe(TOWERS);
        for (const t of l.towers) {
          expect(Math.abs(t.x) - TOWER.w / 2).toBeGreaterThanOrEqual(LANE);
          expect(l.barrels.some((b) => Math.abs(b.x - t.x) < TOWER.w / 2 && Math.abs(b.z - t.z) < TOWER.d / 2)).toBe(true);
        }
      }
    }
  });

  it("you go in the door and up both flights of stairs to the top", () => {
    const { w, t } = fresh();
    const p = w.hero().place;
    walkTo(w, t.x, t.z + 2.5);
    walkTo(w, t.x - 2.2, t.z + 3.2);
    expect(p.y).toBeLessThan(0.5);
    walkTo(w, t.x - 2.2, t.z - 2.6);
    expect(p.y).toBeCloseTo(LEVEL);
    walkTo(w, t.x, t.z - 2.6);
    walkTo(w, t.x, t.z + 3.2);
    walkTo(w, t.x + 2.2, t.z + 3.2);
    walkTo(w, t.x + 2.2, t.z - 2.6);
    expect(p.y).toBeCloseTo(LEVEL * TOWER_LEVELS);
    // The railing keeps you on the deck.
    for (let i = 0; i < 60; i++) tick(w, { ...IDLE, move: { x: 0, z: -1 } });
    expect(p.y).toBeCloseTo(LEVEL * TOWER_LEVELS);
    expect(Math.abs(p.z - t.z)).toBeLessThan(TOWER.d / 2);
  });

  it("you cannot walk into the side of the stairs", () => {
    const { w, t } = fresh();
    const p = w.hero().place;
    walkTo(w, t.x, t.z + 2.5);
    walkTo(w, t.x, t.z - 1);
    walkTo(w, t.x - 2.2, t.z - 1);
    expect(p.y).toBe(0);
    expect(p.x).toBeGreaterThan(flight(t, 0).x1);
  });

  it("walking into the hole the stairs come up through drops you onto them", () => {
    const { w, t } = fresh();
    const p = w.hero().place;
    Object.assign(p, { x: t.x, y: LEVEL * TOWER_LEVELS, z: t.z });
    walkTo(w, t.x + 2.2, t.z);
    for (let i = 0; i < 30; i++) tick(w);
    expect(p.y).toBeLessThan(LEVEL * TOWER_LEVELS - 1);
    expect(p.y).toBeCloseTo(flight(t, 1).heightAt(p.z), 1);
  });

  it("anyone who ends up inside the stairs, getting out of a vehicle or shoved, is stood back up on them", () => {
    const { w, t } = fresh();
    const p = w.hero().place;
    const f = flight(t, 0);
    Object.assign(p, { x: (f.x0 + f.x1) / 2, y: 0, z: (f.z0 + f.z1) / 2 });
    tick(w);
    expect(p.y).toBeCloseTo(f.heightAt(p.z));
  });

  it("a squadmate is never shoved into the side of the stairs", () => {
    const w = setupWorld(missionAt("ww2", 0), 30);
    for (const e of w.entities.filter((x) => x.team === "red" || x.kind === "barrel")) w.remove(e);
    const t = w.layout.towers[0]!;
    const f = flight(t, 0);
    const z = (f.z0 + f.z1) / 2;
    Object.assign(w.hero().place, { x: f.x1 + 0.8, y: 0, z });
    for (const s of w.entities.filter((e) => e.kind === "soldier")) Object.assign(s.place, { x: f.x1 + 0.5, y: 0, z });
    for (let i = 0; i < 10; i++) tick(w);
    for (const s of w.entities.filter((e) => e.kind === "soldier")) {
      const inside = s.place.x >= f.x0 && s.place.x <= f.x1 && s.place.z >= f.z0 && s.place.z <= f.z1;
      if (inside) expect(s.place.y).toBeGreaterThanOrEqual(f.heightAt(s.place.z) - STEP);
    }
  });

  it("a barrel is only opened by someone on its own floor", () => {
    const { w, t } = fresh();
    w.add({ team: "blue", kind: "barrel", place: { x: t.x, y: LEVEL, z: t.z, yaw: 0 }, moving: false, loot: { weapon: "grenade", ammo: 3 } });
    Object.assign(w.hero().place, { x: t.x, y: 0, z: t.z });
    tick(w);
    expect(w.entities.some((e) => e.kind === "barrel")).toBe(true);
    w.hero().place.y = LEVEL;
    tick(w);
    expect(w.entities.some((e) => e.kind === "barrel")).toBe(false);
  });

  it("from the top you can shoot down over the walls that hide you on the ground floor", () => {
    const l = layoutMission(missionAt("ww2", 0));
    const t = l.towers[0]!;
    const far = { x: t.x + (t.x > 0 ? -16 : 16), z: t.z };
    expect(clearShot(l, t.x, t.z, far.x, far.z, 1.3, 1.3)).toBe(false);
    expect(clearShot(l, t.x, t.z, far.x, far.z, 1.3, LEVEL * TOWER_LEVELS + 1.3)).toBe(true);
  });
});

describe("submarines", () => {
  const run = (w: ReturnType<typeof setupWorld>, seconds: number, input: PlayerInput = IDLE): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, input, still);
  };

  it("dive out of sight under way, and come up when they fire", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const sub = w.entities.find((e) => e.car?.kind === "sub")!;
    const hero = w.hero();
    hero.riding = sub;
    sub.car!.manned = true;
    const out = { ...IDLE, move: { x: 0, z: -1 } };
    run(w, 1, out);
    expect(bodies(w).some((b) => b.e === sub)).toBe(true);
    run(w, SURFACE_TIME + DIVE + 1, out);
    expect(sub.car!.y).toBeLessThan(-1);
    expect(bodies(w).some((b) => b.e === sub)).toBe(false);
    run(w, 1 / 30, { ...out, firing: true });
    run(w, 1.5, out);
    expect(sub.car!.y).toBeGreaterThan(-1);
    expect(bodies(w).some((b) => b.e === sub)).toBe(true);
  });

  it("red puts more warships and submarines to sea on harder missions", () => {
    expect(missionAt("ww2", 1).redSubs).toBe(0);
    expect(missionAt("ww2", 8).redShips).toBeGreaterThan(missionAt("ww2", 1).redShips);
    const w = setupWorld(missionAt("ww2", 8), 0);
    expect(w.entities.filter((e) => e.car?.kind === "sub" && e.team === "red").length).toBe(missionAt("ww2", 8).redSubs);
  });
});

describe("buildings, barrels and fire", () => {
  const run = (w: ReturnType<typeof setupWorld>, seconds: number, input: PlayerInput = IDLE): void => {
    for (let t = 0; t < seconds; t += 1 / 30) stepWorld(w, 1 / 30, input, still);
  };

  it("every map has buildings to go into, each with a barrel at the back", () => {
    for (const era of ERAS) {
      for (let n = 0; n < 12; n++) {
        const l = layoutMission(missionAt(era, n));
        expect(l.rooms.length, `${era} ${n}`).toBeGreaterThanOrEqual(MIN_ROOMS);
        for (const r of l.rooms) {
          expect(l.barrels.some((b) => Math.abs(b.x - r.x) < r.w / 2 && Math.abs(b.z - r.z) < r.d / 2)).toBe(true);
        }
      }
    }
  });

  it("you walk in through the doorway, but not through a wall", () => {
    const l = layoutMission(missionAt("ww2", 2));
    const r = l.rooms[0]!;
    // Straight in through the door, a step at a time.
    let p = { x: r.x + r.door * (r.w / 2 + 3), z: r.z };
    for (let i = 0; i < 60; i++) p = pushOut(l, p.x - r.door * 0.1, p.z, 0.45);
    expect(Math.abs(p.x - r.x)).toBeLessThan(r.w / 2 - 1);
    // Into the back wall from outside: stopped.
    let q = { x: r.x - r.door * (r.w / 2 + 3), z: r.z };
    for (let i = 0; i < 60; i++) q = pushOut(l, q.x + r.door * 0.1, q.z, 0.45);
    expect(Math.abs(q.x - r.x)).toBeGreaterThan(r.w / 2);
    expect(DOOR).toBeGreaterThan(0.9 * 2);
  });

  it("the walls stop bullets, so a building is somewhere to hide", () => {
    const l = layoutMission(missionAt("ww2", 2));
    const r = l.rooms[0]!;
    expect(clearShot(l, r.x, r.z, r.x - r.door * (r.w / 2 + 6), r.z)).toBe(false);
    expect(clearShot(l, r.x, r.z, r.x + r.door * (r.w / 2 + 6), r.z)).toBe(true);
  });

  it("the first barrel always holds the flamethrower and the second the rocket launcher", () => {
    expect(lootIn(0, still).weapon).toBe("flamer");
    expect(lootIn(1, still).weapon).toBe("rocket");
  });

  it("walking into a barrel puts what it holds in your supplies, and takes the barrel away", () => {
    const w = setupWorld(missionAt("ww2", 0), 0);
    const hero = w.hero();
    const barrel = w.entities.find((e) => e.kind === "barrel" && e.loot!.weapon === "flamer")!;
    Object.assign(hero.place, { x: barrel.place.x + LOOT_REACH - 0.5, z: barrel.place.z });
    run(w, 0.1);
    expect(hero.arms!.pack.some((k) => k.weapon === "flamer")).toBe(true);
    expect(w.entities.includes(barrel)).toBe(false);
  });

  it("a weapon you ever found is in your kit at the start of every mission", () => {
    expect(heroPack("ww2", 0, ["flamer", "rocket"]).map((k) => k.weapon)).toEqual(["rifle", "grenade", "flamer", "rocket"]);
    expect(heroPack("ww2", 0, ["grenade"]).filter((k) => k.weapon === "grenade")).toHaveLength(1);
  });

  it("picking from the supply panel puts that weapon in your hand", () => {
    const w = setupWorld(missionAt("ww2", 0), 0, ["flamer"]);
    run(w, 0.05, { ...IDLE, pick: 2 });
    expect(w.hero().arms!.pack[w.hero().arms!.held]!.weapon).toBe("flamer");
  });

  it("the flamethrower sets a soldier on fire, and they keep losing hearts after you stop", () => {
    const w = setupWorld(missionAt("ww2", 0), 0, ["flamer"]);
    const g = w.entities.find((e) => e.team === "red" && e.kind === "soldier")!;
    for (const e of w.entities.filter((x) => x.team === "red" && x !== g)) w.remove(e);
    g.health!.hp = g.health!.max = 5;
    const hero = w.hero();
    Object.assign(hero.place, { x: g.place.x, z: g.place.z + 6, yaw: Math.PI });
    run(w, 0.4, { ...IDLE, pick: 2, firing: true, aimYaw: Math.PI });
    expect(g.burning).toBeDefined();
    const hp = g.health!.hp;
    // Walk away and stop firing: the fire keeps going.
    Object.assign(hero.place, { x: w.layout.blue.x, z: w.layout.blue.z });
    run(w, 3);
    expect(g.health!.hp).toBeLessThan(hp);
    run(w, 6);
    expect(g.burning).toBeUndefined();
  });

  it("a rocket blows up a red tank much faster than a rifle", () => {
    expect(WEAPONS.rocket.damage).toBeGreaterThan(WEAPONS.rifle.damage * 3);
    expect(WEAPONS.rocket.splash).toBeGreaterThan(0);
  });
});
