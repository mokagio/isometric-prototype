import { describe, expect, it } from "vitest";
import {
  BULLY_THROW_SPEED,
  FAR,
  GRAVITY,
  WIND_UP,
  heroAim,
  lead,
  lob,
  makeBall,
  makeBully,
  provoke,
  release,
  stepBalls,
  strikeBully,
  updateBully,
  type Ball,
  type Body,
} from "./dodge";
import { cleanLook, cycle, DEFAULT_LOOK, SHIRTS } from "./look";
import { advance, BULLY_HITS, hasSpade, STAGES } from "./quest";
import { decodeSave } from "./save";
import { BALL_SPOTS, BULLY_HOME, DOORS, LOST_BALL, SANDPIT, SPADE_KID, START, TEACHER, YARD, layoutYard, pushOut, solidAt } from "./yard";

const yard = layoutYard(false);
const kid = (x: number, z: number, y = 0): Body => ({ x, z, y, r: 0.4, height: 1.3 });
const big = (x: number, z: number): Body => ({ x, z, y: 0, r: 0.5, height: 1.7 });

function fly(balls: Ball[], seconds: number, hero: Body, bully: Body | null) {
  const events = [];
  for (let t = 0; t < seconds; t += 1 / 60) events.push(...stepBalls(balls, 1 / 60, yard, hero, bully));
  return events;
}

describe("the playground", () => {
  it("puts nobody and nothing inside something solid", () => {
    for (const p of [START, TEACHER, SPADE_KID, LOST_BALL, BULLY_HOME, SANDPIT, ...BALL_SPOTS]) {
      expect(solidAt(yard, p.x, p.z, 0.4), `${p.x},${p.z}`).toBe(false);
    }
  });

  it("keeps the school doors shut until the bully says sorry", () => {
    const shut = pushOut(layoutYard(false), DOORS.x, DOORS.z - 1, 0.4);
    expect(shut.z).toBeGreaterThanOrEqual(DOORS.z + 0.4 - 1e-9);
    const open = pushOut(layoutYard(true), DOORS.x, DOORS.z - 1, 0.4);
    expect(open.z).toBeLessThan(DOORS.z);
  });

  it("lets nobody leave over the fence", () => {
    expect(pushOut(yard, YARD.x1 + 5, 0, 0.4).x).toBeLessThanOrEqual(YARD.x1);
    expect(pushOut(yard, 40, YARD.z0 - 5, 0.4).z).toBeGreaterThanOrEqual(YARD.z0);
    expect(pushOut(yard, 0, YARD.z1 + 5, 0.4).z).toBeLessThanOrEqual(YARD.z1);
  });
});

describe("the story", () => {
  it("runs Lily, ball, sand, dodgeball, won — in that order only", () => {
    let s = STAGES[0]!;
    expect(advance(s, "sandHit")).toBe("start");
    s = advance(s, "talkLily");
    expect(s).toBe("ball");
    expect(advance(s, "bullySorry")).toBe("ball");
    s = advance(advance(advance(s, "giveBall"), "sandHit"), "bullySorry");
    expect(s).toBe("won");
  });

  it("hands the spade over with the ball, and never takes it back", () => {
    expect(hasSpade("ball")).toBe(false);
    expect(hasSpade(advance("ball", "giveBall"))).toBe(true);
    expect(hasSpade("won")).toBe(true);
  });
});

describe("throwing", () => {
  it("lobs a ball onto the spot it was aimed at", () => {
    const from = { x: 0, y: 1.3, z: 0 };
    const v = lob(from, { x: 12, z: 5 }, 1, 15);
    const t = Math.hypot(12, 5) / 15;
    expect(from.x + v.vx * t).toBeCloseTo(12);
    expect(from.y + v.vy * t - 0.5 * GRAVITY * t * t).toBeCloseTo(1);
  });

  it("swings the hero's throw onto a bully roughly in front, but not one behind", () => {
    expect(heroAim({ x: 0, z: 0, yaw: 0.4 }, { x: 0, z: 10 }).target).not.toBeNull();
    expect(heroAim({ x: 0, z: 0, yaw: Math.PI }, { x: 0, z: 10 }).target).toBeNull();
  });

  it("hits a bully standing still, and only once", () => {
    const ball = makeBall(1, 0, 0);
    release(ball, "hero", { x: 0, z: 0, yaw: 0 }, { x: 0, z: 10 }, 19);
    const hits = fly([ball], 2, kid(-20, -20), big(0, 10)).filter((e) => e.kind === "hit");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.kind === "hit" && hits[0]!.who).toBe("bully");
  });

  it("sails over the roundabout, and bounces off a tree", () => {
    const over = makeBall(1, 0, 16);
    release(over, "hero", { x: 0, z: 16, yaw: 0 }, { x: 0, z: 28 }, 19);
    expect(fly([over], 2, kid(-20, -20), big(0, 28)).some((e) => e.kind === "hit")).toBe(true);
    const tree = makeBall(2, -64, 0);
    release(tree, "hero", { x: -64, z: 0, yaw: 0 }, { x: -64, z: 12 }, 19);
    expect(fly([tree], 2, kid(-20, -20), big(-64, 12)).some((e) => e.kind === "hit")).toBe(false);
  });

  it("leads a bully running across, and catches him", () => {
    const runner = { x: 0, z: 12, vx: 4.3, vz: 0 };
    const at = lead({ x: 0, z: 0 }, runner, runner.vx, runner.vz, 19);
    const ball = makeBall(1, 0, 0);
    release(ball, "hero", { x: 0, z: 0, yaw: Math.atan2(at.x, at.z) }, at, 19);
    const balls = [ball];
    let hit = false;
    for (let t = 0; t < 2 && !hit; t += 1 / 60) {
      runner.x += runner.vx / 60;
      hit = stepBalls(balls, 1 / 60, yard, kid(-20, -20), big(runner.x, runner.z)).some((e) => e.kind === "hit");
    }
    expect(hit).toBe(true);
  });

  it("never hits whoever threw it", () => {
    const ball = makeBall(1, 0, 0);
    release(ball, "hero", { x: 0, z: 0, yaw: 0 }, null, 19);
    expect(fly([ball], 2, kid(0, 0), null).some((e) => e.kind === "hit")).toBe(false);
  });

  it("goes dead on its first bounce, so a ball that gets past is safe", () => {
    const ball = makeBall(1, 0, 0);
    release(ball, "bully", { x: 0, z: 0, yaw: 0 }, { x: 0, z: 6 }, 15);
    fly([ball], 1.5, kid(-20, -20), null);
    expect(ball.live).toBe(false);
    expect(fly([ball], 0.5, kid(ball.x, ball.z), null).some((e) => e.kind === "hit")).toBe(false);
  });

  it("sails under a hero who jumps it", () => {
    const ball = makeBall(1, 0, 0);
    release(ball, "bully", { x: 0, z: 0, yaw: 0 }, { x: 0, z: 10 }, 15, 1.6);
    expect(fly([ball], 2, kid(0, 10, 1.6), null).some((e) => e.kind === "hit")).toBe(false);
  });

  it("lets sand catch someone without a direct hit, and spill where it lands", () => {
    const sand = makeBall(1, 0, 0, "sand");
    release(sand, "hero", { x: 0, z: 0, yaw: 0 }, { x: 0.8, z: 6 }, 10);
    const balls = [sand];
    const events = fly(balls, 2, kid(-20, -20), big(0, 6));
    expect(events.some((e) => e.kind === "hit" && e.who === "bully")).toBe(true);
    expect(balls).toHaveLength(0);
  });
});

