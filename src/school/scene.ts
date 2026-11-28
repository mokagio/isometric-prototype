import * as THREE from "three";
import { Batch } from "../gods/batch";
import { toon } from "../gods/toon";
import { BENCHES, BINS, CLIMBER, COURT, DOORS, GOALS, ROUNDABOUT, SANDPIT, SCHOOL, SEESAW, SLIDE, SWINGS, TREES, YARD } from "./yard";

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  blob: new THREE.IcosahedronGeometry(1, 1),
  cone: new THREE.ConeGeometry(1, 1, 4),
  disc: new THREE.CylinderGeometry(1, 1, 1, 32),
};

const C = {
  grass: 0x7cc24e,
  tarmac: 0x8d8f96,
  paint: 0xf4f1e8,
  yellow: 0xf2c230,
  brick: 0xc0603e,
  trim: 0xf4ead2,
  window: 0x3a6a9a,
  roof: 0x5a5a62,
  fence: 0x2f6a3a,
  wood: 0x9a6a3a,
  sand: 0xead39a,
  red: 0xd8382c,
  blue: 0x2f6fb5,
  green: 0x3f9a3a,
  steel: 0xb8c0c8,
  trunk: 0x7a5232,
  leaf: 0x56a03e,
};

export interface Playground {
  root: THREE.Group;
  /** Each door leaf swings about its hinge; `rotation.y` opens it. */
  doors: [THREE.Group, THREE.Group];
  roundabout: THREE.Group;
  /** Swing seats hanging from the top bar, each turning about it. */
  swings: THREE.Group[];
}

export function buildPlayground(): Playground {
  const b = new Batch();
  const root = new THREE.Group();

  ground(b);
  school(b);
  fence(b);
  sandpit(b);
  slide(b);
  climber(b);
  swingFrame(b);
  seesaw(b);
  court(b);
  goals(b);
  for (const bench of BENCHES) benchAt(b, bench.x, bench.z, bench.yaw);
  for (const bin of BINS) {
    b.add(G.cyl, C.green, { x: bin.x, y: 0.5, z: bin.z }, {}, { x: 0.45, y: 1, z: 0.45 });
    b.add(G.cyl, 0x2a5a2a, { x: bin.x, y: 1.02, z: bin.z }, {}, { x: 0.5, y: 0.06, z: 0.5 });
  }
  for (const t of TREES) tree(b, t.x, t.z, t.r);
  town(b);
  root.add(b.build({ fog: true }));

  // The doors, the roundabout and the swings move, so they stay out of the batch.
  const wood = toon(0x2f6fb5);
  const glass = toon(0xbfe0f2);
  const handle = toon(0xe8b83e);
  const doors = ([-1, 1] as const).map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(DOORS.x + side * DOORS.half, 0, DOORS.z + 0.05);
    const leaf = new THREE.Mesh(G.box, wood);
    leaf.scale.set(DOORS.half, 3.2, 0.12);
    leaf.position.set(-side * DOORS.half * 0.5, 1.6, 0);
    leaf.castShadow = true;
    const pane = new THREE.Mesh(G.box, glass);
    pane.scale.set(DOORS.half * 0.6, 1.2, 0.14);
    pane.position.set(-side * DOORS.half * 0.5, 2.1, 0);
    const knob = new THREE.Mesh(G.blob, handle);
    knob.scale.setScalar(0.08);
    knob.position.set(-side * (DOORS.half - 0.25), 1.2, 0.12);
    hinge.add(leaf, pane, knob);
    root.add(hinge);
    return hinge;
  }) as [THREE.Group, THREE.Group];

  const roundabout = new THREE.Group();
  roundabout.position.set(ROUNDABOUT.x, 0, ROUNDABOUT.z);
  const deck = new THREE.Mesh(G.disc, toon(C.red));
  deck.scale.set(ROUNDABOUT.r, 0.18, ROUNDABOUT.r);
  deck.position.y = 0.35;
  deck.castShadow = true;
  roundabout.add(deck);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const seg = new THREE.Mesh(G.box, toon(i % 2 ? C.yellow : C.blue));
    seg.scale.set(ROUNDABOUT.r * 0.9, 0.04, 0.5);
    seg.position.set(Math.sin(a) * ROUNDABOUT.r * 0.45, 0.45, Math.cos(a) * ROUNDABOUT.r * 0.45);
    seg.rotation.y = a + Math.PI / 2;
    roundabout.add(seg);
    const bar = new THREE.Mesh(G.cyl8, toon(C.yellow));
    bar.scale.set(0.05, 0.9, 0.05);
    bar.position.set(Math.sin(a) * ROUNDABOUT.r * 0.85, 0.9, Math.cos(a) * ROUNDABOUT.r * 0.85);
    roundabout.add(bar);
  }
  const hub = new THREE.Mesh(G.cyl8, toon(C.steel));
  hub.scale.set(0.12, 1.3, 0.12);
  hub.position.y = 0.9;
  roundabout.add(hub);
  root.add(roundabout);

  const swings: THREE.Group[] = [];
  const chain = toon(0x6a6a72);
  const seatMat = toon(C.red);
  for (const dx of [-2.6, 0, 2.6]) {
    const pivot = new THREE.Group();
    pivot.position.set(SWINGS.x + dx, 3, SWINGS.z);
    for (const side of [-0.28, 0.28]) {
      const rope = new THREE.Mesh(G.cyl8, chain);
      rope.scale.set(0.02, 2.4, 0.02);
      rope.position.set(side, -1.2, 0);
      pivot.add(rope);
    }
    const seat = new THREE.Mesh(G.box, seatMat);
    seat.scale.set(0.7, 0.06, 0.32);
    seat.position.y = -2.4;
    seat.castShadow = true;
    pivot.add(seat);
    root.add(pivot);
    swings.push(pivot);
  }

  root.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.castShadow) o.receiveShadow = true;
  });
  return { root, doors, roundabout, swings };
}

