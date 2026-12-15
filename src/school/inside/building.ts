import * as THREE from "three";
import { Batch } from "../../gods/batch";
import { CAFE, cellAt, centreOf, CLOSE, COOKIES, COUNTER, deskCells, FRONT_DOOR, H, inCafe, inCorridor, inKitchen, LOCKED, partAt, RING, ROOMS, SINK, STOVE, TABLES, W, walkable, WORKTOP, type Floor, type LockedDoor, type Room } from "./floor";

export const CEILING = 3.4;
const DOOR_TOP = 2.9;

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  ball: new THREE.SphereGeometry(1, 12, 8),
};

const C = {
  wall: 0xf3ead6,
  dado: 0x5f9ea0,
  skirting: 0x3a5a5c,
  lino: 0xd2ccc0,
  linoDark: 0xbfb8aa,
  wood: 0xc89a64,
  woodDark: 0xb8875a,
  ceiling: 0xeeeae2,
  deskTop: 0xe8c890,
  steel: 0x7a7a84,
  board: 0xf8f8f4,
  frame: 0x8a8a92,
  trim: 0xfaf6ea,
  brass: 0xd8a843,
  cafeRed: 0xc8443a,
  cafeTile: 0xf4efe4,
  kitchenTile: 0xe4ecee,
  kitchenGrout: 0xc8d4d8,
  chrome: 0xc4c8d0,
};

/** One colour for each part of the square, and for the door at its end: blue, green, red; the cafeteria's part is purple. */
export const PART_COLOURS = [0x2f6fb5, 0x3f9a3a, 0xd8382c, 0x8a4ab8];
const LOCKERS = [0x4a7ac0, 0x5aae4a, 0xe0584a, 0x9a6ac8];
const CHAIRS = [0xd8382c, 0x2f6fb5, 0xf2c230, 0x3f9a3a, 0x8a4ab8];
const POSTERS = [0xf2c230, 0xf08aa8, 0x7ad06a, 0x6ab0e8, 0xf4a040, 0xb88ae0];

const FACE: Record<Room["face"], { x: number; z: number }> = { n: { x: 0, z: -1 }, s: { x: 0, z: 1 }, e: { x: 1, z: 0 }, w: { x: -1, z: 0 } };

export interface Leaf {
  hinge: THREE.Group;
  /** Which way `rotation.y` turns to swing it open toward the next part. */
  sign: number;
}

export interface Building {
  root: THREE.Group;
  /** Each locked door's two leaves. */
  doors: Array<[Leaf, Leaf]>;
  padlocks: THREE.Object3D[];
  /** The cookies on the chef's tray, one of which goes missing while you hold it. */
  cookies: THREE.Object3D[];
}

export function buildSchool(floor: Floor): Building {
  const b = new Batch();
  const glow = new Batch();
  const root = new THREE.Group();

  walls(b, floor);
  floors(b, floor);
  ceiling(b, glow);
  for (const r of ROOMS) classroom(b, glow, r);
  science(b);
  lockers(b, floor);
  entrance(b, glow);
  cafeteria(b, glow);

  root.add(b.build({ fog: false, shadows: false }));
  const lit = glow.build({ fog: false, shadows: false });
  lit.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = new THREE.MeshBasicMaterial({ vertexColors: true });
  });
  root.add(lit);

  const doors: Array<[Leaf, Leaf]> = [];
  const padlocks: THREE.Object3D[] = [];
  LOCKED.forEach((d, i) => {
    const built = lockedDoor(d, PART_COLOURS[i]!);
    root.add(built.root);
    doors.push(built.leaves);
    padlocks.push(built.padlock);
  });
  const cafeDoor = centreOf(CAFE.door);
  root.add(sign("CAFETERIA", "", PART_COLOURS[3]!, cafeDoor.x + 0.53, 3.0, cafeDoor.z, Math.PI / 2, 0.4));
  root.add(sign("CAFETERIA", "this way", PART_COLOURS[3]!, RING.x0 + RING.width / 2, 2.5, CLOSE[0]!.z - 0.03, Math.PI));
  root.add(sign("NO KIDS", "IN MY KITCHEN!", 0xd8382c, 6.5, 0.5, COUNTER[0]!.z - 0.03, Math.PI, 0.5));
  const cookies = cookieTray(root);
  const front = centreOf(FRONT_DOOR);
  root.add(sign("EXIT", "Playground", 0x2a9a4a, front.x, 3.1, front.z - 0.56, Math.PI));
  // A name over every classroom door, facing the corridor.
  for (const r of ROOMS) {
    const f = FACE[r.face];
    const c = centreOf(r.door);
    root.add(sign(r.name.toUpperCase(), "", PART_COLOURS[r.part]!, c.x + f.x * 0.53, 3.0, c.z + f.z * 0.53, Math.atan2(f.x, f.z), 0.4));
  }
  return { root, doors, padlocks, cookies };
}

