import { turnToward, yawTo } from "../gods/bearing";
import { BULLY_HITS } from "./quest";
import { solidAt, type Yard } from "./yard";

/**
 * Dodgeball, and the sand that starts it. A ball only counts while it is live:
 * the first bounce, off the ground or off anything standing, kills it, so a
 * ball that gets past you is safe to pick up.
 */

export const GRAVITY = 16;
export const BALL_R = 0.2;
export const HERO_SPEED = 5.6;
export const BULLY_SPEED = 4.3;
export const THROW_SPEED = 19;
export const BULLY_THROW_SPEED = 15;
export const SAND_SPEED = 10;
/** How near a body has to be to pick a ball up off the ground. */
export const PICKUP = 1;
/** A hero's throw swings round onto the bully when he is roughly in front and in range. */
export const AIM_CONE = 0.7;
export const AIM_RANGE = 32;
/** The bully's telegraph: how long he holds the ball back before it comes. */
export const WIND_UP = 0.9;
export const RECOVER = 0.5;
export const OUCH = 0.7;
/** He throws from between these distances, closing in or backing off to get there. */
export const NEAR = 7;
export const FAR = 15;
/** How far off his aim can be either side, in radians: enough that moving is how you dodge. */
export const SPREAD = 0.09;

export type Who = "hero" | "bully";

export interface Ball {
  id: number;
  kind: "ball" | "sand";
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  held: Who | null;
  /** Thrown and not yet bounced: it can still hit someone. */
  live: boolean;
  thrower: Who | null;
}

export function makeBall(id: number, x: number, z: number, kind: Ball["kind"] = "ball"): Ball {
  return { id, kind, x, y: BALL_R, z, vx: 0, vy: 0, vz: 0, held: null, live: false, thrower: null };
}

/** Resting on the ground and free to pick up. */
export function loose(b: Ball): boolean {
  return b.kind === "ball" && b.held === null && !b.live && b.y < 0.5 && Math.hypot(b.vx, b.vz) < 4;
}

/** The launch that carries a ball from `from` to land on `to` at height `ty`, at `speed` along the ground. */
export function lob(from: { x: number; y: number; z: number }, to: { x: number; z: number }, ty: number, speed: number): { vx: number; vy: number; vz: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.max(0.5, Math.hypot(dx, dz));
  const t = d / speed;
  return { vx: (dx / d) * speed, vy: (ty - from.y) / t + 0.5 * GRAVITY * t, vz: (dz / d) * speed };
}

/** Which way a hero's throw goes: at the bully if he is near enough in front, else straight ahead. */
export function heroAim(hero: { x: number; z: number; yaw: number }, bully: { x: number; z: number } | null): { yaw: number; target: { x: number; z: number } | null } {
  if (bully) {
    const to = yawTo(hero.x, hero.z, bully.x, bully.z);
    const off = Math.abs(Math.atan2(Math.sin(to - hero.yaw), Math.cos(to - hero.yaw)));
    if (off < AIM_CONE && Math.hypot(bully.x - hero.x, bully.z - hero.z) < AIM_RANGE) return { yaw: to, target: bully };
  }
  return { yaw: hero.yaw, target: null };
}

/** Where to throw at a runner so the ball and they arrive together: one step of the chase is close enough over a playground's distances. */
export function lead(from: { x: number; z: number }, target: { x: number; z: number }, vx: number, vz: number, speed: number): { x: number; z: number } {
  const t = Math.hypot(target.x - from.x, target.z - from.z) / speed;
  const ahead = { x: target.x + vx * t, z: target.z + vz * t };
  const t2 = Math.hypot(ahead.x - from.x, ahead.z - from.z) / speed;
  return { x: target.x + vx * t2, z: target.z + vz * t2 };
}

/** Let go of a ball (or a spadeful of sand) from a body standing at `from`. */
export function release(b: Ball, who: Who, from: { x: number; z: number; yaw: number }, target: { x: number; z: number } | null, speed: number, hand = 1.3): void {
  b.held = null;
  b.thrower = who;
  b.live = true;
  b.x = from.x + Math.sin(from.yaw) * 0.5;
  b.z = from.z + Math.cos(from.yaw) * 0.5;
  b.y = hand;
  const aimAt = target ?? { x: b.x + Math.sin(from.yaw) * speed * 0.9, z: b.z + Math.cos(from.yaw) * speed * 0.9 };
  // Aim at the chest, so a ball that is on target is on target for any height of kid.
  const v = lob(b, aimAt, target ? 1 : 0, speed);
  b.vx = v.vx;
  b.vy = v.vy;
  b.vz = v.vz;
}