function ground(b: Batch): void {
  // Grass out to the horizon, the yard's tarmac by the school, and the lines kids play on.
  b.add(G.box, C.grass, { x: 0, y: -0.5, z: 0 }, {}, { x: 600, y: 1, z: 600 });
  b.add(G.box, C.tarmac, { x: 0, y: 0.01, z: -38 }, {}, { x: 100, y: 0.02, z: 20 });
  b.add(G.box, C.tarmac, { x: COURT.x, y: 0.012, z: COURT.z }, {}, { x: COURT.w, y: 0.02, z: COURT.d });
  const line = (x: number, z: number, w: number, d: number, color: number = C.paint): void => b.add(G.box, color, { x, y: 0.03, z }, {}, { x: w, y: 0.01, z: d });
  // Hopscotch.
  for (let i = 0; i < 6; i++) {
    const z = -40 + i * 1.2;
    if (i === 2 || i === 4) {
      line(-21, z, 2.4, 0.08, C.yellow);
      line(-20.4, z + 0.6, 0.08, 1.2, C.yellow);
    }
    line(-20.4, z, 1.2, 0.08, C.yellow);
    line(-21, z + 0.6, 0.08, 1.2, C.yellow);
    line(-19.8, z + 0.6, 0.08, 1.2, C.yellow);
  }
  // Four square.
  line(18, -38, 6, 0.1);
  line(18, -38, 0.1, 6);
  for (const s of [-1, 1]) {
    line(18 + s * 3, -38, 0.1, 6);
    line(18, -38 + s * 3, 6, 0.1);
  }
  // The court's key and centre circle.
  line(COURT.x, COURT.z, COURT.w - 0.6, 0.1);
  line(COURT.x + COURT.w / 2 - 3, COURT.z, 0.1, 4);
  line(COURT.x + COURT.w / 2 - 1.5, COURT.z - 2, 3, 0.1);
  line(COURT.x + COURT.w / 2 - 1.5, COURT.z + 2, 3, 0.1);
  for (const s of [-1, 1]) line(COURT.x, COURT.z + s * (COURT.d / 2 - 0.3), COURT.w - 0.6, 0.1);
  // A worn football pitch along the bottom of the field.
  for (const g of GOALS) b.add(G.box, 0x6aa840, { x: g.x, y: 0.015, z: g.z - 3 }, {}, { x: 9, y: 0.02, z: 6 });
}

