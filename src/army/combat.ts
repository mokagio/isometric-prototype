import { wrap, yawTo } from "../gods/bearing";
import { clearShot, solidAt, type Layout } from "./missions";

export type Team = "blue" | "red";

/** Anything a bullet can hit: a cylinder standing at `y`. */
export interface Target {
  id: number;
  team: Team;
  x: number;
  z: number;
  y: number;
  r: number;
  h: number;
}

export interface Bullet {
  team: Team;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  /** Blast radius on landing: a shell or a bomb hurts everything near where it lands. */
  splash: number;
  /** Bombs fall; bullets and shells fly straight. */
  falls: boolean;
  life: number;
  /** Who fired it, so nobody is hit by their own shot leaving the barrel. */
  from: number;
  /** Seconds it sets whoever it hits on fire for. */
  burn: number;
}

export const GRAVITY = 18;
export const BULLET_SPEED = 70;

export function fire(
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  opts: { team: Team; id: number; speed?: number; damage?: number; spread?: number; splash?: number },
  rnd: () => number,
): Bullet {
  const speed = opts.speed ?? BULLET_SPEED;
  const spread = opts.spread ?? 0;
  const yaw = Math.atan2(to.x - from.x, to.z - from.z) + (rnd() * 2 - 1) * spread;
  const flat = Math.hypot(to.x - from.x, to.z - from.z);
  const pitch = Math.atan2(to.y - from.y, flat) + (rnd() * 2 - 1) * spread * 0.5;
  return {
    team: opts.team,
    x: from.x,
    y: from.y,
    z: from.z,
    vx: Math.sin(yaw) * Math.cos(pitch) * speed,
    vy: Math.sin(pitch) * speed,
    vz: Math.cos(yaw) * Math.cos(pitch) * speed,
    damage: opts.damage ?? 1,
    splash: opts.splash ?? 0,
    falls: false,
    life: 1.2,
    from: opts.id,
    burn: 0,
  };
}

/** A bomb let go from a moving plane keeps the plane's speed and falls. */
export function drop(from: { x: number; y: number; z: number; vx: number; vz: number }, team: Team, id: number): Bullet {
  return { team, x: from.x, y: from.y - 0.8, z: from.z, vx: from.vx, vy: 0, vz: from.vz, damage: 4, splash: 6, falls: true, life: 6, from: id, burn: 0 };
}

export interface Impact {
  bullet: Bullet;
  /** What it struck directly, or null for the ground or a wall. */
  hit: Target | null;
  x: number;
  y: number;
  z: number;
}

/** Fly every bullet on, in short steps so nothing thin is skipped, and say where each one stopped. */
export function stepBullets(bullets: Bullet[], dt: number, layout: Pick<Layout, "circles" | "rects">, targets: Target[]): Impact[] {
  const out: Impact[] = [];
  for (const b of bullets) {
    b.life -= dt;
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    const steps = Math.max(1, Math.ceil((speed * dt) / 0.35));
    const h = dt / steps;
    let done: Impact | null = null;
    for (let i = 0; i < steps && !done; i++) {
      if (b.falls) b.vy -= GRAVITY * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
      for (const t of targets) {
        if (t.team === b.team || t.id === b.from) continue;
        if (b.y < t.y || b.y > t.y + t.h) continue;
        if (Math.hypot(b.x - t.x, b.z - t.z) < t.r) {
          done = { bullet: b, hit: t, x: b.x, y: b.y, z: b.z };
          break;
        }
      }
      if (!done && (b.y <= 0 || solidAt(layout, b.x, b.z, b.y))) done = { bullet: b, hit: null, x: b.x, y: Math.max(0, b.y), z: b.z };
    }
    if (done) {
      out.push(done);
      b.life = 0;
    }
  }
  for (let i = bullets.length - 1; i >= 0; i--) if (bullets[i]!.life <= 0) bullets.splice(i, 1);
  return out;
}

/** Everyone of the other team inside a blast, with the damage each takes: full at the middle, half at the edge. */
export function blast(impact: Impact, targets: Target[]): Array<{ target: Target; damage: number }> {
  const b = impact.bullet;
  if (b.splash <= 0) return impact.hit ? [{ target: impact.hit, damage: b.damage }] : [];
  const out: Array<{ target: Target; damage: number }> = [];
  for (const t of targets) {
    if (t.team === b.team) continue;
    const d = Math.hypot(t.x - impact.x, t.z - impact.z, Math.max(0, t.y - impact.y));
    if (d > b.splash) continue;
    out.push({ target: t, damage: Math.max(1, Math.round(b.damage * (1 - (d / b.splash) * 0.5))) });
  }
  return out;
}

/**
 * The nearest enemy in front of `from` that a shot could reach: within `range`,
 * within `arc` (total) of `yaw`, and with nothing solid in between. Auto-aim, for a thumb.
 */
export function pickTarget<T extends Target>(
  from: { x: number; z: number; y?: number },
  yaw: number,
  arc: number,
  range: number,
  candidates: T[],
  layout: Pick<Layout, "circles" | "rects">,
): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const c of candidates) {
    const d = Math.hypot(c.x - from.x, c.z - from.z);
    if (d > range || d >= bestD) continue;
    if (Math.abs(wrap(yawTo(from.x, from.z, c.x, c.z) - yaw)) > arc / 2) continue;
    if (c.y < 3 && !clearShot(layout, from.x, from.z, c.x, c.z, 1.3, (from.y ?? 0) + 1.3)) continue;
    best = c;
    bestD = d;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Squads

/** Where the `slot`th soldier walks behind a leader: in pairs, a couple of metres apart. */
export function formation(leader: { x: number; z: number; yaw: number }, slot: number): { x: number; z: number } {
  const row = Math.floor(slot / 2) + 1;
  const side = slot % 2 === 0 ? -1 : 1;
  const fx = Math.sin(leader.yaw);
  const fz = Math.cos(leader.yaw);
  // Right of a +z heading is -x.
  const rx = -fz;
  const rz = fx;
  return { x: leader.x - fx * row * 2.2 + rx * side * 1.8, z: leader.z - fz * row * 2.2 + rz * side * 1.8 };
}