/** Wall cells in runs along each row, each a painted lower band, plain plaster above and a skirting board. Solid rock nobody can see is skipped. */
function walls(b: Batch, floor: Floor): void {
  const seen = (i: number, j: number): boolean => {
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (cellAt(floor, i + di, j + dj) !== "#") return true;
    return false;
  };
  for (let j = 0; j < H; j++) {
    let i = 0;
    while (i < W) {
      if (cellAt(floor, i, j) !== "#" || !seen(i, j)) {
        i++;
        continue;
      }
      let n = 1;
      while (i + n < W && cellAt(floor, i + n, j) === "#" && seen(i + n, j)) n++;
      const x = i + n / 2;
      const z = j + 0.5;
      b.add(G.box, C.skirting, { x, y: 0.08, z }, {}, { x: n + 0.04, y: 0.16, z: 1.04 });
      b.add(G.box, C.dado, { x, y: 0.6, z }, {}, { x: n + 0.02, y: 0.88, z: 1.02 });
      b.add(G.box, C.trim, { x, y: 1.06, z }, {}, { x: n + 0.03, y: 0.06, z: 1.03 });
      b.add(G.box, C.wall, { x, y: (1.09 + CEILING) / 2, z }, {}, { x: n, y: CEILING - 1.09, z: 1 });
      i += n;
    }
  }
}

function floors(b: Batch, floor: Floor): void {
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const c = cellAt(floor, i, j);
      if (c === "#") continue;
      const hall = inCorridor(i + 0.5, j + 0.5) || c === "E";
      const kitchen = inKitchen(i + 0.5, j + 0.5);
      const cafe = c !== "o" && inCafe(i + 0.5, j + 0.5);
      const colour = kitchen ? ((i + j) % 2 ? C.kitchenTile : C.kitchenGrout) : cafe ? ((i + j) % 2 ? C.cafeRed : C.cafeTile) : hall ? ((i + j) % 2 ? C.lino : C.linoDark) : j % 2 ? C.wood : C.woodDark;
      b.add(G.box, colour, { x: i + 0.5, y: -0.05, z: j + 0.5 }, {}, { x: 1, y: 0.1, z: 1 });
    }
  }
  // A stripe down the middle of each side, in the colour of its part.
  const mid = RING.width / 2;
  const s = { x0: RING.x0 + mid, x1: RING.x1 + 1 - mid, z0: RING.z0 + mid, z1: RING.z1 + 1 - mid };
  const stripe = (part: number, ax: number, az: number, bx: number, bz: number): void => {
    b.add(G.box, PART_COLOURS[part]!, { x: (ax + bx) / 2, y: 0.004, z: (az + bz) / 2 }, {}, { x: Math.abs(bx - ax) + 0.5, y: 0.004, z: Math.abs(bz - az) + 0.5 });
  };
  stripe(0, s.x0, s.z1, s.x1, s.z1);
  stripe(1, s.x1, s.z0, s.x1, LOCKED[0]!.cells[0]!.z - 0.6);
  stripe(2, LOCKED[1]!.cells[0]!.x - 0.6, s.z0, s.x0, s.z0);
  stripe(3, s.x0, LOCKED[2]!.cells[0]!.z + 1.6, s.x0, CLOSE[0]!.z - 1.5);
}