function school(b: Batch): void {
  const w = SCHOOL.x1 - SCHOOL.x0;
  const d = SCHOOL.z1 - SCHOOL.z0;
  const cz = (SCHOOL.z0 + SCHOOL.z1) / 2;
  b.add(G.box, C.brick, { x: 0, y: SCHOOL.height / 2, z: cz }, {}, { x: w, y: SCHOOL.height, z: d });
  b.add(G.box, C.trim, { x: 0, y: SCHOOL.height + 0.3, z: cz }, {}, { x: w + 0.6, y: 0.6, z: d + 0.6 });
  b.add(G.box, C.roof, { x: 0, y: SCHOOL.height + 0.62, z: cz }, {}, { x: w - 1, y: 0.1, z: d - 1 });
  b.add(G.box, C.trim, { x: 0, y: 4.5, z: SCHOOL.z1 + 0.05 }, {}, { x: w + 0.2, y: 0.3, z: 0.2 });
  // Two floors of windows, missing where the doors are.
  for (let x = SCHOOL.x0 + 3; x < SCHOOL.x1 - 1; x += 4) {
    for (const y of [2.3, 6.6]) {
      if (y < 4 && Math.abs(x) < DOORS.half + 2) continue;
      b.add(G.box, C.trim, { x, y, z: SCHOOL.z1 + 0.06 }, {}, { x: 2.3, y: 2, z: 0.1 });
      b.add(G.box, C.window, { x, y, z: SCHOOL.z1 + 0.1 }, {}, { x: 2, y: 1.7, z: 0.06 });
      b.add(G.box, C.trim, { x, y, z: SCHOOL.z1 + 0.14 }, {}, { x: 0.08, y: 1.7, z: 0.04 });
      b.add(G.box, C.trim, { x, y, z: SCHOOL.z1 + 0.14 }, {}, { x: 2, y: 0.08, z: 0.04 });
    }
  }
  // The entrance: a porch over the doors, steps, and a clock in the gable above.
  b.add(G.box, C.trim, { x: DOORS.x, y: 1.75, z: SCHOOL.z1 + 0.04 }, {}, { x: DOORS.half * 2 + 0.6, y: 3.7, z: 0.1 });
  b.add(G.box, 0x1a1a22, { x: DOORS.x, y: 1.65, z: SCHOOL.z1 }, {}, { x: DOORS.half * 2, y: 3.3, z: 0.12 });
  b.add(G.box, C.red, { x: DOORS.x, y: 3.9, z: SCHOOL.z1 + 1.1 }, { x: -0.25 }, { x: DOORS.half * 2 + 1.6, y: 0.18, z: 2.4 });
  for (const s of [-1, 1]) b.add(G.cyl8, C.trim, { x: DOORS.x + s * (DOORS.half + 0.6), y: 1.9, z: SCHOOL.z1 + 2 }, {}, { x: 0.12, y: 3.8, z: 0.12 });
  b.add(G.box, 0xb8b2a6, { x: DOORS.x, y: 0.1, z: SCHOOL.z1 + 1.1 }, {}, { x: DOORS.half * 2 + 2, y: 0.2, z: 2.2 });
  b.add(G.box, C.brick, { x: 0, y: SCHOOL.height + 1.4, z: SCHOOL.z1 - 0.6 }, {}, { x: 9, y: 2.2, z: 1.2 });
  b.add(G.disc, C.trim, { x: 0, y: SCHOOL.height + 1.4, z: SCHOOL.z1 + 0.05 }, { x: Math.PI / 2 }, { x: 0.85, y: 0.1, z: 0.85 });
  b.add(G.box, 0x1a1a22, { x: 0, y: SCHOOL.height + 1.6, z: SCHOOL.z1 + 0.12 }, {}, { x: 0.06, y: 0.5, z: 0.03 });
  b.add(G.box, 0x1a1a22, { x: 0.15, y: SCHOOL.height + 1.4, z: SCHOOL.z1 + 0.12 }, {}, { x: 0.35, y: 0.06, z: 0.03 });
  // The bell in its little tower on the roof.
  b.add(G.box, C.trim, { x: 0, y: SCHOOL.height + 3.2, z: SCHOOL.z0 + 6 }, {}, { x: 2, y: 2.4, z: 2 });
  b.add(G.cone, C.red, { x: 0, y: SCHOOL.height + 5, z: SCHOOL.z0 + 6 }, { y: Math.PI / 4 }, { x: 1.8, y: 1.4, z: 1.8 });
  b.add(G.blob, 0xe8b83e, { x: 0, y: SCHOOL.height + 3.4, z: SCHOOL.z0 + 7.05 }, {}, { x: 0.4, y: 0.45, z: 0.1 });
  // Flower beds either side of the entrance.
  for (const s of [-1, 1]) {
    b.add(G.box, C.wood, { x: s * 8, y: 0.25, z: SCHOOL.z1 + 0.8 }, {}, { x: 7, y: 0.5, z: 1.4 });
    for (let i = 0; i < 9; i++) {
      const colours = [0xf08aa8, 0xf2c230, 0xd8382c, 0x8a4ab8];
      b.add(G.blob, colours[i % 4]!, { x: s * 8 - 3 + i * 0.75, y: 0.62, z: SCHOOL.z1 + 0.8 + (i % 2 ? 0.3 : -0.3) }, {}, 0.22);
    }
  }
}

