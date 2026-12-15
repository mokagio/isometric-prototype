/**
 * The school's ground floor, on a grid of one-metre cells: +x east, +z south.
 * The corridors run round a square, with classrooms off the outside and the
 * middle of it. You come in at the front, on the south side; three locked
 * doors split the square into parts, one just past each of three corners, and
 * a wall closes the square in the fourth, where the last corridor ends at the
 * door to the cafeteria. There is only the one floor.
 *
 * Cell (i, j) spans x i..i+1 and z j..j+1, so its centre is (i + 0.5, j + 0.5).
 */

export type Cell =
  /** Wall. */
  | "#"
  /** Floor: corridor or classroom. */
  | "."
  /** A classroom doorway: floor, but too narrow for the camera. */
  | "o"
  /** A desk, a bench or a counter. */
  | "d"
  /** A locked door across the corridor, numbered 1 to 3. */
  | "1"
  | "2"
  | "3"
  /** The front doors, which lead back out to the playground. */
  | "E";

export const W = 64;
export const H = 64;

/** The square of corridors: everything between the outer and inner edges is corridor floor. */
export const RING = { x0: 12, x1: 51, z0: 12, z1: 51, width: 4 };

export type Axis = "x" | "z";

export interface LockedDoor {
  /** The cells it fills, across the corridor. */
  cells: Array<{ x: number; z: number }>;
  /** Which way the door runs across the corridor. */
  axis: Axis;
  /** Which way you walk through it to the next part, as a unit step. */
  through: { x: number; z: number };
}

/** One just past each of three corners, going round anticlockwise from the front door. */
export const LOCKED: readonly LockedDoor[] = [
  { cells: line("x", 48, 51, 47), axis: "x", through: { x: 0, z: -1 } },
  { cells: line("z", 12, 15, 47), axis: "z", through: { x: -1, z: 0 } },
  { cells: line("x", 12, 15, 16), axis: "x", through: { x: 0, z: 1 } },
];
/** Where the square would close: the wall at the end of the last corridor. */
export const CLOSE = line("x", 12, 15, 47);

function line(axis: Axis, a0: number, a1: number, at: number): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let a = a0; a <= a1; a++) out.push(axis === "x" ? { x: a, z: at } : { x: at, z: a });
  return out;
}

export function centreOf(cells: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number } {
  const xs = cells.map((c) => c.x);
  const zs = cells.map((c) => c.z);
  return { x: (Math.min(...xs) + Math.max(...xs) + 1) / 2, z: (Math.min(...zs) + Math.max(...zs) + 1) / 2 };
}

export interface Room {
  name: string;
  /** Which part of the square it opens off: 0 to 3. */
  part: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** The side its doorway is on, toward the corridor; the board is on the wall across from it. */
  face: "n" | "s" | "e" | "w";
  /** The two cells of its doorway. */
  door: Array<{ x: number; z: number }>;
  /** On the outside of the square, with windows. */
  outer: boolean;
}

function room(name: string, part: number, x0: number, x1: number, z0: number, z1: number, face: Room["face"], outer: boolean): Room {
  const mx = Math.floor((x0 + x1) / 2);
  const mz = Math.floor((z0 + z1) / 2);
  const door =
    face === "n" ? line("x", mx, mx + 1, z0 - 1) : face === "s" ? line("x", mx, mx + 1, z1 + 1) : face === "w" ? line("z", mz, mz + 1, x0 - 1) : line("z", mz, mz + 1, x1 + 1);
  return { name, part, x0, x1, z0, z1, face, door, outer };
}

export const ROOMS: readonly Room[] = [
  // The front: two classrooms either side of the doors, and the science lab across the corridor.
  room("Class 1", 0, 12, 29, 53, 62, "n", true),
  room("Class 2", 0, 34, 51, 53, 62, "n", true),
  room("Science", 0, 21, 42, 37, 46, "s", false),
  // The east side.
  room("Class 3", 1, 53, 62, 17, 30, "w", true),
  room("Class 4", 1, 53, 62, 32, 45, "w", true),
  room("Music", 1, 37, 46, 28, 35, "e", false),
  // The north side.
  room("Class 5", 2, 17, 30, 1, 10, "s", true),
  room("Class 6", 2, 32, 45, 1, 10, "s", true),
  room("Library", 2, 21, 42, 17, 26, "n", false),
  // The west side, where the cafeteria is.
  room("Class 7", 3, 1, 10, 18, 28, "e", true),
  room("Class 8", 3, 1, 10, 30, 39, "e", true),
];