function ceiling(b: Batch, glow: Batch): void {
  b.add(G.box, C.ceiling, { x: W / 2, y: CEILING + 0.05, z: H / 2 }, {}, { x: W, y: 0.1, z: H });
  const mid = RING.width / 2;
  for (let a = RING.x0 + 3; a < RING.x1 - 1; a += 6) {
    glow.add(G.box, 0xfffbea, { x: a, y: CEILING - 0.01, z: RING.z0 + mid }, {}, { x: 2.4, y: 0.02, z: 0.5 });
    glow.add(G.box, 0xfffbea, { x: a, y: CEILING - 0.01, z: RING.z1 + 1 - mid }, {}, { x: 2.4, y: 0.02, z: 0.5 });
  }
  for (let a = RING.z0 + 6; a < RING.z1 - 3; a += 6) {
    glow.add(G.box, 0xfffbea, { x: RING.x0 + mid, y: CEILING - 0.01, z: a }, {}, { x: 0.5, y: 0.02, z: 2.4 });
    glow.add(G.box, 0xfffbea, { x: RING.x1 + 1 - mid, y: CEILING - 0.01, z: a }, {}, { x: 0.5, y: 0.02, z: 2.4 });
  }
  for (const r of [...ROOMS, CAFE]) {
    for (let x = r.x0 + 2.5; x < r.x1; x += 5) {
      for (let z = r.z0 + 2.5; z < r.z1; z += 4.5) glow.add(G.box, 0xfffbea, { x, y: CEILING - 0.01, z }, {}, { x: 1.6, y: 0.02, z: 1.6 });
    }
  }
}

/** A classroom. The board and pictures are drawn in the room's own frame: the board's wall at the origin, +z running into the room toward its door. */
function classroom(b: Batch, glow: Batch, r: Room): void {
  const f = FACE[r.face];
  const across = f.x === 0 ? r.x1 - r.x0 + 1 : r.z1 - r.z0 + 1;
  const deep = f.x === 0 ? r.z1 - r.z0 + 1 : r.x1 - r.x0 + 1;
  const cx = (r.x0 + r.x1 + 1) / 2;
  const cz = (r.z0 + r.z1 + 1) / 2;
  const yaw = Math.atan2(f.x, f.z);
  b.setFrame(cx - (f.x * deep) / 2, cz - (f.z * deep) / 2, yaw);
  glow.setFrame(cx - (f.x * deep) / 2, cz - (f.z * deep) / 2, yaw);
  b.add(G.box, C.frame, { x: 0, y: 1.65, z: 0.03 }, {}, { x: 4.4, y: 1.4, z: 0.06 });
  b.add(G.box, C.board, { x: 0, y: 1.65, z: 0.05 }, {}, { x: 4.2, y: 1.2, z: 0.06 });
  b.add(G.box, C.frame, { x: 0, y: 0.98, z: 0.1 }, {}, { x: 4.2, y: 0.04, z: 0.1 });
  for (let k = 0; k < 4; k++) {
    b.add(G.box, [0x2f6fb5, 0xd8382c, 0x3f9a3a, 0x1c1c22][k]!, { x: -1.4 + k * 0.7, y: 1.9 - (k % 2) * 0.35, z: 0.085 }, {}, { x: 0.4 + (k % 3) * 0.15, y: 0.05, z: 0.01 });
  }
  // Windows either side of the board, on the outside wall.
  if (r.outer) {
    for (let x = 3.6; x < across / 2 - 0.9; x += 3.2) {
      for (const s of [-1, 1]) {
        b.add(G.box, C.trim, { x: s * x, y: 1.95, z: 0.02 }, {}, { x: 1.7, y: 1.7, z: 0.04 });
        glow.add(G.box, 0xbfe4f8, { x: s * x, y: 1.95, z: 0.045 }, {}, { x: 1.5, y: 1.5, z: 0.02 });
        b.add(G.box, C.trim, { x: s * x, y: 1.95, z: 0.06 }, {}, { x: 0.06, y: 1.5, z: 0.02 });
      }
    }
  }
  // Pictures the class painted, on the side walls.
  for (const s of [-1, 1]) {
    for (let p = 0; p < 3 && 2 + p * 3 < deep - 1; p++) {
      b.add(G.box, POSTERS[(r.x0 + r.z0 + p + (s > 0 ? 1 : 0)) % POSTERS.length]!, { x: s * (across / 2 - 0.03), y: 1.8 + (p % 2) * 0.2, z: 2 + p * 3 }, {}, { x: 0.04, y: 0.7, z: 0.9 });
    }
  }
  b.setFrame();
  glow.setFrame();

  // Desks and chairs; a pupil faces the board, so the chair is on the door's side.
  for (const d of deskCells(r)) {
    const x = d.x + 0.5;
    const z = d.z + 0.5;
    if (d.teacher) {
      b.add(G.box, C.woodDark, { x, y: 0.74, z }, { y: yaw }, { x: 1.02, y: 0.06, z: 0.8 });
      b.add(G.box, C.woodDark, { x: x + f.x * 0.3, y: 0.38, z: z + f.z * 0.3 }, { y: yaw }, { x: 1, y: 0.7, z: 0.06 });
      continue;
    }
    const top = r.name === "Science" ? 0x3a3a42 : C.deskTop;
    b.add(G.box, top, { x, y: 0.62, z }, { y: yaw }, { x: 0.94, y: 0.05, z: 0.62 });
    for (const [la, lb] of [
      [-0.4, -0.25],
      [0.4, -0.25],
      [-0.4, 0.25],
      [0.4, 0.25],
    ] as const) {
      b.add(G.cyl, C.steel, { x: x + (f.x === 0 ? la : lb), y: 0.3, z: z + (f.x === 0 ? lb : la) }, {}, { x: 0.025, y: 0.6, z: 0.025 });
    }
    const chair = CHAIRS[(d.x * 7 + d.z) % CHAIRS.length]!;
    const chx = x + f.x * 0.62;
    const chz = z + f.z * 0.62;
    b.add(G.box, chair, { x: chx, y: 0.4, z: chz }, { y: yaw }, { x: 0.42, y: 0.04, z: 0.4 });
    b.add(G.box, chair, { x: chx + f.x * 0.2, y: 0.66, z: chz + f.z * 0.2 }, { y: yaw }, { x: 0.42, y: 0.4, z: 0.04 });
    for (const [la, lb] of [
      [-0.18, -0.17],
      [0.18, -0.17],
      [-0.18, 0.17],
      [0.18, 0.17],
    ] as const) {
      b.add(G.cyl, C.steel, { x: chx + la, y: 0.2, z: chz + lb }, {}, { x: 0.018, y: 0.4, z: 0.018 });
    }
  }

  // The doorway: a painted frame round the gap in the corridor wall, and wall above it.
  const dc = centreOf(r.door);
  const along = f.x === 0;
  for (const s of [-1, 1]) {
    const off = s * (1 - 0.06);
    b.add(G.box, PART_COLOURS[r.part]!, { x: dc.x + (along ? off : 0), y: 1.25, z: dc.z + (along ? 0 : off) }, {}, along ? { x: 0.12, y: 2.5, z: 1.06 } : { x: 1.06, y: 2.5, z: 0.12 });
  }
  b.add(G.box, PART_COLOURS[r.part]!, { x: dc.x, y: 2.56, z: dc.z }, {}, along ? { x: 2, y: 0.12, z: 1.06 } : { x: 1.06, y: 0.12, z: 2 });
  b.add(G.box, C.wall, { x: dc.x, y: (2.62 + CEILING) / 2, z: dc.z }, {}, along ? { x: 2, y: CEILING - 2.62, z: 1 } : { x: 1, y: CEILING - 2.62, z: 2 });
}