function fence(b: Batch): void {
  const run = (x0: number, z0: number, x1: number, z1: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    const n = Math.ceil(len / 3);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      b.add(G.cyl8, C.fence, { x: x0 + (x1 - x0) * t, y: 1, z: z0 + (z1 - z0) * t }, {}, { x: 0.06, y: 2, z: 0.06 });
    }
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    for (const y of [0.15, 1.95]) b.add(G.box, C.fence, { x: mx, y, z: mz }, { y: yaw }, { x: 0.05, y: 0.06, z: len });
    // The mesh between, as a see-through grid of thin wires.
    for (let y = 0.4; y < 1.9; y += 0.3) b.add(G.box, 0x4a7a52, { x: mx, y, z: mz }, { y: yaw }, { x: 0.02, y: 0.02, z: len });
  };
  run(YARD.x0, YARD.z0, YARD.x0, YARD.z1);
  run(YARD.x1, YARD.z0, YARD.x1, YARD.z1);
  run(YARD.x0, YARD.z1, YARD.x1, YARD.z1);
  run(YARD.x0, YARD.z0, SCHOOL.x0, YARD.z0);
  run(SCHOOL.x1, YARD.z0, YARD.x1, YARD.z0);
}

function sandpit(b: Batch): void {
  b.add(G.disc, C.sand, { x: SANDPIT.x, y: 0.12, z: SANDPIT.z }, {}, { x: SANDPIT.r, y: 0.12, z: SANDPIT.r });
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = SANDPIT.r + 0.15;
    b.add(G.box, C.wood, { x: SANDPIT.x + Math.sin(a) * r, y: 0.2, z: SANDPIT.z + Math.cos(a) * r }, { y: a }, { x: 2 * Math.PI * r / n + 0.05, y: 0.4, z: 0.3 });
  }
  // A half-built sandcastle and a bucket.
  b.add(G.cyl8, 0xdcc080, { x: SANDPIT.x + 1.5, y: 0.45, z: SANDPIT.z - 1 }, {}, { x: 0.6, y: 0.6, z: 0.6 });
  for (const [dx, dz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]] as const) {
    b.add(G.cyl8, 0xdcc080, { x: SANDPIT.x + 1.5 + dx, y: 0.7, z: SANDPIT.z - 1 + dz }, {}, { x: 0.2, y: 0.5, z: 0.2 });
  }
  b.add(G.cyl, C.blue, { x: SANDPIT.x - 2, y: 0.42, z: SANDPIT.z + 1.6 }, {}, { x: 0.28, y: 0.5, z: 0.28 });
  b.add(G.blob, 0xdcc080, { x: SANDPIT.x - 1, y: 0.25, z: SANDPIT.z - 2.4 }, {}, { x: 0.8, y: 0.25, z: 0.6 });
}

function slide(b: Batch): void {
  b.setFrame(SLIDE.x, SLIDE.z, SLIDE.yaw);
  // Built along +z in its own frame: ladder at the back, chute running forward and down.
  for (const s of [-0.45, 0.45]) {
    for (const z of [-1.9, -1.3]) b.add(G.cyl8, C.yellow, { x: s, y: 1.1, z }, {}, { x: 0.07, y: 2.2, z: 0.07 });
  }
  for (let y = 0.3; y < 1.7; y += 0.35) b.add(G.cyl8, C.steel, { x: 0, y, z: -1.9 }, { z: Math.PI / 2 }, { x: 0.04, y: 0.9, z: 0.04 });
  b.add(G.box, C.blue, { x: 0, y: 1.6, z: -1.6 }, {}, { x: 1, y: 0.1, z: 0.7 });
  for (const s of [-0.5, 0.5]) b.add(G.box, C.yellow, { x: s, y: 2.05, z: -1.6 }, {}, { x: 0.06, y: 0.8, z: 0.7 });
  const len = Math.hypot(4.6, 1.5);
  const pitch = Math.atan2(1.5, 4.6);
  b.add(G.box, C.red, { x: 0, y: 0.85, z: 1 }, { x: pitch }, { x: 0.8, y: 0.08, z: len });
  for (const s of [-0.42, 0.42]) b.add(G.box, C.red, { x: s, y: 1.0, z: 1 }, { x: pitch }, { x: 0.06, y: 0.25, z: len });
  b.add(G.cyl8, C.yellow, { x: 0, y: 0.4, z: 2.9 }, {}, { x: 0.07, y: 0.8, z: 0.07 });
  b.setFrame();
}

