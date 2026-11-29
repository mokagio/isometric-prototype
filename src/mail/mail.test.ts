import { describe, expect, it } from "vitest";
import { pushOut } from "../army/missions";
import { chaseAt, chaseOffer, DOG_SPEED, EAT_TIME, HUNGER, insideOf, newChase, RELOAD, RUN_HUNGER, seen, stepChase, type ChaseGame, type ChaseInput } from "./chase";
import { body, CLIMB_SPEED, floorAt, move } from "./moves";
import { BITE, inGarden, mailboxAt, newStreet, roundAt, stepStreet, TREAT_TIME, TRIES, WALK, type StreetGame, type StreetInput } from "./street";
import { BLOCKS, layoutTown, ROOF_GAP } from "./town";

const STILL: StreetInput = { move: { x: 0, z: 0 }, act: false, toss: false, aimYaw: 0 };
const runStreet = (g: StreetGame, seconds: number, input = STILL): void => {
  for (let t = 0; t < seconds; t += 1 / 30) stepStreet(g, 1 / 30, input);
};
const IDLE: ChaseInput = { move: { x: 0, z: 0 }, jump: false, act: false, fire: false, aimYaw: 0 };
const runChase = (g: ChaseGame, seconds: number, input = IDLE): void => {
  for (let t = 0; t < seconds; t += 1 / 30) stepChase(g, 1 / 30, input);
};

describe("parkour", () => {
  const town = layoutTown(1);
  /** Two buildings on one block, side by side across the jump-wide gap between them. */
  const pair = (): [typeof town.buildings[number]["rect"], typeof town.buildings[number]["rect"]] => {
    for (const a of town.buildings) for (const b of town.buildings) if (Math.abs(a.rect.z - b.rect.z) < 0.01 && Math.abs(b.rect.x - a.rect.x - a.rect.w - ROOF_GAP) < 0.01 && b.rect.h >= a.rect.h) return [a.rect, b.rect];
    throw new Error("no pair");
  };

  it("a running jump clears the gap between two roofs, even onto a higher one", () => {
    const [a, b] = pair();
    const dog = body(a.x, a.z, Math.PI / 2);
    dog.y = a.h;
    const right = { x: 1, z: 0 };
    // Run to the edge, then jump.
    for (let t = 0; t < 3 && dog.x < a.x + a.w / 2 - 0.6; t += 1 / 30) move(town, dog, right, DOG_SPEED, false, 1 / 30);
    move(town, dog, right, DOG_SPEED, true, 1 / 30);
    for (let t = 0; t < 1.5; t += 1 / 30) move(town, dog, right, DOG_SPEED, false, 1 / 30);
    expect(dog.y).toBe(b.h);
    expect(dog.x).toBeGreaterThan(b.x - b.w / 2);
  });

  it("walking off a roof is a fall to the street, and a wall stops you on the ground", () => {
    const [a] = pair();
    const dog = body(a.x, a.z, 0);
    dog.y = a.h;
    for (let t = 0; t < 3; t += 1 / 30) move(town, dog, { x: 0, z: 1 }, DOG_SPEED, false, 1 / 30);
    expect(dog.y).toBeLessThan(a.h);
    const p = pushOut(town, a.x, a.z + a.d / 2 + 0.2, 0.4, 0);
    expect(p.z).toBeGreaterThan(a.z + a.d / 2);
  });

  it("every block of buildings has a ladder that takes you up to its roof", () => {
    expect(town.ladders.length).toBe(BLOCKS * BLOCKS - town.parks.length);
    for (const l of newChase(0).town.ladders) {
      const g = newChase(0);
      g.town.ladders = [l];
      Object.assign(g.dog, body(l.x, l.z, 0));
      expect(chaseOffer(g)).toBe("ladder");
      stepChase(g, 1 / 30, { ...IDLE, act: true });
      runChase(g, l.top / CLIMB_SPEED + 0.5);
      expect(g.dog.y).toBeCloseTo(l.top);
      expect(floorAt(g.town, g.dog.x, g.dog.z, g.dog.y)).toBeCloseTo(l.top);
    }
  });

  it("plank bridges cross some roads from roof to roof, and cars drive underneath them", () => {
    expect(town.bridges.length).toBeGreaterThan(0);
    const br = town.bridges[0]!;
    expect(floorAt(town, br.x, br.z, br.h)).toBe(br.h);
    const under = pushOut(town, br.x, br.z, 0.4, 0);
    expect(Math.hypot(under.x - br.x, under.z - br.z)).toBeLessThan(0.01);
  });
});

