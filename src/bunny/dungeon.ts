import { turnToward } from "../gods/bearing";
import { pushOut, type Circle, type Rect } from "../army/missions";

/**
 * The dungeon a caught bunny has to find its way out of: a row of rooms from
 * the cell to the way-out hole in the last one. Each room between has a gate
 * on its far side, opened by its lever or by carrying its key to it, and from
 * later levels rats run across the rooms; touching one sends you back to the
 * room's door. More rooms and more rats as the levels go on, never many.
 *
 * Its coordinates are its own, centred on the origin, so `pushOut` keeps the
 * bunny inside it; the screen draws it wherever it likes.
 */

export const ROOM_W = 12;
export const ROOM_D = 10;
export const DOORWAY = 2.4;
export const GATE_H = 2.5;
/** A key opens its gate when carried this close to it. */
export const KEY_REACH = 2.4;
export const RAT_R = 0.35;

export type Opener = "lever" | "key";

export interface Rat {
  x: number;
  z: number;
  /** Which way it runs, +1 or -1 along z, between the room's walls. */
  dir: number;
  speed: number;
}

export interface Room {
  /** The middle of the room. */
  x: number;
  /** What opens the gate on its far side, or null for the cell and the last room. */
  opener: Opener | null;
  /** Where the lever or key is. */
  item: { x: number; z: number } | null;
  /** The lever is pulled, or the key picked up. */
  got: boolean;
  gate: Rect | null;
  rats: Rat[];
}

export interface Dungeon {
  halfW: number;
  halfL: number;
  circles: Circle[];
  rects: Rect[];
  rooms: Room[];
  x: number;
  z: number;
  yaw: number;
  moving: boolean;
  exit: { x: number; z: number };
}

export type DungeonEvent = { type: "lever"; room: number } | { type: "key"; room: number } | { type: "gate"; room: number } | { type: "squeak"; room: number } | { type: "out" };

/** Rooms with a challenge in them: one on the first level, one more every eight levels, never more than five. */
export function challengeRooms(n: number): number {
  return Math.min(5, 1 + Math.floor(n / 8));
}

/** Rats in a challenge room: none at first, then one, never more than three. */
export function ratsIn(n: number, room: number): number {
  return Math.min(3, Math.floor((n + room * 3) / 10));
}

/** How fast rats run: always far slower than a bunny hops. */
export function ratSpeed(n: number): number {
  return Math.min(3.2, 1.8 + n * 0.03);
}

export function makeDungeon(n: number): Dungeon {
  const count = challengeRooms(n);
  const total = count + 2;
  const halfW = (total * ROOM_W) / 2;
  const halfL = ROOM_D / 2;
  const rects: Rect[] = [];
  const rooms: Room[] = [];
  const side = (ROOM_D - DOORWAY) / 2;
  for (let i = 0; i < total; i++) {
    const x = -halfW + ROOM_W * (i + 0.5);
    const wallX = x + ROOM_W / 2;
    if (i < total - 1) for (const s of [-1, 1]) rects.push({ x: wallX, z: s * (DOORWAY / 2 + side / 2), w: 0.5, d: side, h: 3, kind: "wall" });
    const challenge = i > 0 && i < total - 1;
    const opener: Opener | null = challenge ? ((i + n) % 2 === 0 ? "lever" : "key") : null;
    const gate: Rect | null = challenge ? { x: wallX, z: 0, w: 0.3, d: DOORWAY, h: GATE_H, kind: "wall" } : null;
    if (gate) rects.push(gate);
    const corner = i % 2 === 0 ? 1 : -1;
    const item = opener === "lever" ? { x: x + ROOM_W / 2 - 1.6, z: corner * (halfL - 1) } : opener === "key" ? { x: x - ROOM_W / 2 + 2, z: corner * (halfL - 1.2) } : null;
    const rats: Rat[] = [];
    if (challenge) {
      const k = ratsIn(n, i);
      for (let r = 0; r < k; r++) rats.push({ x: x - ROOM_W / 2 + (ROOM_W * (r + 1)) / (k + 1), z: (r % 2 ? 1 : -1) * (halfL - 1.5), dir: r % 2 ? -1 : 1, speed: ratSpeed(n) });
    }
    rooms.push({ x, opener, item, got: false, gate, rats });
  }
  // A few crates in the rooms with something in them, to go round.
  const circles: Circle[] = [];
  for (const r of rooms.slice(1, -1)) circles.push({ x: r.x - 1, z: 0.8, r: 0.6, h: 1, kind: "rock" });
  const first = rooms[0]!;
  const last = rooms[total - 1]!;
  return { halfW, halfL, circles, rects, rooms, x: first.x - 2, z: 0, yaw: Math.PI / 2, moving: false, exit: { x: last.x + 2, z: 0 } };
}