function climber(b: Batch): void {
  const x0 = CLIMBER.x - CLIMBER.w / 2;
  const z0 = CLIMBER.z - CLIMBER.d / 2;
  const h = 2.6;
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 3; j++) {
      const x = x0 + (CLIMBER.w * i) / 4;
      const z = z0 + (CLIMBER.d * j) / 3;
      const edge = i === 0 || i === 4 || j === 0 || j === 3;
      if (edge) b.add(G.cyl8, C.blue, { x, y: h / 2, z }, {}, { x: 0.07, y: h, z: 0.07 });
    }
  }
  for (const y of [0.9, 1.75, h]) {
    for (let j = 0; j <= 3; j++) b.add(G.cyl8, j % 3 === 0 ? C.blue : C.yellow, { x: CLIMBER.x, y, z: z0 + (CLIMBER.d * j) / 3 }, { z: Math.PI / 2 }, { x: 0.05, y: CLIMBER.w, z: 0.05 });
    for (let i = 0; i <= 4; i++) b.add(G.cyl8, i % 4 === 0 ? C.blue : C.green, { x: x0 + (CLIMBER.w * i) / 4, y, z: CLIMBER.z }, { x: Math.PI / 2 }, { x: 0.05, y: CLIMBER.d, z: 0.05 });
  }
  b.add(G.box, C.red, { x: CLIMBER.x + 1.75, y: h + 0.05, z: CLIMBER.z }, {}, { x: 3.5, y: 0.08, z: CLIMBER.d });
}

function swingFrame(b: Batch): void {
  for (const s of [-1, 1]) {
    const x = SWINGS.x + (s * SWINGS.w) / 2;
    for (const lean of [-0.25, 0.25]) b.add(G.cyl8, C.green, { x, y: 1.5, z: SWINGS.z + Math.sin(lean) * 1.5 }, { x: lean }, { x: 0.09, y: 3.1, z: 0.09 });
  }
  b.add(G.cyl8, C.green, { x: SWINGS.x, y: 3, z: SWINGS.z }, { z: Math.PI / 2 }, { x: 0.09, y: SWINGS.w + 0.3, z: 0.09 });
  b.add(G.box, 0x9a7a5a, { x: SWINGS.x, y: 0.02, z: SWINGS.z }, {}, { x: SWINGS.w - 1, y: 0.04, z: 3.4 });
}

function seesaw(b: Batch): void {
  b.add(G.box, C.red, { x: SEESAW.x, y: 0.3, z: SEESAW.z }, {}, { x: 0.3, y: 0.6, z: 0.5 });
  b.add(G.box, C.yellow, { x: SEESAW.x, y: 0.42, z: SEESAW.z }, { z: 0.16 }, { x: 5, y: 0.1, z: 0.4 });
  for (const s of [-1, 1]) b.add(G.cyl8, C.blue, { x: SEESAW.x + s * 2.1, y: 0.42 + s * 0.33 + 0.3, z: SEESAW.z }, { x: Math.PI / 2 }, { x: 0.04, y: 0.45, z: 0.04 });
}

function court(b: Batch): void {
  const x = COURT.x + COURT.w / 2 - 1;
  b.add(G.cyl8, C.steel, { x, y: 1.75, z: COURT.z }, {}, { x: 0.1, y: 3.5, z: 0.1 });
  b.add(G.box, C.paint, { x: x - 0.4, y: 3.4, z: COURT.z }, {}, { x: 0.08, y: 1.1, z: 1.7 });
  b.add(G.box, C.red, { x: x - 0.45, y: 3.25, z: COURT.z }, {}, { x: 0.02, y: 0.45, z: 0.6 });
  b.add(new THREE.TorusGeometry(0.25, 0.025, 6, 16), 0xe86a1a, { x: x - 0.75, y: 3.05, z: COURT.z }, { x: Math.PI / 2 }, 1);
}

