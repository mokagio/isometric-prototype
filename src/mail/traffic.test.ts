import { describe, expect, it } from "vitest";
import { pushOut } from "../army/missions";
import { layoutTown, LANE, PARKED, ROAD } from "./town";
import { AMBER, carAt, CRUISE, CYCLE, GAP, GREEN, lightAt, makeWalkers, ROUND, STOP_LINE, stepTraffic, stepWalkers, townRoads, walkerAt, type Traffic } from "./traffic";

const town = layoutTown(5);
const road = townRoads(town.roads, town.halfW);
const run = (cars: Traffic[], seconds: number, clock0 = 0, inTheWay: Array<{ x: number; z: number }> = []): void => {
  for (let t = 0; t < seconds; t += 1 / 30) stepTraffic(cars, road, clock0 + t, 1 / 30, inTheWay);
};

describe("traffic lights", () => {
  it("are never green both ways at once, and each way gets its turn", () => {
    for (let t = 0; t < CYCLE * 2; t += 0.25) {
      for (let i = 0; i < 5; i++) expect(lightAt(t, i, "ns") === "green" && lightAt(t, i, "ew") === "green").toBe(false);
    }
    const seen = new Set<string>();
    for (let t = 0; t < CYCLE; t += 0.25) seen.add(`${lightAt(t, 0, "ns")}/${lightAt(t, 0, "ew")}`);
    expect(seen).toContain("green/red");
    expect(seen).toContain("red/green");
    expect(GREEN).toBeGreaterThan(AMBER);
  });
});

describe("cars", () => {
  const at = (axis: "ns" | "ew", t: number, dir: 1 | -1 = 1): Traffic => ({ axis, road: town.roads[2]!, dir, t, speed: CRUISE, paint: 0, honk: 0 });

  it("wait at the line for a red light, and go on green", () => {
    const crossing = town.roads[2]!;
    const i = road.lights!("ns", town.roads[2]!, crossing);
    // A moment when the north-south lights are red at that crossing.
    let red = 0;
    while (lightAt(red, i, "ns") !== "red") red += 0.1;
    const car = at("ns", crossing - STOP_LINE - 25);
    run([car], 5, red);
    expect(car.t).toBeLessThanOrEqual(crossing - STOP_LINE + 0.5);
    expect(car.t).toBeGreaterThan(crossing - STOP_LINE - 3);
    run([car], CYCLE, red + 5);
    expect(car.t).toBeGreaterThan(crossing);
  });

  it("queue behind the car in front, never into it", () => {
    const front = at("ew", 0);
    front.speed = 0;
    const back = at("ew", -20);
    run([front, back], 0.1);
    for (let k = 0; k < 90; k++) {
      front.speed = 0;
      stepTraffic([front, back], { ...road, crossings: [] }, 0, 1 / 30, []);
    }
    expect(front.t - back.t).toBeGreaterThan(GAP - 1);
  });

  it("brake for a dog in the road, and honk at it", () => {
    const car = at("ns", -30);
    const me = carAt(car);
    const dog = { x: me.x, z: me.z + 10 };
    let honked = false;
    for (let t = 0; t < 4; t += 1 / 30) honked = stepTraffic([car], { ...road, crossings: [] }, 0, 1 / 30, [dog]).honks.length > 0 || honked;
    expect(carAt(car).z).toBeLessThan(dog.z - 2);
    expect(car.speed).toBeLessThan(0.5);
    expect(honked).toBe(true);
  });

  it("drive in a lane clear of the parked cars and the buildings", () => {
    // A car is about 1.9 m wide.
    expect(PARKED - 0.95).toBeGreaterThan(LANE + 0.95);
    expect(PARKED + 0.95).toBeLessThanOrEqual(ROAD / 2 + 0.1);
    for (const axis of ["ns", "ew"] as const) {
      for (const dir of [1, -1] as const) {
        for (const t of [-50, -10, 15, 40]) {
          const p = carAt({ ...at(axis, t, dir), road: town.roads[1]! });
          const q = pushOut(town, p.x, p.z, 1, 0);
          expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.01);
        }
      }
    }
  });
});

describe("people", () => {
  it("walk round the pavements, never into a building or out into the road", () => {
    const walkers = makeWalkers(town.blocks, 3);
    for (let k = 0; k < 600; k++) {
      stepWalkers(walkers, 1 / 10, town.halfW, []);
      for (const w of walkers) {
        const p = walkerAt(w, town.halfW);
        const q = pushOut(town, p.x, p.z, 0.3, 0);
        expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.01);
        expect(Math.min(...town.roads.map((r) => Math.min(Math.abs(p.x - r), Math.abs(p.z - r))))).toBeGreaterThan(ROAD / 2);
      }
    }
    expect(ROUND).toBeGreaterThan(0);
  });

  it("jump when a dog charges past, but not when one strolls by", () => {
    const walkers = makeWalkers(town.blocks.slice(0, 1), 1).slice(0, 1);
    const p = walkerAt(walkers[0]!, town.halfW);
    expect(stepWalkers(walkers, 1 / 30, town.halfW, [{ x: p.x + 1, z: p.z, speed: 1 }]).length).toBe(0);
    expect(stepWalkers(walkers, 1 / 30, town.halfW, [{ x: p.x + 1, z: p.z, speed: 7 }]).length).toBe(1);
  });
});