/** The science lab's sink, and the pot of soil beside it: everything needed for mud. */
function science(b: Batch): void {
  const x = SINK[0]!.x + 0.5;
  const z0 = SINK[0]!.z;
  const z1 = SINK[SINK.length - 1]!.z + 1;
  const zc = (z0 + z1) / 2;
  b.add(G.box, 0xe8e8ec, { x, y: 0.45, z: zc }, {}, { x: 0.96, y: 0.9, z: z1 - z0 });
  b.add(G.box, 0x3a3a42, { x, y: 0.92, z: zc }, {}, { x: 1, y: 0.05, z: z1 - z0 + 0.04 });
  b.add(G.box, 0xb8c4cc, { x: x + 0.05, y: 0.93, z: zc }, {}, { x: 0.6, y: 0.03, z: 0.7 });
  b.add(G.cyl, 0xc8ccd4, { x: x - 0.3, y: 1.1, z: zc }, {}, { x: 0.03, y: 0.35, z: 0.03 });
  b.add(G.box, 0xc8ccd4, { x: x - 0.18, y: 1.27, z: zc }, {}, { x: 0.25, y: 0.04, z: 0.04 });
  // A big pot of soil with a sprout in it, and a watering can.
  b.add(G.cyl, 0xb8603a, { x, y: 1.1, z: z0 + 0.4 }, {}, { x: 0.28, y: 0.32, z: 0.28 });
  b.add(G.cyl, 0x5a3a22, { x, y: 1.26, z: z0 + 0.4 }, {}, { x: 0.25, y: 0.02, z: 0.25 });
  b.add(G.ball, 0x5aae4a, { x, y: 1.36, z: z0 + 0.4 }, {}, { x: 0.08, y: 0.1, z: 0.06 });
  b.add(G.cyl, 0x2aa8a8, { x, y: 1.06, z: z1 - 0.4 }, {}, { x: 0.14, y: 0.24, z: 0.14 });
  b.add(G.cyl, 0x2aa8a8, { x: x + 0.18, y: 1.14, z: z1 - 0.4 }, { z: -1 }, { x: 0.025, y: 0.3, z: 0.025 });
}