/**
 * The cafeteria, off the end of the last corridor: tables in the dining hall,
 * a serving counter across it, and the chef's kitchen behind, reached round
 * the counter's west end.
 */
export const CAFE: Room = { name: "Cafeteria", part: 3, x0: 1, x1: 10, z0: 41, z1: 61, face: "e", door: line("z", 44, 45, 11), outer: true };
/** The serving counter: the kitchen is everything south of it. */
export const COUNTER = line("x", 3, 10, 54);
/** Long dinner tables, running east to west. */
export const TABLES = [43, 47, 51].flatMap((z) => line("x", 2, 8, z));
/** The stove along the kitchen's back wall. */
export const STOVE = line("x", 2, 9, 61);
/** The worktop in the middle of the kitchen, with the chef's tray of cookies on it. */
export const WORKTOP = line("x", 7, 9, 57);
export const COOKIES = { x: 8.5, z: 56.6 };
/** Where the chef stands stirring, his back to the room. */
export const CHEF_STOVE = { x: 5.5, z: 60.3 };
/** Just outside the cafeteria door, where the chef puts out anyone he catches. */
export const CAFE_OUT = { x: 13.6, z: 45, yaw: 0 };

/** Anywhere in the cafeteria, its doorway included. */
export function inCafe(x: number, z: number): boolean {
  const i = Math.floor(x);
  const j = Math.floor(z);
  if (CAFE.door.some((c) => c.x === i && c.z === j)) return true;
  return i >= CAFE.x0 && i <= CAFE.x1 && j >= CAFE.z0 && j <= CAFE.z1;
}

/** Behind the counter, where only the chef belongs. */
export function inKitchen(x: number, z: number): boolean {
  return inCafe(x, z) && Math.floor(z) > COUNTER[0]!.z;
}

export const SCIENCE = ROOMS.find((r) => r.name === "Science")!;
/** The sink and the pot of soil against the science lab's west wall, where mud is made. */
export const SINK = line("z", 37, 39, SCIENCE.x0);
export const MUD_SPOT = { x: SCIENCE.x0 + 1.7, z: 38.6 };

/** Where you come in: just inside the front doors, the science lab straight ahead. */
export const FRONT_DOOR = line("x", 30, 33, 52);
export const START = { x: 32, z: 50.4, yaw: Math.PI };
/** Where the janitor starts his round. */
export const JANITOR_START = { x: 42, z: 49.5 };
/** Sam, who knows where your homework went, leaning on the lockers along from the front door. */
export const FRIEND_SPOT = { x: 24.5, z: 48.75 };
/** Sam's lost key, on the floor just inside the library, across the school. */
export const KEY_SPOT = { x: 31.5, z: 18.5 };
/** Your locker, with the gold star: on the science lab's wall of the front corridor. */
export const MY_LOCKER = { x: 36.25, z: 48, reach: { x: 36.25, z: 48.9 } };
/** Each part's teacher waits by the inner wall a little before the door she has the key to. */
export const TEACHERS = [
  { x: 45.5, z: 48.9 },
  { x: 48.9, z: 18.5 },
  { x: 18.5, z: 15.1 },
];