export interface Body {
  x: number;
  z: number;
  /** How high its feet are: a jump lifts them. */
  y: number;
  r: number;
  height: number;
}

/** Whether a live ball has caught `body`, thrown by somebody else. */
export function hits(b: Ball, body: Body, owner: Who): boolean {
  if (!b.live || b.thrower === owner || b.held) return false;
  const reach = b.kind === "sand" ? 1.1 : BALL_R + body.r;
  if (Math.hypot(b.x - body.x, b.z - body.z) > reach) return false;
  return b.y > body.y - BALL_R && b.y < body.y + body.height + BALL_R;
}

export type ShotEvent = { kind: "hit"; who: Who; ball: Ball } | { kind: "bounce"; ball: Ball } | { kind: "spill"; ball: Ball };

/** Move everything in the air or rolling, and say what it hit. Spent sand is taken out of `balls`. */
export function stepBalls(balls: Ball[], dt: number, yard: Yard, hero: Body, bully: Body | null): ShotEvent[] {
  const events: ShotEvent[] = [];
  for (const b of balls) {
    if (b.held) continue;
    const nx = b.x + b.vx * dt;
    const nz = b.z + b.vz * dt;
    // Off whatever it runs into, losing some of its speed and all of its sting.
    if (solidAt(yard, nx, nz, BALL_R, b.y)) {
      if (solidAt(yard, nx, b.z, BALL_R, b.y)) b.vx = -b.vx * 0.55;
      if (solidAt(yard, b.x, nz, BALL_R, b.y)) b.vz = -b.vz * 0.55;
      if (b.live) events.push({ kind: "bounce", ball: b });
      b.live = false;
    } else {
      b.x = nx;
      b.z = nz;
    }
    b.vy -= GRAVITY * dt;
    b.y += b.vy * dt;
    if (b.y <= BALL_R) {
      b.y = BALL_R;
      if (b.kind === "sand") {
        events.push({ kind: "spill", ball: b });
        b.live = false;
        b.vy = 0;
        continue;
      }
      if (b.live) events.push({ kind: "bounce", ball: b });
      b.live = false;
      b.vy = b.vy < -2 ? -b.vy * 0.45 : 0;
      const roll = Math.exp(-2.2 * dt);
      b.vx *= roll;
      b.vz *= roll;
    }
    if (hits(b, hero, "hero")) {
      events.push({ kind: "hit", who: "hero", ball: b });
      deaden(b);
    } else if (bully && hits(b, bully, "bully")) {
      events.push({ kind: "hit", who: "bully", ball: b });
      deaden(b);
    }
  }
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]!;
    if (b.kind === "sand" && !b.live) balls.splice(i, 1);
  }
  return events;
}

/** A ball that hits somebody drops off them, dead, at their feet. */
function deaden(b: Ball): void {
  b.live = false;
  b.vx *= -0.15;
  b.vz *= -0.15;
  b.vy = Math.min(b.vy, 2);
}

// ---------------------------------------------------------------------------
// The bully

export type BullyState = "stomp" | "fetch" | "close" | "aim" | "recover" | "ouch" | "sorry";

export interface Bully {
  x: number;
  z: number;
  yaw: number;
  state: BullyState;
  t: number;
  hits: number;
  ball: Ball | null;
  moving: boolean;
  /** Where he is stomping to while nobody has annoyed him. */
  waypoint: number;
  vx: number;
  vz: number;
}

export function makeBully(x: number, z: number): Bully {
  return { x, z, yaw: 0, state: "stomp", t: 0, hits: 0, ball: null, moving: false, waypoint: 0, vx: 0, vz: 0 };
}

/** The rounds he stomps while nobody has dared annoy him: past the slide, the roundabout and the swings. */
export const STOMP_ROUTE = [
  { x: -30, z: 12 },
  { x: -12, z: 14 },
  { x: -4, z: 30 },
  { x: 10, z: 12 },
  { x: 6, z: -14 },
  { x: -18, z: -10 },
];

function enter(b: Bully, s: BullyState): void {
  b.state = s;
  b.t = 0;
}

export type BullyEvent = { kind: "throw"; ball: Ball } | { kind: "sorry" } | { kind: "pickup"; ball: Ball };

/** Start the fight: whatever he was doing, he goes for a ball. */
export function provoke(b: Bully): void {
  if (b.state === "stomp") enter(b, "fetch");
}