/** Lockers along the corridor walls, in each part's colour, wherever the wall runs straight; a notice board every so often. */
function lockers(b: Batch, floor: Floor): void {
  const open = { ...floor, opened: 3 };
  const nearDoor = (i: number, j: number): boolean => LOCKED.some((d) => d.cells.some((c) => Math.abs(c.x - i) + Math.abs(c.z - j) < 3));
  for (let j = RING.z0; j <= RING.z1; j++) {
    for (let i = RING.x0; i <= RING.x1; i++) {
      if (!inCorridor(i + 0.5, j + 0.5) || !walkable(open, i, j) || nearDoor(i, j)) continue;
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        if (cellAt(floor, i + dx, j + dz) !== "#") continue;
        // A straight run: the cells either side along the wall are corridor too, and walled on the same side.
        const px = dz;
        const pz = dx;
        const straight = [-1, 1].every((s) => inCorridor(i + px * s + 0.5, j + pz * s + 0.5) && walkable(open, i + px * s, j + pz * s) && cellAt(floor, i + px * s + dx, j + pz * s + dz) === "#");
        if (!straight) continue;
        b.setFrame(i + 0.5 + dx * 0.5, j + 0.5 + dz * 0.5, Math.atan2(-dx, -dz));
        if ((i * 3 + j * 5) % 11 === 4) {
          b.add(G.box, 0xb8875a, { x: 0, y: 1.7, z: 0.02 }, {}, { x: 1, y: 1, z: 0.04 });
          for (let k = 0; k < 2; k++) b.add(G.box, POSTERS[(i + j + k) % POSTERS.length]!, { x: -0.2 + k * 0.4, y: 1.75 - (k % 2) * 0.2, z: 0.045 }, {}, { x: 0.3, y: 0.4, z: 0.01 });
        } else {
          const colour = LOCKERS[partAt(i + 0.5, j + 0.5)]!;
          for (const half of [-0.25, 0.25]) {
            b.add(G.box, colour, { x: half, y: 0.95, z: 0.12 }, {}, { x: 0.46, y: 1.8, z: 0.24 });
            b.add(G.box, 0x2a2a30, { x: half + 0.12, y: 1.0, z: 0.245 }, {}, { x: 0.04, y: 0.12, z: 0.01 });
            for (let v = 0; v < 3; v++) b.add(G.box, 0x2a2a30, { x: half, y: 1.6 + v * 0.06, z: 0.245 }, {}, { x: 0.24, y: 0.02, z: 0.01 });
          }
        }
        b.setFrame();
      }
    }
  }
}

/** Glass doors back out to the playground. */
function entrance(b: Batch, glow: Batch): void {
  const c = centreOf(FRONT_DOOR);
  const half = FRONT_DOOR.length / 2;
  const z = c.z;
  for (const x of [c.x - half, c.x, c.x + half]) b.add(G.box, C.frame, { x, y: 1.4, z }, {}, { x: 0.12, y: 2.8, z: 0.12 });
  b.add(G.box, C.frame, { x: c.x, y: 2.8, z }, {}, { x: half * 2 + 0.1, y: 0.12, z: 0.12 });
  b.add(G.box, C.wall, { x: c.x, y: (2.86 + CEILING) / 2, z }, {}, { x: half * 2, y: CEILING - 2.86, z: 1 });
  for (const s of [-1, 1]) {
    glow.add(G.box, 0xcfeefc, { x: c.x + (s * half) / 2, y: 1.4, z }, {}, { x: half - 0.1, y: 2.7, z: 0.04 });
    b.add(G.box, C.brass, { x: c.x + s * 0.25, y: 1.1, z: z - 0.06 }, {}, { x: 0.05, y: 0.4, z: 0.05 });
  }
  b.add(G.box, 0x6a4a3a, { x: c.x, y: 0.01, z: c.z - 1.4 }, {}, { x: half * 2 - 0.4, y: 0.02, z: 1.4 });
}