/** Which room the bunny is in. */
export function roomAt(d: Dungeon, x = d.x): number {
  return Math.max(0, Math.min(d.rooms.length - 1, Math.floor((x + d.halfW) / ROOM_W)));
}

/** What the action button does in the dungeon here. */
export function dungeonOffer(d: Dungeon, reach: number): "lever" | "out" | null {
  const room = d.rooms[roomAt(d)]!;
  if (room.opener === "lever" && !room.got && room.item && Math.hypot(room.item.x - d.x, room.item.z - d.z) < reach) return "lever";
  if (Math.hypot(d.exit.x - d.x, d.exit.z - d.z) < reach + 0.4) return "out";
  return null;
}

export function stepDungeon(d: Dungeon, dt: number, move: { x: number; z: number }, act: boolean, speed: number, reach: number): DungeonEvent[] {
  const events: DungeonEvent[] = [];
  const len = Math.hypot(move.x, move.z);
  d.moving = len > 0.1;
  if (d.moving) {
    const p = pushOut(d, d.x + move.x * speed * dt, d.z + move.z * speed * dt, 0.35);
    d.x = p.x;
    d.z = p.z;
    d.yaw = turnToward(d.yaw, Math.atan2(move.x, move.z), 14 * dt);
  }
  const i = roomAt(d);
  const room = d.rooms[i]!;

  if (act) {
    const what = dungeonOffer(d, reach);
    if (what === "lever") {
      room.got = true;
      events.push({ type: "lever", room: i });
      open(room, i, events);
    } else if (what === "out") events.push({ type: "out" });
  }
  if (room.opener === "key" && !room.got && room.item && Math.hypot(room.item.x - d.x, room.item.z - d.z) < reach) {
    room.got = true;
    events.push({ type: "key", room: i });
  }
  if (room.opener === "key" && room.got && room.gate && room.gate.h > 0 && Math.hypot(room.gate.x - d.x, room.gate.z - d.z) < KEY_REACH) open(room, i, events);

  for (const r of d.rooms) {
    for (const rat of r.rats) {
      rat.z += rat.dir * rat.speed * dt;
      const edge = d.halfL - 0.6;
      if (Math.abs(rat.z) > edge) {
        rat.z = Math.sign(rat.z) * edge;
        rat.dir = -rat.dir;
      }
    }
  }
  if (room.rats.some((rat) => Math.hypot(rat.x - d.x, rat.z - d.z) < RAT_R + 0.35)) {
    // Back to the door you came in by.
    d.x = room.x - ROOM_W / 2 + 1;
    d.z = 0;
    d.yaw = Math.PI / 2;
    events.push({ type: "squeak", room: i });
  }
  return events;
}

function open(room: Room, i: number, events: DungeonEvent[]): void {
  if (!room.gate || room.gate.h <= 0) return;
  room.gate.h = 0;
  events.push({ type: "gate", room: i });
}

/** A line for the screen saying what to do in the room the bunny is in. */
export function roomHint(d: Dungeon): string {
  const i = roomAt(d);
  const room = d.rooms[i]!;
  const rats = room.rats.length ? " Don't touch the rats! 🐀" : "";
  if (i === 0) return "You're in the dungeon! Find the way-out hole at the far end ➡️";
  if (i === d.rooms.length - 1) return "There's the way-out hole! Dive in! 🕳️";
  if (room.gate && room.gate.h <= 0) return `Room ${i}: the gate is open — keep going ➡️`;
  if (room.opener === "lever") return `Room ${i}: pull the lever to open the gate.${rats}`;
  return room.got ? `Room ${i}: take the key to the gate.${rats}` : `Room ${i}: find the key 🔑.${rats}`;
}