describe("delivering the mail", () => {
  it("each round has more letters and quicker dogs that nap less", () => {
    expect(roundAt(5).letters).toBeGreaterThan(roundAt(0).letters);
    expect(roundAt(5).dogSpeed).toBeGreaterThan(roundAt(0).dogSpeed);
    expect(roundAt(5).nap).toBeLessThan(roundAt(0).nap);
    expect(roundAt(0).dogSpeed).toBeGreaterThan(WALK);
    for (let n = 0; n < 6; n++) {
      const g = newStreet(n);
      expect(g.wanted.size).toBe(roundAt(n).letters);
      expect(g.wanted.size).toBeLessThanOrEqual(g.street.houses.length);
    }
  });

  it("every mailbox can be walked to from the van through its gate", () => {
    const g = newStreet(4);
    const key = (x: number, z: number): string => `${x},${z}`;
    const seen = new Set<string>();
    const q: Array<[number, number]> = [[Math.round(g.x), 0]];
    while (q.length) {
      const [x, z] = q.shift()!;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx * 0.5;
        const nz = z + dz * 0.5;
        const p = pushOut(g.street, nx, nz, 0.4);
        if (seen.has(key(nx, nz)) || Math.hypot(p.x - nx, p.z - nz) > 0.01) continue;
        seen.add(key(nx, nz));
        q.push([nx, nz]);
      }
    }
    for (const h of g.street.houses) {
      const near = [...seen].some((k) => {
        const [x, z] = k.split(",").map(Number) as [number, number];
        return Math.hypot(x - h.mailbox.x, z - h.mailbox.z) < 1.2;
      });
      expect(near).toBe(true);
    }
  });

  it("a letter goes in a mailbox that wants one, and the last one wins the round", () => {
    const g = newStreet(0);
    g.dogs = [];
    const wanted = [...g.wanted];
    wanted.forEach((i, k) => {
      const h = g.street.houses[i]!;
      Object.assign(g, { x: h.mailbox.x - 0.8, z: h.mailbox.z });
      expect(mailboxAt(g)).toBe(i);
      stepStreet(g, 1 / 30, { ...STILL, act: true });
      expect(g.wanted.has(i)).toBe(false);
      expect(g.done).toBe(k === wanted.length - 1 ? "won" : null);
    });
  });

  it("a napping dog stays asleep unless you come close; an awake one chases you in its garden but never leaves it", () => {
    const g = newStreet(0);
    const d = g.dogs[0]!;
    g.dogs = [d];
    const h = g.street.houses[d.house]!;
    Object.assign(d, { mind: "nap", left: 99 });
    Object.assign(g, { x: h.gate.x, z: h.gate.z + h.side * 1 });
    runStreet(g, 1);
    expect(d.mind).toBe("nap");
    Object.assign(d, { mind: "awake", left: 99 });
    runStreet(g, 1 / 30);
    expect(d.mind).toBe("chase");
    // Out on the pavement, it stops at the fence.
    Object.assign(g, { x: h.gate.x, z: h.gate.z - h.side * 3 });
    runStreet(g, 2);
    expect(inGarden(h, d.x, d.z)).toBe(true);
    expect(g.tries).toBe(TRIES);
  });

  it("a dog that catches you costs a try and puts you back outside its gate; no tries left loses the round", () => {
    const g = newStreet(0);
    const d = g.dogs[0]!;
    g.dogs = [d];
    const h = g.street.houses[d.house]!;
    for (let k = 0; k < TRIES; k++) {
      Object.assign(d, { mind: "chase", left: 99 });
      Object.assign(g, { x: d.x + BITE * 0.5, z: d.z, safe: 0 });
      runStreet(g, 1 / 30);
      expect(g.tries).toBe(TRIES - k - 1);
      expect(inGarden(h, g.x, g.z)).toBe(false);
    }
    expect(g.done).toBe("lost");
  });

  it("a treat tossed into a garden keeps its dog busy eating", () => {
    const g = newStreet(0);
    const d = g.dogs[0]!;
    g.dogs = [d];
    const h = g.street.houses[d.house]!;
    Object.assign(d, { mind: "awake", left: 99 });
    Object.assign(g, { x: h.gate.x, z: h.gate.z - h.side * 3 });
    const before = g.treats;
    stepStreet(g, 1 / 30, { ...STILL, toss: true, aimYaw: h.side > 0 ? 0 : Math.PI });
    expect(g.treats).toBe(before - 1);
    expect(d.mind).toBe("treat");
    Object.assign(g, { x: h.mailbox.x - 0.8, z: h.mailbox.z });
    runStreet(g, TREAT_TIME * 0.8);
    expect(g.tries).toBe(TRIES);
  });
});