/**
 * The cafeteria: red and cream tiles, long tables with benches, a serving
 * counter with a sneeze guard, and the chef's kitchen behind it. Its doorway
 * has a pair of swing doors, propped open.
 */
function cafeteria(b: Batch, glow: Batch): void {
  // Tables, each a long top on legs, with a bench either side.
  for (const z of new Set(TABLES.map((t) => t.z))) {
    const row = TABLES.filter((t) => t.z === z);
    const x0 = Math.min(...row.map((t) => t.x));
    const x1 = Math.max(...row.map((t) => t.x)) + 1;
    const cx = (x0 + x1) / 2;
    const len = x1 - x0;
    b.add(G.box, 0xf2f0ea, { x: cx, y: 0.72, z: z + 0.5 }, {}, { x: len, y: 0.06, z: 0.9 });
    for (const lx of [x0 + 0.3, x1 - 0.3]) b.add(G.box, C.steel, { x: lx, y: 0.36, z: z + 0.5 }, {}, { x: 0.08, y: 0.72, z: 0.7 });
    for (const side of [-1, 1]) {
      b.add(G.box, PART_COLOURS[3]!, { x: cx, y: 0.42, z: z + 0.5 + side * 0.75 }, {}, { x: len - 0.2, y: 0.06, z: 0.3 });
      for (const lx of [x0 + 0.4, x1 - 0.4]) b.add(G.box, C.steel, { x: lx, y: 0.2, z: z + 0.5 + side * 0.75 }, {}, { x: 0.06, y: 0.4, z: 0.06 });
    }
    // Trays and cups left at lunch.
    for (let k = 0; k < len - 1; k += 2) {
      b.add(G.box, [0xd8382c, 0x2f6fb5, 0xf2c230, 0x3f9a3a][(k + z) % 4]!, { x: x0 + 0.8 + k, y: 0.76, z: z + 0.5 + ((k / 2) % 2 ? 0.2 : -0.2) }, {}, { x: 0.5, y: 0.02, z: 0.36 });
    }
  }

  // The serving counter, steel-fronted, with a glass guard and trays of lunch.
  const cz = COUNTER[0]!.z + 0.5;
  const cx0 = Math.min(...COUNTER.map((c) => c.x));
  const cx1 = Math.max(...COUNTER.map((c) => c.x)) + 1;
  const ccx = (cx0 + cx1) / 2;
  const clen = cx1 - cx0;
  b.add(G.box, C.chrome, { x: ccx, y: 0.45, z: cz }, {}, { x: clen, y: 0.9, z: 0.96 });
  b.add(G.box, 0x9aa0aa, { x: ccx, y: 0.93, z: cz }, {}, { x: clen + 0.04, y: 0.06, z: 1 });
  glow.add(G.box, 0xd8eef8, { x: ccx, y: 1.3, z: cz - 0.25 }, { x: -0.25 }, { x: clen - 0.2, y: 0.5, z: 0.02 });
  const foods = [0xe8c040, 0x7ab84a, 0xd86a3a, 0xf4e8c8, 0x8a5a32];
  for (let k = 0; k < clen - 1; k++) {
    b.add(G.box, 0xe0e4ea, { x: cx0 + 1 + k, y: 0.98, z: cz + 0.1 }, {}, { x: 0.8, y: 0.06, z: 0.5 });
    b.add(G.box, foods[k % foods.length]!, { x: cx0 + 1 + k, y: 1.02, z: cz + 0.1 }, {}, { x: 0.7, y: 0.04, z: 0.4 });
  }

  // The kitchen: a range along the back wall, with pots on, and a worktop in the middle.
  const sz = STOVE[0]!.z + 0.5;
  const sx0 = Math.min(...STOVE.map((c) => c.x));
  const sx1 = Math.max(...STOVE.map((c) => c.x)) + 1;
  b.add(G.box, 0x4a4e56, { x: (sx0 + sx1) / 2, y: 0.45, z: sz }, {}, { x: sx1 - sx0, y: 0.9, z: 0.96 });
  b.add(G.box, 0x2a2c32, { x: (sx0 + sx1) / 2, y: 0.92, z: sz }, {}, { x: sx1 - sx0, y: 0.04, z: 0.96 });
  b.add(G.box, C.chrome, { x: (sx0 + sx1) / 2, y: 2.6, z: sz + 0.1 }, {}, { x: sx1 - sx0, y: 0.5, z: 0.8 });
  for (let x = sx0 + 1; x < sx1; x += 2) {
    glow.add(G.cyl, 0xff6a2a, { x, y: 0.95, z: sz }, {}, { x: 0.28, y: 0.01, z: 0.28 });
    b.add(G.cyl, C.chrome, { x, y: 1.15, z: sz }, {}, { x: 0.3, y: 0.4, z: 0.3 });
    b.add(G.cyl, 0xf4e8a0, { x, y: 1.36, z: sz }, {}, { x: 0.27, y: 0.02, z: 0.27 });
  }
  const wz = WORKTOP[0]!.z + 0.5;
  const wx0 = Math.min(...WORKTOP.map((c) => c.x));
  const wx1 = Math.max(...WORKTOP.map((c) => c.x)) + 1;
  b.add(G.box, C.chrome, { x: (wx0 + wx1) / 2, y: 0.45, z: wz }, {}, { x: wx1 - wx0, y: 0.9, z: 0.96 });
  b.add(G.box, 0xd8b888, { x: (wx0 + wx1) / 2, y: 0.93, z: wz }, {}, { x: wx1 - wx0, y: 0.06, z: 0.96 });
  // Pans hanging on the kitchen wall.
  for (let k = 0; k < 4; k++) {
    b.add(G.cyl, 0x3a3a42, { x: CAFE.x0 + 0.06, y: 2 - (k % 2) * 0.15, z: 56.5 + k * 0.9 }, { z: Math.PI / 2 }, { x: 0.25, y: 0.04, z: 0.25 });
  }

  // Swing doors, propped open flat against the wall inside.
  const dc = centreOf(CAFE.door);
  const paint = PART_COLOURS[3]!;
  for (const s of [-1, 1]) {
    b.add(G.box, paint, { x: dc.x + 0.06, y: 1.25, z: dc.z + s * 0.94 }, {}, { x: 1.06, y: 2.5, z: 0.12 });
    b.add(G.box, paint, { x: CAFE.x1 + 0.94, y: 1.3, z: dc.z + s * 1.45 }, {}, { x: 0.06, y: 1.9, z: 0.9 });
    glow.add(G.cyl, 0xcfe6f2, { x: CAFE.x1 + 0.9, y: 1.75, z: dc.z + s * 1.45 }, { z: Math.PI / 2 }, { x: 0.18, y: 0.02, z: 0.18 });
  }
  b.add(G.box, paint, { x: dc.x, y: 2.56, z: dc.z }, {}, { x: 1.06, y: 0.12, z: 2 });
  b.add(G.box, C.wall, { x: dc.x, y: (2.62 + CEILING) / 2, z: dc.z }, {}, { x: 1, y: CEILING - 2.62, z: 2 });

  // Big windows along the outside wall.
  for (let z = CAFE.z0 + 2; z < COUNTER[0]!.z - 1; z += 3) {
    b.add(G.box, C.trim, { x: CAFE.x0 + 0.02, y: 1.95, z }, {}, { x: 0.04, y: 1.7, z: 2 });
    glow.add(G.box, 0xbfe4f8, { x: CAFE.x0 + 0.045, y: 1.95, z }, {}, { x: 0.02, y: 1.5, z: 1.8 });
  }
}