describe("the bully", () => {
  const still = (x: number, z: number) => ({ x, z, vx: 0, vz: 0, alive: true });

  it("ignores the hero until provoked", () => {
    const b = makeBully(0, 0);
    const balls = [makeBall(1, 1, 0)];
    for (let i = 0; i < 120; i++) updateBully(b, 1 / 60, still(0, 3), balls, () => 0.5);
    expect(b.state).toBe("stomp");
    expect(b.ball).toBeNull();
  });

  it("fetches a ball, closes to throwing range, winds up and throws at the hero", () => {
    const b = makeBully(0, 0);
    const balls = [makeBall(1, 3, 0)];
    provoke(b);
    const hero = still(0, FAR + 10);
    let thrown = null;
    for (let t = 0; t < 20 && !thrown; t += 1 / 60) {
      const ev = updateBully(b, 1 / 60, hero, balls, () => 0.5);
      thrown = ev.find((e) => e.kind === "throw") ?? null;
    }
    expect(thrown).not.toBeNull();
    expect(Math.hypot(hero.x - b.x, hero.z - b.z)).toBeLessThanOrEqual(FAR + 0.5);
    // A dead-centre throw at a hero who stands still lands on them.
    const hits = fly(balls, 3, kid(hero.x, hero.z), null).filter((e) => e.kind === "hit");
    expect(hits).toHaveLength(1);
  });

  it("telegraphs every throw for the whole wind-up", () => {
    const b = makeBully(0, 0);
    const ball = makeBall(1, 0, 0);
    ball.held = "bully";
    b.ball = ball;
    b.state = "aim";
    const hero = still(0, 10);
    for (let t = 0; t < WIND_UP - 0.05; t += 1 / 60) expect(updateBully(b, 1 / 60, hero, [ball], () => 0.5)).toEqual([]);
    expect(BULLY_THROW_SPEED).toBeGreaterThan(0);
  });

  it("says sorry on the last hit, and not before", () => {
    const b = makeBully(0, 0);
    provoke(b);
    for (let i = 1; i < BULLY_HITS; i++) {
      expect(strikeBully(b)).toEqual([]);
      expect(b.state).toBe("ouch");
    }
    expect(strikeBully(b)).toEqual([{ kind: "sorry" }]);
    expect(b.state).toBe("sorry");
  });

  it("drops the ball he was holding when he is hit", () => {
    const b = makeBully(0, 0);
    provoke(b);
    const ball = makeBall(1, 0, 0);
    ball.held = "bully";
    b.ball = ball;
    strikeBully(b);
    expect(ball.held).toBeNull();
    expect(b.ball).toBeNull();
  });
});

describe("looks and saves", () => {
  it("wraps a choice round its list both ways", () => {
    expect(cycle(DEFAULT_LOOK, "shirt", -1).shirt).toBe(SHIRTS.length - 1);
    expect(cycle({ ...DEFAULT_LOOK, shirt: SHIRTS.length - 1 }, "shirt", 1).shirt).toBe(0);
  });

  it("falls back to the default for anything out of range", () => {
    expect(cleanLook({ skin: 99, hair: -1, shirt: 2 })).toEqual({ ...DEFAULT_LOOK, shirt: 2 });
  });

  it("starts over from an unreadable save, and keeps a good one", () => {
    expect(decodeSave("{nope")).toEqual({ look: null, stage: "start" });
    expect(decodeSave(JSON.stringify({ look: DEFAULT_LOOK, stage: "dodgeball" }))).toEqual({ look: DEFAULT_LOOK, stage: "dodgeball" });
    expect(decodeSave(JSON.stringify({ stage: "inside" })).stage).toBe("start");
  });
});