/** Desks in rows facing the board, with a gap between pairs; the teacher's desk at the front. */
export function deskCells(r: Room): Array<{ x: number; z: number; teacher: boolean }> {
  const out: Array<{ x: number; z: number; teacher: boolean }> = [];
  // In the room's own terms: `a` runs along the board, `depth` away from it.
  const alongX = r.face === "n" || r.face === "s";
  const a0 = alongX ? r.x0 : r.z0;
  const a1 = alongX ? r.x1 : r.z1;
  const d0 = alongX ? r.z0 : r.x0;
  const d1 = alongX ? r.z1 : r.x1;
  // The board is on the wall across from the door.
  const boardAtStart = r.face === "s" || r.face === "e";
  const cell = (a: number, depth: number, teacher: boolean): void => {
    const d = boardAtStart ? d0 + depth : d1 - depth;
    out.push(alongX ? { x: a, z: d, teacher } : { x: d, z: a, teacher });
  };
  const mid = Math.floor((a0 + a1) / 2);
  cell(mid, 1, true);
  cell(mid + 1, 1, true);
  const w = a1 - a0 + 1;
  const pairs = Math.floor((w + 2) / 4);
  const span = pairs * 4 - 2;
  const start = a0 + Math.floor((w - span) / 2);
  for (let depth = 3; depth <= d1 - d0 - 2; depth += 2) {
    for (let p = 0; p < pairs; p++) {
      cell(start + p * 4, depth, false);
      cell(start + p * 4 + 1, depth, false);
    }
  }
  return out;
}

/** The whole plan, one array per row of cells. */
export function plan(): Cell[][] {
  const g: Cell[][] = Array.from({ length: H }, () => Array.from({ length: W }, (): Cell => "#"));
  const set = (c: { x: number; z: number }, v: Cell): void => {
    g[c.z]![c.x] = v;
  };
  for (let z = RING.z0; z <= RING.z1; z++) {
    for (let x = RING.x0; x <= RING.x1; x++) if (inCorridor(x + 0.5, z + 0.5)) g[z]![x] = ".";
  }
  LOCKED.forEach((d, i) => d.cells.forEach((c) => set(c, String(i + 1) as Cell)));
  for (const c of CLOSE) set(c, "#");
  for (const c of FRONT_DOOR) set(c, "E");
  for (const r of ROOMS) {
    for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) g[z]![x] = ".";
    for (const c of r.door) set(c, "o");
    for (const d of deskCells(r)) set(d, "d");
  }
  for (const c of SINK) set(c, "d");
  for (let z = CAFE.z0; z <= CAFE.z1; z++) for (let x = CAFE.x0; x <= CAFE.x1; x++) g[z]![x] = ".";
  for (const c of CAFE.door) set(c, "o");
  for (const c of [...COUNTER, ...TABLES, ...STOVE, ...WORKTOP]) set(c, "d");
  return g;
}

export interface Floor {
  cells: Cell[][];
  /** How many of the locked doors are open, first to last. */
  opened: number;
}

/** The doors stand open: every part of the square can be walked into from the start. */
export function makeFloor(opened = LOCKED.length): Floor {
  return { cells: plan(), opened };
}

export function cellAt(floor: Floor, i: number, j: number): Cell {
  return floor.cells[j]?.[i] ?? "#";
}

export function walkable(floor: Floor, i: number, j: number): boolean {
  const c = cellAt(floor, i, j);
  if (c === "." || c === "o") return true;
  if (c === "1" || c === "2" || c === "3") return Number(c) <= floor.opened;
  return false;
}

export function inRoom(x: number, z: number): Room | null {
  const i = Math.floor(x);
  const j = Math.floor(z);
  return [...ROOMS, CAFE].find((r) => i >= r.x0 && i <= r.x1 && j >= r.z0 && j <= r.z1) ?? null;
}

/** Whether a point is out in the square of corridors rather than in a classroom. */
export function inCorridor(x: number, z: number): boolean {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const w = RING.width;
  const inner = i >= RING.x0 + w && i <= RING.x1 - w && j >= RING.z0 + w && j <= RING.z1 - w;
  return i >= RING.x0 && i <= RING.x1 && j >= RING.z0 && j <= RING.z1 && !inner;
}