/** The chef's tray of cookies, on the worktop. */
function cookieTray(root: THREE.Group): THREE.Object3D[] {
  const tray = new THREE.Mesh(G.box, new THREE.MeshToonMaterial({ color: 0x9aa0aa }));
  tray.scale.set(0.8, 0.03, 0.5);
  tray.position.set(COOKIES.x, 0.975, COOKIES.z + 0.5);
  root.add(tray);
  const dough = new THREE.MeshToonMaterial({ color: 0xd89a4a });
  const chip = new THREE.MeshToonMaterial({ color: 0x3a2214 });
  const out: THREE.Object3D[] = [];
  for (let k = 0; k < 6; k++) {
    const c = new THREE.Group();
    const disc = new THREE.Mesh(G.cyl, dough);
    disc.scale.set(0.1, 0.025, 0.1);
    c.add(disc);
    for (let d = 0; d < 3; d++) {
      const bit = new THREE.Mesh(G.box, chip);
      bit.scale.setScalar(0.025);
      bit.position.set(Math.cos(d * 2.1 + k) * 0.05, 0.015, Math.sin(d * 2.1 + k) * 0.05);
      c.add(bit);
    }
    c.position.set(COOKIES.x - 0.25 + (k % 3) * 0.25, 1.005, COOKIES.z + 0.38 + Math.floor(k / 3) * 0.24);
    root.add(c);
    out.push(c);
  }
  return out;
}

