import * as THREE from "three";
import { Batch } from "../gods/batch";
import { toon } from "../gods/toon";
import { logoTexture } from "./models";
import { BIG_PIT, HALF_L, MAIN_W, PIT, PLAY, ROUNDABOUT, TOWER, WALL_H, WING, type Restaurant } from "./restaurant";

/**
 * The restaurant after dark: checked floor, red and yellow walls in the
 * dining hall, white tiles in the kitchen, the toilets' stalls and the
 * storeroom's cupboard, round tables, a ceiling, and lamps that flicker. The
 * way out is drawn on its own so it can swing open.
 */

export const DARK = 0x07070a;

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  sphere: new THREE.SphereGeometry(1, 12, 10),
};

export interface RestaurantView {
  root: THREE.Group;
  exit: THREE.Group;
  lampBulbs: THREE.MeshBasicMaterial[];
}

export function buildRestaurant(r: Restaurant): RestaurantView {
  const b = new Batch();
  const root = new THREE.Group();
  // The checked floor, in tiles two metres across.
  for (let x = -MAIN_W; x < WING.x1; x += 2) {
    for (let z = -HALF_L; z < HALF_L; z += 2) {
      if (x >= MAIN_W && z < WING.z0) continue;
      const dark = ((x + z) / 2) % 2 === 0;
      b.add(G.box, z < -6 ? (dark ? 0x9a9a9a : 0xd8d8d0) : dark ? 0x2a2a2e : 0xd8d0c0, { x: x + 1, y: -0.05, z: z + 1 }, {}, { x: 2, y: 0.1, z: 2 });
    }
  }
  b.add(G.box, 0x1a1a1e, { x: 0, y: WALL_H + 0.05, z: 0 }, {}, { x: MAIN_W * 2, y: 0.1, z: HALF_L * 2 });
  b.add(G.box, 0x1a1a1e, { x: (WING.x0 + WING.x1) / 2, y: WALL_H + 0.05, z: (WING.z0 + WING.z1) / 2 }, {}, { x: WING.x1 - WING.x0, y: 0.1, z: WING.z1 - WING.z0 });
  // The outside walls: the dining hall in red and yellow halves, the back rooms in white tiles, the play wing in purple and teal.
  const twoTone = (x: number, z: number, w: number, d: number, low: number, high: number): void => {
    b.add(G.box, low, { x, y: WALL_H / 4, z }, {}, { x: w, y: WALL_H / 2, z: d });
    b.add(G.box, high, { x, y: (WALL_H * 3) / 4, z }, {}, { x: w, y: WALL_H / 2, z: d });
  };
  twoTone(-MAIN_W, 4, 0.3, 20, 0x9a2a22, 0xd8a830);
  twoTone(MAIN_W, -3, 0.3, 6, 0x9a2a22, 0xd8a830);
  for (const s of [-1, 1]) b.add(G.box, 0xe8e8e0, { x: s * MAIN_W, y: WALL_H / 2, z: -10 }, {}, { x: 0.3, y: WALL_H, z: 8 });
  b.add(G.box, 0xe8e8e0, { x: 0, y: WALL_H / 2, z: -HALF_L }, {}, { x: MAIN_W * 2, y: WALL_H, z: 0.3 });
  twoTone((WING.x0 + WING.x1) / 2, WING.z0, WING.x1 - WING.x0, 0.3, 0x4a2a6a, 0x2a8a8a);
  twoTone((WING.x0 + WING.x1) / 2, WING.z1, WING.x1 - WING.x0, 0.3, 0x4a2a6a, 0x2a8a8a);
  twoTone(WING.x1, (WING.z0 + WING.z1) / 2, 0.3, WING.z1 - WING.z0, 0x4a2a6a, 0x2a8a8a);
  b.add(G.box, 0x0a1420, { x: 28, y: 1.7, z: WING.z1 - 0.17 }, {}, { x: 10, y: 1.6, z: 0.05 });
  for (const s of [-1, 1]) {
    b.add(G.box, 0x9a2a22, { x: s * 10.75, y: WALL_H / 4, z: HALF_L }, {}, { x: 18.5, y: WALL_H / 2, z: 0.3 });
    b.add(G.box, 0xd8a830, { x: s * 10.75, y: (WALL_H * 3) / 4, z: HALF_L }, {}, { x: 18.5, y: WALL_H / 2, z: 0.3 });
    // Big windows onto the dark car park.
    b.add(G.box, 0x0a1420, { x: s * 9, y: 1.7, z: HALF_L - 0.17 }, {}, { x: 10, y: 1.6, z: 0.05 });
  }
  for (const w of r.rects) {
    const outside = w.h === WALL_H && (Math.abs(w.x) === MAIN_W || (w.z === WING.z0 && w.x > MAIN_W));
    if (w.kind === "wall" && w !== r.exit && !outside) b.add(G.box, 0xe0dcd0, { x: w.x, y: w.h / 2, z: w.z }, {}, { x: w.w, y: w.h, z: w.d });
    if (w.kind === "crate" && w.x === 16.8) {
      // The slide: a ladder up the back and a yellow chute down to the floor.
      b.add(G.box, 0x3a8ad8, { x: w.x + 1.1, y: 0.8, z: w.z }, {}, { x: 0.3, y: 1.6, z: 0.9 });
      b.add(G.box, 0xf2c230, { x: w.x - 0.2, y: 0.85, z: w.z }, { z: -0.55 }, { x: 2.8, y: 0.08, z: 0.9 });
      continue;
    }
    if (w.kind === "crate" && w.x === 23.5) {
      // The playhouse: yellow walls, a red roof, a round window and a doorway.
      b.add(G.box, 0xf2c230, { x: w.x, y: 0.9, z: w.z }, {}, { x: w.w, y: 1.8, z: w.d });
      b.add(G.box, 0xd8382c, { x: w.x, y: 2.05, z: w.z }, { x: 0, z: 0 }, { x: w.w + 0.4, y: 0.4, z: w.d + 0.4 });
      b.add(G.box, 0x2a1a10, { x: w.x, y: 0.6, z: w.z - w.d / 2 - 0.01 }, {}, { x: 0.9, y: 1.2, z: 0.04 });
      b.add(G.cyl, 0x2a6ab8, { x: w.x + 0.9, y: 1.3, z: w.z - w.d / 2 - 0.02 }, { x: Math.PI / 2 }, { x: 0.25, y: 0.04, z: 0.25 });
      continue;
    }
    if (w.kind === "crate" && w.x === 25.5) {
      // The party table, with a paper cloth and balloons tied to it.
      b.add(G.box, 0xf4f0e8, { x: w.x, y: w.h, z: w.z }, {}, { x: w.w + 0.2, y: 0.04, z: w.d + 0.2 });
      for (const sx of [-1.4, 1.4]) for (const sz of [-0.5, 0.5]) b.add(G.cyl, 0x5a5a60, { x: w.x + sx, y: w.h / 2, z: w.z + sz }, {}, { x: 0.05, y: w.h, z: 0.05 });
      for (const [bx, c] of [[-1.5, 0xd8382c], [0, 0x2a6ab8], [1.5, 0xf2c230]] as const) {
        b.add(G.box, 0xd8d8d0, { x: w.x + bx, y: 1.6, z: w.z + 0.6 }, {}, { x: 0.01, y: 1.7, z: 0.01 });
        b.add(G.sphere, c, { x: w.x + bx, y: 2.55, z: w.z + 0.6 }, {}, { x: 0.25, y: 0.3, z: 0.25 });
      }
      continue;
    }
    if (w.kind === "crate") {
      const shelf = w.h > 2;
      b.add(G.box, shelf ? 0x6a5a48 : 0xa8a8a8, { x: w.x, y: w.h / 2, z: w.z }, {}, { x: w.w, y: w.h, z: w.d });
      if (!shelf) b.add(G.box, 0x5a5a60, { x: w.x, y: w.h + 0.03, z: w.z }, {}, { x: w.w + 0.1, y: 0.06, z: w.d + 0.1 });
      else for (const y of [0.6, 1.2, 1.8]) b.add(G.box, 0x3a3028, { x: w.x, y, z: w.z }, {}, { x: w.w + 0.05, y: 0.05, z: w.d });
    }
  }
  // The grill's hot plate and the fryers glowing faintly.
  b.add(G.box, 0x3a1a10, { x: -12, y: 1.02, z: -9.5 }, {}, { x: 3.6, y: 0.04, z: 1.1 });
  for (const x of [-17, -15]) b.add(G.box, 0x5a4a20, { x, y: 1.02, z: -13.2 }, {}, { x: 1.4, y: 0.04, z: 0.8 });
  // Round tables, each with two stools.
  for (const t of r.tables) {
    b.add(G.cyl, 0xe8e4da, { x: t.x, y: 0.78, z: t.z }, {}, { x: t.r, y: 0.06, z: t.r });
    b.add(G.cyl, 0x5a5a60, { x: t.x, y: 0.4, z: t.z }, {}, { x: 0.1, y: 0.78, z: 0.1 });
    for (const s of [-1, 1]) b.add(G.cyl, 0xd8382c, { x: t.x + s * 1.5, y: 0.45, z: t.z }, {}, { x: 0.3, y: 0.08, z: 0.3 });
  }
  // The toilet stalls' doors, half open, and the cupboard's slatted door.
  for (const h of r.hides) {
    if (h.kind === "stall") b.add(G.box, 0x6a8aa8, { x: h.x - 1.2, y: 1.1, z: -10 }, { y: 0.6 }, { x: 1.4, y: 2, z: 0.06 });
    if (h.kind === "cupboard") {
      b.add(G.box, 0x6a5a48, { x: h.x, y: 1.1, z: h.z - 0.9 }, {}, { x: 1.8, y: 2.2, z: 0.1 });
      for (let y = 0.3; y < 2.1; y += 0.25) b.add(G.box, 0x3a3028, { x: h.x, y, z: h.z + 0.15 }, {}, { x: 1.6, y: 0.04, z: 0.04 });
    }
  }
  // Posters of the mascots smiling down from the dining hall walls.
  for (const [x, c] of [[-15, 0xd89040], [-5, 0xf4f0e8], [5, 0xb8442a], [15, 0xf2c040]] as const) {
    b.add(G.box, 0xf4ead8, { x, y: 2.1, z: -5.8 }, {}, { x: 1.6, y: 1.2, z: 0.04 });
    b.add(G.sphere, c, { x, y: 2.15, z: -5.75 }, {}, { x: 0.4, y: 0.4, z: 0.05 });
    b.add(G.box, 0x1a0a08, { x, y: 2.0, z: -5.73 }, {}, { x: 0.4, y: 0.06, z: 0.02 });
  }
  // The soft-play area: padded mats, the climbing frame with a platform and a roof, and the ball pit's blue padding.
  for (let x = WING.x0; x < WING.x1; x += 2) for (let z = WING.z0; z < WING.z1; z += 2) b.add(G.box, [0x6a3a9a, 0x2a8a8a, 0xd8382c][(x / 2 + z / 2) % 3]!, { x: x + 1, y: 0.01, z: z + 1 }, {}, { x: 2, y: 0.04, z: 2 });
  // The climbing tower: two padded floors and a roof between its posts.
  for (const [y, c] of [[1.2, 0x2a8a8a], [2.3, 0x6a3a9a]] as const) b.add(G.box, c, { x: (TOWER.x0 + TOWER.x1) / 2, y, z: (TOWER.z0 + TOWER.z1) / 2 }, {}, { x: TOWER.x1 - TOWER.x0, y: 0.15, z: TOWER.z1 - TOWER.z0 });
  b.add(G.box, 0xd8382c, { x: (TOWER.x0 + TOWER.x1) / 2, y: 3.05, z: (TOWER.z0 + TOWER.z1) / 2 }, {}, { x: TOWER.x1 - TOWER.x0 + 0.4, y: 0.1, z: TOWER.z1 - TOWER.z0 + 0.4 });
  // The roundabout: a painted disc on a hub, with bars to hold.
  b.add(G.cyl, 0x5a5a60, { x: ROUNDABOUT.x, y: 0.2, z: ROUNDABOUT.z }, {}, { x: 0.3, y: 0.4, z: 0.3 });
  b.add(G.cyl, 0xf2c230, { x: ROUNDABOUT.x, y: 0.45, z: ROUNDABOUT.z }, {}, { x: ROUNDABOUT.r, y: 0.08, z: ROUNDABOUT.r });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    b.add(G.cyl, 0xd8382c, { x: ROUNDABOUT.x + Math.sin(a) * 1.1, y: 0.85, z: ROUNDABOUT.z + Math.cos(a) * 1.1 }, {}, { x: 0.04, y: 0.8, z: 0.04 });
  }
  for (let x = PLAY.x0; x < PLAY.x1; x += 2) for (let z = PLAY.z0; z < PLAY.z1; z += 2) b.add(G.box, [0x2a6ab8, 0x3a9a4a, 0xd8a830][(x / 2 + z / 2) % 3]!, { x: x + 1, y: 0.01, z: z + 1 }, {}, { x: 2, y: 0.04, z: 2 });
  for (const c of r.circles) if (c.r < 0.3) b.add(G.cyl, 0xd8382c, { x: c.x, y: c.h / 2, z: c.z }, {}, { x: c.r, y: c.h, z: c.r });
  b.add(G.box, 0x3a8ad8, { x: 11.8, y: 1.6, z: 3.7 }, {}, { x: 3.8, y: 0.15, z: 3.6 });
  b.add(G.box, 0xf2c230, { x: 11.8, y: 2.5, z: 3.7 }, { z: 0.08 }, { x: 4, y: 0.1, z: 3.8 });
  for (const w of r.rects) if (w.kind === "rail" && w.h < 1) b.add(G.box, 0x2a6ab8, { x: w.x, y: w.h / 2, z: w.z }, {}, { x: w.w, y: w.h, z: w.d });
  // Rumble Burger posters: the clown smiling down at the dining hall.
  b.add(G.box, 0xf4ead8, { x: -19.8, y: 2.1, z: 6 }, {}, { x: 0.04, y: 1.4, z: 1.2 });
  b.add(G.sphere, 0xf4f0ea, { x: -19.75, y: 2.2, z: 6 }, {}, { x: 0.05, y: 0.4, z: 0.32 });
  b.add(G.box, 0xb81a1a, { x: -19.72, y: 2.0, z: 6 }, {}, { x: 0.02, y: 0.08, z: 0.34 });
  // A sign over the door saying the way out.
  b.add(G.box, 0x0a3a14, { x: 0, y: 2.9, z: HALF_L - 0.25 }, {}, { x: 1.4, y: 0.35, z: 0.06 });
  root.add(b.build({ fog: true }));

  // Lamps hanging from the ceiling; their bulbs are what flickers.
  const lampBulbs: THREE.MeshBasicMaterial[] = [];
  for (const l of r.lamps) {
    const shade = new THREE.Mesh(G.cyl, toon(0x2a2a2e));
    shade.scale.set(0.4, 0.25, 0.4);
    shade.position.set(l.x, WALL_H - 0.45, l.z);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfff0c0 });
    lampBulbs.push(mat);
    const bulb = new THREE.Mesh(G.sphere, mat);
    bulb.scale.setScalar(0.15);
    bulb.position.set(l.x, WALL_H - 0.62, l.z);
    root.add(shade, bulb);
  }
  // The nets round the play area: see-through, in a dark mesh.
  const net = new THREE.MeshBasicMaterial({ color: 0x101018, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  for (const w of r.rects) {
    if (w.kind !== "rail" || w.h < 2) continue;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(w.w, w.d), w.h), net);
    m.position.set(w.x, w.h / 2, w.z);
    if (w.d > w.w) m.rotation.y = Math.PI / 2;
    root.add(m);
  }
  // The tunnels: tubes you can crawl into.
  const tube = new THREE.MeshLambertMaterial({ color: 0xd8382c, side: THREE.DoubleSide });
  for (const [x, z, len, along] of [[11.8, 3.7, 3.4, "x"], [11, 11.5, 3, "x"], [32.5, -3.6, 5, "x"], [26, -1, 3.6, "z"]] as const) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, len, 16, 1, true), tube);
    t.position.set(x, 0.55, z);
    if (along === "x") t.rotation.z = Math.PI / 2;
    else t.rotation.x = Math.PI / 2;
    root.add(t);
  }
  // A twisty tube slide from the tower's top floor down to the mats.
  const slide = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4.4, 16, 1, true), new THREE.MeshLambertMaterial({ color: 0xf2c230, side: THREE.DoubleSide }));
  slide.position.set(TOWER.x1 + 1.4, 1.35, TOWER.z1 + 1.6);
  slide.lookAt(TOWER.x1 + 2.8, 0.3, TOWER.z1 + 3.2);
  slide.rotateX(Math.PI / 2);
  root.add(slide);
  // The ball pit, full of coloured balls.
  const small = 420;
  const big = 900;
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshLambertMaterial(), small + big);
  const colours = [0xd8382c, 0x2a6ab8, 0xf2c230, 0x3a9a4a, 0xe07a2a].map((c) => new THREE.Color(c));
  const at = new THREE.Matrix4();
  for (let i = 0; i < small + big; i++) {
    const u = (i * 0.618) % 1;
    const v = (i * 0.377) % 1;
    if (i < small) at.makeTranslation(PIT.x - 1.9 + u * 3.8, 0.1 + (i % 4) * 0.12, PIT.z - 1.9 + v * 3.8);
    else at.makeTranslation(BIG_PIT.x0 + 0.3 + u * (BIG_PIT.x1 - BIG_PIT.x0 - 0.6), 0.1 + (i % 4) * 0.12, BIG_PIT.z0 + 0.3 + v * (BIG_PIT.z1 - BIG_PIT.z0 - 0.6));
    balls.setMatrixAt(i, at);
    balls.setColorAt(i, colours[i % colours.length]!);
  }
  root.add(balls);
  // The menu board over the counter, with the Rumble Burger logo.
  const board = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshBasicMaterial({ map: nameTexture() }));
  board.position.set(-11.5, 2.5, -5.82);
  root.add(board);
  const logo = new THREE.Mesh(new THREE.CircleGeometry(0.7, 32), new THREE.MeshBasicMaterial({ map: logoTexture() }));
  logo.position.set(0, 2.3, -5.82);
  root.add(logo);

  const exit = new THREE.Group();
  exit.position.set(r.exit.x - 1.5, 0, r.exit.z);
  const door = new THREE.Mesh(G.box, toon(0x6a8aa8));
  door.scale.set(3, WALL_H - 0.4, 0.1);
  door.position.set(1.5, (WALL_H - 0.4) / 2, 0);
  exit.add(door);
  const sign = new THREE.Mesh(G.box, new THREE.MeshBasicMaterial({ color: 0x3aff6a }));
  sign.scale.set(1.2, 0.25, 0.02);
  sign.position.set(1.5, 2.9, -0.28);
  root.add(exit);
  root.add(sign);
  sign.position.set(0, 2.9, HALF_L - 0.3);
  return { root, exit, lampBulbs };
}

/** "RUMBLE BURGER" in big letters, drawn on a canvas. */
function nameTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 102;
  const x = c.getContext("2d")!;
  x.fillStyle = "#3a0a4a";
  x.fillRect(0, 0, 512, 102);
  x.fillStyle = "#f2c230";
  x.font = "900 64px Georgia, serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("RUMBLE BURGER", 256, 54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