/** Which part of the square a point is in: 0 at the front, then round past each locked door to 3, where the cafeteria is. */
export function partAt(x: number, z: number): number {
  const r = inRoom(x, z);
  if (r) return r.part;
  const i = Math.floor(x);
  const j = Math.floor(z);
  if (j >= 48) return 0;
  if (i >= 48) return 1;
  if (j <= 15) return 2;
  if (i <= 15) return 3;
  return 0;
}

/** Push a body of radius `r` out of every cell it can't stand in. */
export function pushOut(floor: Floor, x: number, z: number, r: number): { x: number; z: number } {
  let px = x;
  let pz = z;
  const i0 = Math.floor(px - r - 1);
  const j0 = Math.floor(pz - r - 1);
  for (let j = j0; j <= j0 + 3; j++) {
    for (let i = i0; i <= i0 + 3; i++) {
      if (walkable(floor, i, j)) continue;
      const cx = Math.min(i + 1, Math.max(i, px));
      const cz = Math.min(j + 1, Math.max(j, pz));
      const dx = px - cx;
      const dz = pz - cz;
      const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-6) {
        px = cx + (dx / d) * r;
        pz = cz + (dz / d) * r;
      } else {
        // Inside the cell: out by the nearest face.
        const out = [
          { d: px - i, x: i - r, z: pz },
          { d: i + 1 - px, x: i + 1 + r, z: pz },
          { d: pz - j, x: px, z: j - r },
          { d: j + 1 - pz, x: px, z: j + 1 + r },
        ].sort((a, b) => a.d - b.d)[0]!;
        px = out.x;
        pz = out.z;
      }
    }
  }
  return { x: px, z: pz };
}

/** Whether a straight walk from one point to another, `r` wide, touches nothing solid. */
export function clearLine(floor: Floor, ax: number, az: number, bx: number, bz: number, r: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / 0.25));
  for (let k = 0; k <= n; k++) {
    const x = ax + ((bx - ax) * k) / n;
    const z = az + ((bz - az) * k) / n;
    for (const [ox, oz] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
      [0, 0],
    ] as const) {
      if (!walkable(floor, Math.floor(x + ox), Math.floor(z + oz))) return false;
    }
  }
  return true;
}

/** Whether one person can see another: near enough, and no wall between. Desks don't hide anyone. */
export function canSee(floor: Floor, ax: number, az: number, bx: number, bz: number, range: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len > range) return false;
  const n = Math.max(1, Math.ceil(len / 0.25));
  for (let k = 0; k <= n; k++) {
    const i = Math.floor(ax + ((bx - ax) * k) / n);
    const j = Math.floor(az + ((bz - az) * k) / n);
    if (!walkable(floor, i, j) && cellAt(floor, i, j) !== "d") return false;
  }
  return true;
}

/** Steps from every cell to the target's, walking round walls and desks; -1 where it can't be reached. */
export function distances(floor: Floor, tx: number, tz: number): Int16Array {
  const out = new Int16Array(W * H).fill(-1);
  const ti = Math.floor(tx);
  const tj = Math.floor(tz);
  if (!walkable(floor, ti, tj)) return out;
  const queue = [ti + tj * W];
  out[queue[0]!] = 0;
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q]!;
    const i = k % W;
    const j = (k - i) / W;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ni = i + di;
      const nj = j + dj;
      const nk = ni + nj * W;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H || out[nk] !== -1 || !walkable(floor, ni, nj)) continue;
      out[nk] = out[k]! + 1;
      queue.push(nk);
    }
  }
  return out;
}

/**
 * Where to head next to get from (x, z) to whoever `field` was measured from:
 * straight at them when nothing is in the way, otherwise the centre of the
 * neighbouring cell that is fewest steps from them. Null when they can't be reached.
 */
export function nextStep(floor: Floor, field: Int16Array, x: number, z: number, tx: number, tz: number, r: number): { x: number; z: number } | null {
  if (clearLine(floor, x, z, tx, tz, r)) return { x: tx, z: tz };
  const i = Math.floor(x);
  const j = Math.floor(z);
  let best: { x: number; z: number } | null = null;
  let bestD = field[i + j * W] ?? -1;
  if (bestD < 0) bestD = 1 << 14;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      // No cutting a corner: a diagonal needs both cells beside it clear.
      if (di && dj && (!walkable(floor, i + di, j) || !walkable(floor, i, j + dj))) continue;
      const d = field[ni + nj * W]!;
      if (d < 0 || d >= bestD) continue;
      bestD = d;
      best = { x: ni + 0.5, z: nj + 0.5 };
    }
  }
  return best;
}