describe("chasing the mailman", () => {
  /** Put the mailman in the open on a road, the dog a little way off looking at him, with nothing else going on. */
  const faceOff = (gap = 10): ChaseGame => {
    const g = newChase(0);
    const c = g.town.crossings[6]!;
    Object.assign(g.mailman, { x: c.x, z: c.z, y: 0 });
    Object.assign(g.dog, { x: c.x, z: c.z + gap, y: 0 });
    g.mind = "eating";
    g.eating = 99;
    g.lunch = g.town.restaurants[0]!;
    return g;
  };

  it("is slower than the dog on foot, and starts further off each round", () => {
    for (let n = 0; n < 30; n++) expect(chaseAt(n).speed).toBeLessThan(DOG_SPEED);
    expect(chaseAt(10).head).toBeGreaterThan(chaseAt(0).head);
  });

  it("has no clock: it only ends when the poop lands", () => {
    const g = newChase(0);
    Object.assign(g.dog, { x: -60, z: -60 });
    runChase(g, 300);
    expect(g.done).toBe(false);
  });

  it("a bazooka poop that lands by him splats him; one that misses does not", () => {
    const g = faceOff();
    stepChase(g, 1 / 30, { ...IDLE, fire: true, aimYaw: Math.PI });
    runChase(g, 1.5);
    expect(g.done).toBe(true);
    expect(g.events.some((e) => e.type === "splat") || g.done).toBe(true);

    const h = faceOff();
    stepChase(h, 1 / 30, { ...IDLE, fire: true, aimYaw: 0 });
    expect(h.cool).toBeGreaterThan(RELOAD - 0.1);
    runChase(h, 2.5);
    expect(h.done).toBe(false);
  });

  it("he strolls about until the dog comes near, then runs, and never stands stuck", () => {
    const g = newChase(2);
    runChase(g, 1);
    expect(g.mind).not.toBe("flee");
    Object.assign(g.dog, { x: g.mailman.x + 6, z: g.mailman.z });
    let travelled = 0;
    let last = { ...g.mailman };
    for (let t = 0; t < 10; t += 1 / 30) {
      const dx = g.mailman.x - g.dog.x;
      const dz = g.mailman.z - g.dog.z;
      const len = Math.hypot(dx, dz) || 1;
      stepChase(g, 1 / 30, { ...IDLE, move: { x: (dx / len) * 0.6, z: (dz / len) * 0.6 } });
      travelled += Math.hypot(g.mailman.x - last.x, g.mailman.z - last.z);
      last = { ...g.mailman };
    }
    expect(g.mind).toBe("flee");
    expect(travelled).toBeGreaterThan(20);
  });

  it("running makes him hungry quicker than strolling", () => {
    expect(RUN_HUNGER).toBeGreaterThan(1);
    const g = newChase(0);
    g.hunger = 0;
    Object.assign(g.dog, { x: -60, z: -60 });
    runChase(g, 5);
    const strolling = g.hunger;
    expect(strolling).toBeCloseTo(5 * HUNGER, 2);
  });

  it("hungry, he walks to a Burger Barn or a Chicken Shack and sits inside eating, hidden from the street", () => {
    const kinds = new Set(newChase(0).town.restaurants.map((r) => r.kind));
    expect(kinds).toEqual(new Set(["burger", "chicken"]));
    for (const n of [0, 1, 2, 3]) {
      const g = newChase(n);
      Object.assign(g.dog, { x: -g.town.halfW + 1, z: -g.town.halfL + 1 });
      g.hunger = 1;
      for (let t = 0; t < 120 && g.mind !== "eating"; t += 1 / 30) stepChase(g, 1 / 30, IDLE);
      expect(g.mind, `round ${n}`).toBe("eating");
      const inside = insideOf(g.town, g.mailman.x, g.mailman.z);
      expect(inside).toBe(g.lunch);
      expect(seen(g)).toBe(false);
      // Through the door after him, and there he is.
      Object.assign(g.dog, { x: inside!.door.x, z: inside!.door.z + 3 });
      expect(seen(g)).toBe(true);
    }
  });

  it("finishes his lunch and goes out strolling again, no longer hungry", () => {
    const g = newChase(0);
    Object.assign(g.dog, { x: -g.town.halfW + 1, z: -g.town.halfL + 1 });
    g.hunger = 1;
    for (let t = 0; t < 120 && g.mind !== "eating"; t += 1 / 30) stepChase(g, 1 / 30, IDLE);
    runChase(g, EAT_TIME + 1);
    expect(g.mind).toBe("stroll");
    expect(g.hunger).toBeLessThan(0.1);
  });
});