/** He's been hit: a wince, the ball falls, and one more step toward sorry. */
export function strikeBully(b: Bully): BullyEvent[] {
  if (b.state === "sorry" || b.state === "stomp") return [];
  b.hits += 1;
  if (b.ball) {
    b.ball.held = null;
    b.ball.x = b.x;
    b.ball.z = b.z;
    b.ball.y = BALL_R;
    b.ball = null;
  }
  if (b.hits >= BULLY_HITS) {
    enter(b, "sorry");
    return [{ kind: "sorry" }];
  }
  enter(b, "ouch");
  return [];
}

export function updateBully(b: Bully, dt: number, hero: { x: number; z: number; vx: number; vz: number; alive: boolean }, balls: Ball[], rand: () => number): BullyEvent[] {
  b.t += dt;
  b.moving = false;
  const step = (tx: number, tz: number, speed: number): void => {
    b.yaw = turnToward(b.yaw, yawTo(b.x, b.z, tx, tz), 8 * dt);
    b.x += Math.sin(b.yaw) * speed * dt;
    b.z += Math.cos(b.yaw) * speed * dt;
    b.moving = true;
  };
  const toHero = Math.hypot(hero.x - b.x, hero.z - b.z);
  const events: BullyEvent[] = [];
  switch (b.state) {
    case "stomp": {
      const w = STOMP_ROUTE[b.waypoint % STOMP_ROUTE.length]!;
      if (Math.hypot(w.x - b.x, w.z - b.z) < 1) b.waypoint += 1;
      else step(w.x, w.z, BULLY_SPEED * 0.4);
      break;
    }
    case "fetch": {
      const free = balls.filter(loose);
      if (free.length === 0) {
        // Nothing to throw: keep out of reach until something rolls free.
        if (toHero < FAR) step(b.x * 2 - hero.x, b.z * 2 - hero.z, BULLY_SPEED);
        break;
      }
      // The nearest ball the hero is not nearer to, or failing that the nearest at all.
      const scored = free.map((ball) => ({ ball, mine: Math.hypot(ball.x - b.x, ball.z - b.z), theirs: Math.hypot(ball.x - hero.x, ball.z - hero.z) }));
      const ours = scored.filter((s) => s.mine <= s.theirs);
      const pick = (ours.length > 0 ? ours : scored).sort((a, c) => a.mine - c.mine)[0]!;
      if (pick.mine < PICKUP) {
        b.ball = pick.ball;
        pick.ball.held = "bully";
        events.push({ kind: "pickup", ball: pick.ball });
        enter(b, "close");
      } else {
        step(pick.ball.x, pick.ball.z, BULLY_SPEED);
      }
      break;
    }
    case "close":
      if (!hero.alive) break;
      if (toHero > FAR) step(hero.x, hero.z, BULLY_SPEED);
      else if (toHero < NEAR) step(b.x * 2 - hero.x, b.z * 2 - hero.z, BULLY_SPEED * 0.8);
      else enter(b, "aim");
      break;
    case "aim":
      b.yaw = turnToward(b.yaw, yawTo(b.x, b.z, hero.x, hero.z), 6 * dt);
      if (b.t >= WIND_UP && b.ball) {
        // He leads a running target by half its run, give or take.
        const flight = toHero / BULLY_THROW_SPEED;
        const ax = hero.x + hero.vx * flight * 0.5;
        const az = hero.z + hero.vz * flight * 0.5;
        const miss = (rand() * 2 - 1) * SPREAD;
        const yaw = yawTo(b.x, b.z, ax, az) + miss;
        const d = Math.hypot(ax - b.x, az - b.z);
        const ball = b.ball;
        b.ball = null;
        release(ball, "bully", { x: b.x, z: b.z, yaw }, { x: b.x + Math.sin(yaw) * d, z: b.z + Math.cos(yaw) * d }, BULLY_THROW_SPEED, 1.6);
        events.push({ kind: "throw", ball });
        enter(b, "recover");
      }
      break;
    case "recover":
      if (b.t >= RECOVER) enter(b, "fetch");
      break;
    case "ouch":
      if (b.t >= OUCH) enter(b, b.ball ? "close" : "fetch");
      break;
    case "sorry":
      if (hero.alive) b.yaw = turnToward(b.yaw, yawTo(b.x, b.z, hero.x, hero.z), 3 * dt);
      break;
  }
  return events;
}

/** The hero's pick-up: the nearest loose ball in reach, if their hands are free. */
export function ballInReach(hero: { x: number; z: number }, balls: readonly Ball[]): Ball | null {
  let best: Ball | null = null;
  let bestD = PICKUP;
  for (const b of balls) {
    if (!loose(b)) continue;
    const d = Math.hypot(b.x - hero.x, b.z - hero.z);
    if (d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}