/** Somewhere out in the corridors that can be walked to from (x, z): the next stretch of floor to mop, or to wander to. */
export function corridorSpot(floor: Floor, x: number, z: number, rand: () => number): { x: number; z: number } | null {
  const reach = distances(floor, x, z);
  const spots: Array<{ x: number; z: number }> = [];
  for (let j = RING.z0; j <= RING.z1; j++) {
    for (let i = RING.x0; i <= RING.x1; i++) {
      if (reach[i + j * W]! > 3 && inCorridor(i + 0.5, j + 0.5) && walkable(floor, i + 1, j) && walkable(floor, i - 1, j) && walkable(floor, i, j + 1) && walkable(floor, i, j - 1)) {
        spots.push({ x: i + 0.5, z: j + 0.5 });
      }
    }
  }
  return spots.length ? spots[Math.floor(rand() * spots.length) % spots.length]! : null;
}

/** How many homework pages are hidden in each part before its locked door: ten in all. */
export const PAGES_PER_PART = [4, 3, 3] as const;
export const PAGES = PAGES_PER_PART.reduce((a, b) => a + b, 0);

export interface Page {
  id: number;
  part: number;
  x: number;
  z: number;
}

/**
 * Where the ten pages lie: the same every game, so a save can say which are
 * found. Each part has some out in its corridor and the rest in its
 * classrooms, beside a desk; none needs anything more than walking up to it.
 */
export function pagePlaces(): Page[] {
  let seed = 20261120;
  const rand = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const floor = makeFloor(LOCKED.length);
  const out: Page[] = [];
  const taken = (x: number, z: number): boolean => out.some((p) => Math.hypot(p.x - x, p.z - z) < 6);
  PAGES_PER_PART.forEach((n, part) => {
    const rooms = ROOMS.filter((r) => r.part === part && r.name !== "Science");
    for (let k = 0; k < n; k++) {
      let spot: { x: number; z: number } | null = null;
      for (let tries = 0; tries < 200 && !spot; tries++) {
        let c: { x: number; z: number };
        if (k === 0) {
          // One lies out in the corridor of each part, where it's seen on the way past.
          const i = RING.x0 + Math.floor(rand() * (RING.x1 - RING.x0 + 1));
          const j = RING.z0 + Math.floor(rand() * (RING.z1 - RING.z0 + 1));
          c = { x: i, z: j };
          if (!inCorridor(i + 0.5, j + 0.5) || partAt(i + 0.5, j + 0.5) !== part || cellAt(floor, i, j) !== ".") continue;
        } else {
          const r = rooms[(k - 1) % rooms.length]!;
          const desks = deskCells(r).filter((d) => !d.teacher);
          const d = desks[Math.floor(rand() * desks.length)]!;
          const [dx, dz] = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ][Math.floor(rand() * 4)]!;
          c = { x: d.x + dx!, z: d.z + dz! };
          if (!walkable(floor, c.x, c.z) || inRoom(c.x + 0.5, c.z + 0.5) !== r) continue;
        }
        if (!taken(c.x + 0.5, c.z + 0.5)) spot = { x: c.x + 0.5, z: c.z + 0.5 };
      }
      out.push({ id: out.length, part, ...spot! });
    }
  });
  return out;
}

/** Whether the camera can sit over a cell: anywhere you can walk but a doorway, and over the desks, which are low — but not the kitchen's counter and stove, which aren't. */
export function cameraFits(floor: Floor, x: number, z: number): boolean {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const c = cellAt(floor, i, j);
  if (c === "o" || [...COUNTER, ...STOVE].some((k) => k.x === i && k.z === j)) return false;
  return walkable(floor, i, j) || c === "d";
}