function goals(b: Batch): void {
  for (const g of GOALS) {
    for (const s of [-3, 3]) b.add(G.cyl8, C.paint, { x: g.x + s, y: 1.1, z: g.z }, {}, { x: 0.08, y: 2.2, z: 0.08 });
    b.add(G.cyl8, C.paint, { x: g.x, y: 2.2, z: g.z }, { z: Math.PI / 2 }, { x: 0.08, y: 6.1, z: 0.08 });
    b.add(G.box, 0xdedede, { x: g.x, y: 1.1, z: g.z + 0.9 }, { x: -0.4 }, { x: 6, y: 2.3, z: 0.02 });
  }
}

function benchAt(b: Batch, x: number, z: number, yaw: number): void {
  b.setFrame(x, z, yaw);
  b.add(G.box, C.wood, { x: 0, y: 0.45, z: 0 }, {}, { x: 2.2, y: 0.08, z: 0.5 });
  b.add(G.box, C.wood, { x: 0, y: 0.85, z: -0.25 }, { x: -0.15 }, { x: 2.2, y: 0.35, z: 0.06 });
  for (const s of [-0.9, 0.9]) b.add(G.box, 0x3a3a40, { x: s, y: 0.22, z: 0 }, {}, { x: 0.08, y: 0.45, z: 0.5 });
  b.setFrame();
}

function tree(b: Batch, x: number, z: number, r: number): void {
  b.add(G.cyl8, C.trunk, { x, y: 1.6, z }, {}, { x: 0.28 * r, y: 3.2, z: 0.28 * r });
  const k = r * 2;
  b.add(G.blob, C.leaf, { x, y: 4, z }, {}, { x: k * 1.1, y: k, z: k * 1.1 });
  b.add(G.blob, 0x4c8f3a, { x: x + k * 0.5, y: 3.6, z: z + k * 0.3 }, {}, k * 0.7);
  b.add(G.blob, 0x6ab048, { x: x - k * 0.4, y: 4.6, z: z - k * 0.3 }, {}, k * 0.65);
}

/** Houses past the fence on the open sides, so the yard sits in a town rather than a void. */
function town(b: Batch): void {
  const walls = [0xf4ead2, 0xf2d6a8, 0xd8e6f0, 0xf0d0d0];
  const roofs = [0xb8643a, 0x8a4a3a, 0x5a6a8a];
  let k = 0;
  const house = (x: number, z: number, yaw: number): void => {
    k++;
    b.setFrame(x, z, yaw);
    b.add(G.box, walls[k % walls.length]!, { x: 0, y: 2.5, z: 0 }, {}, { x: 7, y: 5, z: 6 });
    b.add(G.cone, roofs[k % roofs.length]!, { x: 0, y: 6.3, z: 0 }, { y: Math.PI / 4 }, { x: 6.2, y: 2.6, z: 5.6 });
    b.add(G.box, 0x7a4a2a, { x: 0, y: 1.1, z: 3.02 }, {}, { x: 1.1, y: 2.2, z: 0.06 });
    for (const s of [-2, 2]) b.add(G.box, C.window, { x: s, y: 2.8, z: 3.02 }, {}, { x: 1.2, y: 1.1, z: 0.06 });
    b.setFrame();
  };
  for (let x = YARD.x0 - 4; x <= YARD.x1 + 4; x += 13) house(x, YARD.z1 + 14, Math.PI);
  for (let z = YARD.z0 + 4; z <= YARD.z1; z += 13) {
    house(YARD.x0 - 14, z, Math.PI / 2);
    house(YARD.x1 + 14, z, -Math.PI / 2);
  }
  // The street in front of them.
  b.add(G.box, 0x6a6a72, { x: 0, y: 0.02, z: YARD.z1 + 5 }, {}, { x: 200, y: 0.02, z: 6 });
  b.add(G.box, 0x6a6a72, { x: YARD.x0 - 5, y: 0.02, z: 0 }, {}, { x: 6, y: 0.02, z: 200 });
  b.add(G.box, 0x6a6a72, { x: YARD.x1 + 5, y: 0.02, z: 0 }, {}, { x: 6, y: 0.02, z: 200 });
}