/** A double door across the corridor, painted in its part's colour, with a padlock until it's unlocked. */
function lockedDoor(d: LockedDoor, colour: number): { root: THREE.Group; leaves: [Leaf, Leaf]; padlock: THREE.Object3D } {
  const root = new THREE.Group();
  const paint = new THREE.MeshToonMaterial({ color: colour });
  const glass = new THREE.MeshBasicMaterial({ color: 0xcfe6f2 });
  const frame = new THREE.MeshToonMaterial({ color: C.trim });
  const brass = new THREE.MeshToonMaterial({ color: C.brass });
  const c = centreOf(d.cells);
  const span = d.cells.length;
  const half = span / 2;
  const alongX = d.axis === "x";
  const lintel = new THREE.Mesh(G.box, frame);
  lintel.scale.set(alongX ? span : 1, CEILING - DOOR_TOP, alongX ? 1 : span);
  lintel.position.set(c.x, (DOOR_TOP + CEILING) / 2, c.z);
  root.add(lintel);
  const leaves: Leaf[] = [];
  for (const end of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(c.x + (alongX ? end * half : 0), 0, c.z + (alongX ? 0 : end * half));
    // The leaf runs along its local +x, from the hinge toward the middle of the doorway.
    const inward = alongX ? { x: -end, z: 0 } : { x: 0, z: -end };
    const leafGroup = new THREE.Group();
    leafGroup.rotation.y = Math.atan2(-inward.z, inward.x);
    const leaf = new THREE.Mesh(G.box, paint);
    leaf.scale.set(half - 0.04, DOOR_TOP - 0.02, 0.12);
    leaf.position.set(half / 2, DOOR_TOP / 2, 0);
    const pane = new THREE.Mesh(G.box, glass);
    pane.scale.set(half * 0.5, 0.9, 0.14);
    pane.position.set(half / 2, 2.0, 0);
    const kick = new THREE.Mesh(G.box, frame);
    kick.scale.set(half - 0.2, 0.3, 0.14);
    kick.position.set(half / 2, 0.2, 0);
    const handle = new THREE.Mesh(G.box, brass);
    handle.scale.set(0.05, 0.4, 0.2);
    handle.position.set(half - 0.25, 1.1, 0);
    leafGroup.add(leaf, pane, kick, handle);
    hinge.add(leafGroup);
    root.add(hinge);
    // Turning +y swings the free edge from `inward` toward (inward rotated): pick the way that heads for the next part.
    const turned = { x: inward.x * Math.cos(0.3) + inward.z * Math.sin(0.3), z: -inward.x * Math.sin(0.3) + inward.z * Math.cos(0.3) };
    const sign = turned.x * d.through.x + turned.z * d.through.z > 0 ? 1 : -1;
    leaves.push({ hinge, sign });
  }
  // A big gold padlock across the handles, on the side you come from.
  const padlock = new THREE.Group();
  const body = new THREE.Mesh(G.box, new THREE.MeshToonMaterial({ color: 0xf2c230 }));
  body.scale.set(0.4, 0.34, 0.12);
  const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 14, Math.PI), new THREE.MeshToonMaterial({ color: 0x9a9aa2 }));
  shackle.position.y = 0.17;
  padlock.add(body, shackle);
  padlock.rotation.y = Math.atan2(d.through.x, d.through.z);
  padlock.position.set(c.x - d.through.x * 0.14, 1.15, c.z - d.through.z * 0.14);
  root.add(padlock);
  return { root, leaves: leaves as [Leaf, Leaf], padlock };
}

/** A painted sign with words on it, facing along `yaw`. */
function sign(title: string, sub: string, colour: number, x: number, y: number, z: number, yaw: number, height = 0.6): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = sub ? 192 : 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = `#${colour.toString(16).padStart(6, "0")}`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#fffaf0";
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = "#fffaf0";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 72px 'Trebuchet MS', sans-serif";
  ctx.fillText(title, 256, sub ? 70 : 66);
  if (sub) {
    ctx.font = "700 44px 'Trebuchet MS', sans-serif";
    ctx.fillText(sub, 256, 140);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry((height * canvas.width) / canvas.height, height), new THREE.MeshBasicMaterial({ map: tex }));
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  return mesh;
}
