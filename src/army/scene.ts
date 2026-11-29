import * as THREE from "three";
import { Batch } from "../gods/batch";
import { toon } from "../gods/toon";
import { APRON, DOOR, flight, LEVEL, rng, STEPS, TOWER, TOWER_LEVELS, WALL, type Circle, type Layout, type Rect, type Room, type Shed, type Theme, type Tower } from "./missions";

export interface Look {
  sky: number;
  ground: number;
  /** What lies past the edge of the map: sea round the beach, more of the same elsewhere. */
  beyond: number;
  water: boolean;
  leaf: number;
  trunk: number;
  rock: number;
  wall: number;
  roof: number;
  /** Fir trees rather than round ones, and palms rather than either. */
  tree: "round" | "fir" | "palm";
}

export const LOOKS: Record<Theme, Look> = {
  fields: { sky: 0xa8d4f0, ground: 0x7cb04e, beyond: 0x6a9a42, water: false, leaf: 0x4e8e3a, trunk: 0x6a4a2a, rock: 0x8a8a86, wall: 0xe8dcc0, roof: 0xa8503a, tree: "round" },
  beach: { sky: 0x9fd8f2, ground: 0xe6d29a, beyond: 0x3aa0c8, water: true, leaf: 0x5aa03a, trunk: 0x9a7a4a, rock: 0x9a948a, wall: 0xf4ecd8, roof: 0x4a7aa8, tree: "palm" },
  town: { sky: 0xb8d0e0, ground: 0x8a9a6a, beyond: 0x7a8a5e, water: false, leaf: 0x56883a, trunk: 0x5a4028, rock: 0x7a7a7a, wall: 0xd8c8a8, roof: 0x8a3a2a, tree: "round" },
  snow: { sky: 0xd0dce6, ground: 0xeef2f6, beyond: 0xdde6ee, water: false, leaf: 0x2e5a3e, trunk: 0x4a3424, rock: 0x6a7078, wall: 0x8a6a4a, roof: 0xf4f6f8, tree: "fir" },
  desert: { sky: 0xf0dcb0, ground: 0xd8b87a, beyond: 0xccaa6a, water: false, leaf: 0x6a9a3a, trunk: 0x8a6a3a, rock: 0xb08a5a, wall: 0xe0c898, roof: 0xc8a870, tree: "palm" },
  forest: { sky: 0x9ec8a8, ground: 0x4e7a34, beyond: 0x3a6228, water: false, leaf: 0x2e6a2a, trunk: 0x4a3420, rock: 0x6a6a62, wall: 0x8a6a4a, roof: 0x4a3a2a, tree: "fir" },
};

const SAND = 0xe2cf98;

const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  cone: new THREE.ConeGeometry(1, 1, 10),
  blob: new THREE.IcosahedronGeometry(1, 1),
  rock: new THREE.DodecahedronGeometry(1, 0),
  roof: new THREE.CylinderGeometry(1, 1, 1, 3),
  prism: new THREE.CylinderGeometry(1, 1, 1, 3),
};

/** A building you can go into, drawn on its own so its roof can lift off and its walls fade while you are inside. */
export interface RoomView {
  room: Room;
  roof: THREE.Group;
  walls: THREE.Group;
}

/** A watchtower's ground-floor walls, drawn on their own so they can fade while you are inside. */
export interface TowerView {
  tower: Tower;
  walls: THREE.Group;
}

/** A hangar or garage, drawn on its own: its walls fade while you are inside, and the two halves of its roof swing open. */
export interface HangarView {
  shed: Shed;
  walls: THREE.Group;
  roof: [THREE.Group, THREE.Group];
}

export function buildMap(l: Layout): { root: THREE.Group; look: Look; water: THREE.Mesh | null; rooms: RoomView[]; sheds: HangarView[]; towers: TowerView[] } {
  const look = LOOKS[l.mission.theme];
  const b = new Batch();
  const rnd = rng(l.mission.seed ^ 0x5eed);
  const root = new THREE.Group();

  // The ground: the field itself either side of the river, and a wide skirt round it so the horizon is never the edge of the world.
  const river = l.river;
  const north = river.z - river.half + l.halfL;
  const south = l.halfL - (river.z + river.half);
  for (const [d, z] of [[north, -l.halfL + north / 2], [south, l.halfL - south / 2]] as const) {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(l.halfW * 2, d).rotateX(-Math.PI / 2), toon(look.ground));
    ground.position.z = z;
    ground.receiveShadow = true;
    root.add(ground);
  }
  // On an island the skirt is the sea floor; elsewhere it stops at the coast, where the sea begins, and leaves a gap for the river.
  if (look.water) {
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), toon(look.beyond));
    skirt.position.y = -2.3;
    root.add(skirt);
  } else {
    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.PlaneGeometry(1400, 700).rotateX(-Math.PI / 2), toon(look.beyond));
      skirt.position.set(l.sea.x0 + 1 - 700, -0.02, river.z + side * (river.half + 350));
      skirt.receiveShadow = true;
      root.add(skirt);
    }
  }
  // The river's bed, and sand shelving down into it from both banks, out past the west edge as far as you can see.
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(700, river.half * 2).rotateX(-Math.PI / 2), toon(0x2a5a6a));
  bed.position.set(l.sea.x0 + 1 - 350, -2.2, river.z);
  root.add(bed);
  for (const side of [-1, 1]) b.add(G.box, SAND, { x: l.sea.x0 + 1 - 350, y: -1.25, z: river.z + side * (river.half - 2.1) }, { x: -side * 0.35 }, { x: 700, y: 1, z: 4.4 });
  let water: THREE.Mesh | null = null;
  if (look.water) {
    // An island: the sand slopes down into the sea on every side.
    for (const [w, d, x, z, rx, rz] of [
      [l.halfW * 2 + 8, 8, 0, l.halfL + 3, -0.12, 0],
      [l.halfW * 2 + 8, 8, 0, -l.halfL - 3, 0.12, 0],
      [8, l.halfL * 2 + 8, l.halfW + 3, 0, 0, 0.12],
      [8, l.halfL * 2 + 8, -l.halfW - 3, 0, 0, -0.12],
    ] as const) {
      const bank = new THREE.Mesh(G.box, toon(look.ground));
      bank.scale.set(w, 1, d);
      bank.position.set(x, -0.6, z);
      bank.rotation.set(rx, 0, rz);
      bank.receiveShadow = true;
      root.add(bank);
    }
    water = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), toon(0x3aa0c8, { transparent: true, opacity: 0.8 }));
    water.position.y = -0.35;
    root.add(water);
  } else {
    // A low bank of the outside colour marks where the field ends, on every side but the sea's.
    for (const [w, d, x, z] of [
      [l.halfW * 2 + 4, 2, 0, l.halfL + 1],
      [l.halfW * 2 + 4, 2, 0, -l.halfL - 1],
      [2, north, -l.halfW - 1, -l.halfL + north / 2],
      [2, south, -l.halfW - 1, l.halfL - south / 2],
    ] as const) {
      b.add(G.box, look.beyond, { x, y: 0.3, z }, {}, { x: w, y: 0.6, z: d });
    }
    // A treeline beyond, so the world goes on past where you can walk.
    for (let i = 0; i < 160; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 1 + rnd() * 0.35;
      const x = Math.sin(a) * (l.halfW + 20) * r * 1.3;
      const z = Math.cos(a) * (l.halfL + 20) * r;
      if ((Math.abs(x) < l.halfW + 6 && Math.abs(z) < l.halfL + 6) || x > l.halfW - 4 || Math.abs(z - river.z) < river.half + 4) continue;
      tree(b, look, x, z, 1.6 + rnd(), rnd);
    }
    // The sea along the east side: a beach, the sand shelving into the water, and the water itself.
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 1400).rotateX(-Math.PI / 2), toon(0x3a90c0, { transparent: true, opacity: 0.88 }));
    sea.position.set(l.sea.x0 + 350, -0.35, 0);
    root.add(sea);
    water = sea;
    // The river is part of the same water, so it rises and falls with the sea.
    const stream = new THREE.Mesh(new THREE.PlaneGeometry(700, river.half * 2).rotateX(-Math.PI / 2), sea.material);
    stream.position.set(-350 - 349, 0, river.z);
    sea.add(stream);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(700, 1400).rotateX(-Math.PI / 2), toon(0x2a5a6a));
    bed.position.set(l.sea.x0 + 350, -2.2, 0);
    root.add(bed);
    for (const side of [-1, 1]) {
      const len = l.halfL + 30 - river.half;
      const z = river.z + side * (river.half + len / 2);
      b.add(G.box, SAND, { x: l.sea.x0 - 3, y: 0.012, z }, {}, { x: 6, y: 0.02, z: len });
      b.add(G.box, SAND, { x: l.sea.x0 + 3, y: -1.0, z }, { z: -0.3 }, { x: 7, y: 1, z: len });
    }
  }

  // The docks the gunboat, the warship and the submarine are moored at, each a jetty alongside.
  for (const v of l.vehicles) {
    const size = { boat: 3.4, ship: 13.5, sub: 6.8 }[v.kind as "boat"];
    if (!size) continue;
    const z = v.z - size;
    const len = v.x - l.sea.x0 + 6;
    b.add(G.box, 0x8a6a42, { x: l.sea.x0 - 1.5 + len / 2, y: 0.3, z }, {}, { x: len, y: 0.16, z: 2 });
    for (let i = 0; i * 2.6 < len; i++) for (const side of [-0.9, 0.9]) b.add(G.cyl, 0x5a4228, { x: l.sea.x0 + i * 2.6, y: -0.4, z: z + side }, {}, { x: 0.14, y: 1.6, z: 0.14 });
  }

  // The bridges over the river: a stone deck on piers, with a low wall along each side.
  for (const br of river.bridges) {
    const span = river.half * 2 + 3;
    b.add(G.box, 0xa49a88, { x: br.x, y: -0.2, z: river.z }, {}, { x: br.half * 2, y: 0.5, z: span });
    for (const side of [-1, 1]) {
      b.add(G.box, 0x8a8070, { x: br.x + side * (br.half - 0.3), y: 0.4, z: river.z }, {}, { x: 0.6, y: 0.8, z: span });
      for (const pz of [-0.5, 0, 0.5]) b.add(G.cyl, 0x7a7262, { x: br.x + side * (br.half - 1.2), y: -1.3, z: river.z + pz * river.half }, {}, { x: 0.9, y: 2.2, z: 0.9 });
    }
  }

  // A dirt track up the middle, base to base.
  b.add(G.box, shade(look.ground, 0.85), { x: 0, y: 0.01, z: 0 }, {}, { x: 7, y: 0.02, z: l.halfL * 2 - 4 });

  for (const c of l.circles) {
    if (c.kind === "tree") tree(b, look, c.x, c.z, c.r, rnd);
    else if (c.kind === "rock") {
      b.add(G.rock, look.rock, { x: c.x, y: c.r * 0.5, z: c.z }, { y: rnd() * 3, x: rnd() }, { x: c.r * 1.1, y: c.r * 0.9, z: c.r });
      b.add(G.rock, shade(look.rock, 1.1), { x: c.x + c.r * 0.5, y: c.r * 0.3, z: c.z - c.r * 0.3 }, { y: rnd() * 3 }, c.r * 0.5);
    } else {
      // A ridge tent: a long prism of canvas. The medic's is white with a red cross on every side.
      const medic = c.kind === "medic";
      b.add(G.prism, medic ? 0xf0ece0 : 0x6a7048, { x: c.x, y: 1.0, z: c.z }, { z: Math.PI / 2, y: Math.PI / 2 }, { x: 1.4, y: 3.4, z: 1.6 });
      b.add(G.box, 0x2a2a22, { x: c.x, y: 0.6, z: c.z + 1.68 }, {}, { x: 0.8, y: 1.1, z: 0.05 });
      if (medic) {
        const red = 0xd8382c;
        // On the roof, leaning with each slope, and over the door.
        for (const s of [-1, 1]) {
          const at = { x: c.x + s * 0.72, y: 1.42, z: c.z };
          b.add(G.box, red, at, { z: -s * 1.0 }, { x: 0.05, y: 0.9, z: 0.28 });
          b.add(G.box, red, at, { z: -s * 1.0 }, { x: 0.05, y: 0.28, z: 0.9 });
        }
        b.add(G.box, red, { x: c.x, y: 1.55, z: c.z + 1.72 }, {}, { x: 0.5, y: 0.14, z: 0.04 });
        b.add(G.box, red, { x: c.x, y: 1.55, z: c.z + 1.72 }, {}, { x: 0.14, y: 0.5, z: 0.04 });
        // A pole with a white flag and a red cross, so you can find it from across the camp.
        b.add(G.cyl, 0xd8d4c8, { x: c.x + 1.6, y: 2, z: c.z + 1.6 }, {}, { x: 0.05, y: 4, z: 0.05 });
        b.add(G.box, 0xf4f1e8, { x: c.x + 2.1, y: 3.6, z: c.z + 1.6 }, {}, { x: 1, y: 0.7, z: 0.04 });
        b.add(G.box, red, { x: c.x + 2.1, y: 3.6, z: c.z + 1.6 }, {}, { x: 0.6, y: 0.16, z: 0.05 });
        b.add(G.box, red, { x: c.x + 2.1, y: 3.6, z: c.z + 1.6 }, {}, { x: 0.16, y: 0.5, z: 0.05 });
      }
    }
  }
  for (const q of l.rects) {
    if (q.kind === "sandbag") {
      for (let row = 0; row < 3; row++) {
        b.add(G.blob, row % 2 ? 0xb8a878 : 0xc4b484, { x: q.x, y: 0.2 + row * 0.35, z: q.z }, { y: row * 0.4 }, { x: q.w * 0.5, y: 0.22, z: q.d * 0.5 });
      }
    } else if (q.kind === "crate") {
      b.add(G.box, 0x8a6a3a, { x: q.x, y: q.h / 2, z: q.z }, {}, { x: q.w, y: q.h, z: q.d });
      b.add(G.box, 0x6a4e2a, { x: q.x, y: q.h / 2, z: q.z }, {}, { x: q.w + 0.04, y: 0.16, z: q.d + 0.04 });
    } else if (q.kind === "house") house(b, look, q, rnd);
  }
  const rooms = l.rooms.map((r) => roomView(look, r, rnd));
  const towers = l.towers.map((t) => towerView(b, t));
  for (const t of towers) root.add(t.walls);
  for (const r of rooms) root.add(r.walls, r.roof);
  const sheds = [l.hangar, l.garage].map(hangarView);
  for (const v of sheds) {
    root.add(v.walls, ...v.roof);
    // A concrete apron in front of the doors, out toward the field.
    const h = v.shed;
    b.add(G.box, 0x9a988e, { x: h.x, y: 0.02, z: h.z - h.d / 2 - APRON / 2 }, {}, { x: h.w - 2, y: 0.03, z: APRON });
    b.add(G.box, 0xf2c230, { x: h.x, y: 0.04, z: h.z - h.d / 2 - APRON / 2 }, {}, { x: 0.4, y: 0.02, z: APRON - 2 });
  }

  // Each base: a concrete pad under the flag, and the plane's runway and the helicopter's pad.
  for (const base of [l.blue, l.red]) b.add(G.cyl, 0xb8b4a8, { x: base.x, y: 0.03, z: base.z }, {}, { x: 4, y: 0.05, z: 4 });
  for (const v of l.vehicles) {
    if (v.kind === "plane") b.add(G.box, 0x4a4a4e, { x: v.x, y: 0.03, z: v.z - 30 }, {}, { x: 9, y: 0.04, z: 74 });
    if (v.kind === "heli") {
      b.add(G.cyl, 0x4a4a4e, { x: v.x, y: 0.03, z: v.z }, {}, { x: 5, y: 0.04, z: 5 });
      b.add(G.box, 0xf4f1e8, { x: v.x, y: 0.06, z: v.z }, {}, { x: 0.5, y: 0.02, z: 3 });
      b.add(G.box, 0xf4f1e8, { x: v.x - 1.1, y: 0.06, z: v.z }, {}, { x: 0.5, y: 0.02, z: 3 });
      b.add(G.box, 0xf4f1e8, { x: v.x + 1.1, y: 0.06, z: v.z }, {}, { x: 0.5, y: 0.02, z: 3 });
      b.add(G.box, 0xf4f1e8, { x: v.x, y: 0.06, z: v.z }, {}, { x: 2.7, y: 0.02, z: 0.5 });
    }
  }

  root.add(b.build({ fog: true }));
  return { root, look, water, rooms, sheds, towers };
}

const HANGAR_GREEN = 0x5a6a4e;

function hangarView(h: Shed): HangarView {
  const wb = new Batch();
  const t = 0.6;
  const at = (x: number, z: number, w: number, d: number, hh: number, y = hh / 2, color = HANGAR_GREEN): void => wb.add(G.box, color, { x: h.x + x, y, z: h.z + z }, {}, { x: w, y: hh, z: d });
  at(0, h.d / 2 - t / 2, h.w, t, h.h);
  for (const s of [-1, 1]) at(s * (h.w / 2 - t / 2), 0, t, h.d, h.h);
  const piece = (h.w - h.door) / 2;
  for (const s of [-1, 1]) at(s * (h.door / 2 + piece / 2), -h.d / 2 + t / 2, piece, t, h.h);
  // The band of wall over the doors, which carries the sign.
  const doorTop = 6;
  at(0, -h.d / 2 + t / 2, h.door, t, h.h - doorTop, doorTop + (h.h - doorTop) / 2);
  // Ribs down the sides, so it reads as a corrugated shed.
  for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) at(s * (h.w / 2 + 0.05), (i * h.d) / 7, 0.12, 0.3, h.h, h.h / 2, 0x4a5840);
  // A concrete floor with a painted circle where a plane waits.
  at(0, 0, h.w - t * 2, h.d - t * 2, 0.05, 0.025, 0x8e8c84);
  wb.add(G.cyl, 0xf2c230, { x: h.x, y: 0.06, z: h.z }, {}, { x: 4, y: 0.02, z: 4 });
  wb.add(G.cyl, 0x8e8c84, { x: h.x, y: 0.07, z: h.z }, {}, { x: 3.6, y: 0.02, z: 3.6 });
  const walls = wb.build({ fog: true });

  // The sign over the doors, and again on the roof for anyone flying over.
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(h.door - 0.4, (h.door - 0.4) * 0.25), new THREE.MeshBasicMaterial({ map: signTexture(h.name), fog: true }));
  sign.position.set(h.x, doorTop + (h.h - doorTop) / 2, h.z - h.d / 2 - 0.02);
  sign.rotation.y = Math.PI;
  walls.add(sign);

  // Two roof halves, hinged along the long walls, which tip up and outwards to let an aircraft through.
  const roof = ([-1, 1] as const).map((s) => {
    const hinge = new THREE.Group();
    hinge.position.set(h.x + s * (h.w / 2), h.h, h.z);
    const rb = new Batch();
    rb.add(G.box, 0x6a7a5e, { x: -s * (h.w / 4), y: 0.15, z: 0 }, {}, { x: h.w / 2 + 0.2, y: 0.3, z: h.d + 0.6 });
    for (let i = -3; i <= 3; i++) rb.add(G.box, 0x56664a, { x: -s * (h.w / 4), y: 0.34, z: (i * h.d) / 7 }, {}, { x: h.w / 2, y: 0.1, z: 0.25 });
    hinge.add(rb.build({ fog: true }));
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(h.w / 2 - 1, h.w / 2 - 1), new THREE.MeshBasicMaterial({ map: roofTexture(s, h.name), transparent: true, fog: true }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(-s * (h.w / 4), 0.42, 0);
    hinge.add(plane);
    return hinge;
  }) as [THREE.Group, THREE.Group];
  return { shed: h, walls, roof };
}

/** "AIRCRAFT HANGAR" or "GARAGE" in capitals, with a plane or a tank either side, white on dark. */
function signTexture(name: Shed["name"]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#1e2420";
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = "#f2c230";
  ctx.lineWidth = 12;
  ctx.strokeRect(10, 10, 1004, 236);
  ctx.fillStyle = "#f4f1e6";
  ctx.font = "900 100px 'Trebuchet MS', 'Avenir Next', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name === "hangar" ? "AIRCRAFT HANGAR" : "GARAGE", 512, 134);
  for (const x of [70, 954]) (name === "hangar" ? drawPlane : drawTank)(ctx, x, 128, 52, "#f2c230");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Half of a big plane or tank painted across the roof, so the two halves make one picture when shut. */
function roofTexture(side: -1 | 1, name: Shed["name"]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  // Each half shows its share of a plane centred on the seam between them.
  ctx.translate(side === -1 ? 256 : 0, 128);
  (name === "hangar" ? drawPlane : drawTank)(ctx, 0, 0, 120, "rgba(244, 241, 230, 0.9)");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A tank seen from above, gun up, `size` long. */
function drawTank(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  const k = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = color;
  // Tracks, hull, turret, gun.
  ctx.fillRect(-34, -30, 14, 64);
  ctx.fillRect(20, -30, 14, 64);
  ctx.fillRect(-22, -26, 44, 56);
  ctx.beginPath();
  ctx.arc(0, 6, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-4, -50, 8, 46);
  ctx.restore();
}

/** A plane seen from above, nose up, `size` across the wings. */
function drawPlane(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  const k = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, 9, 50, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-50, 4);
  ctx.lineTo(50, 4);
  ctx.lineTo(8, -14);
  ctx.lineTo(-8, -14);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-20, 44);
  ctx.lineTo(20, 44);
  ctx.lineTo(4, 32);
  ctx.lineTo(-4, 32);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function roomView(look: Look, r: Room, rnd: () => number): RoomView {
  const wb = new Batch();
  const wall = rnd() < 0.5 ? look.wall : shade(look.wall, 0.88);
  const t = WALL;
  const at = (x: number, z: number, w: number, d: number, h: number, y = h / 2, color = wall): void => wb.add(G.box, color, { x: r.x + x, y, z: r.z + z }, {}, { x: w, y: h, z: d });
  at(0, -r.d / 2 + t / 2, r.w, t, r.h);
  at(0, r.d / 2 - t / 2, r.w, t, r.h);
  at(-r.door * (r.w / 2 - t / 2), 0, t, r.d, r.h);
  const piece = (r.d - DOOR) / 2;
  for (const s of [-1, 1]) at(r.door * (r.w / 2 - t / 2), s * (DOOR / 2 + piece / 2), t, piece, r.h);
  // Over the doorway, and a wooden floor inside.
  at(r.door * (r.w / 2 - t / 2), 0, t, DOOR, r.h - 2.6, 2.6 + (r.h - 2.6) / 2);
  at(0, 0, r.w - t * 2, r.d - t * 2, 0.06, 0.03, 0x8a6a42);
  // Windows, a table and a bench, so it is somewhere rather than a box.
  for (const s of [-1, 1]) {
    at(0, s * (r.d / 2 + 0.01), 1.2, 0.06, 1, 2, 0x2e4256);
    at(0, s * (r.d / 2 - t - 0.01), 1.2, 0.06, 1, 2, 0x2e4256);
  }
  at(0, r.d / 4, 1.8, 0.9, 0.1, 0.85, 0x6a4a2a);
  at(0, r.d / 4 - 0.8, 1.4, 0.35, 0.45, 0.25, 0x5a3a22);
  const walls = wb.build({ fog: true });
  const rb = new Batch();
  const flat = look.tree === "palm";
  if (flat) rb.add(G.box, shade(wall, 0.8), { x: r.x, y: r.h + 0.2, z: r.z }, {}, { x: r.w + 0.3, y: 0.4, z: r.d + 0.3 });
  else rb.add(G.roof, look.roof, { x: r.x, y: r.h + 1.1, z: r.z }, { z: Math.PI / 2 }, { x: r.d * 0.62, y: r.w + 0.4, z: 2.2 });
  const roof = rb.build({ fog: true });
  return { room: r, roof, walls };
}

const CHAR = 0x26221e;

/**
 * Something that has burnt out, drawn as a charcoal shell a little bigger
 * than it, over the map's own merged mesh, which cannot have a single tree
 * taken out of it. The shell's shape follows how `tree`, `house` and the tents
 * are drawn.
 */
export function charred(look: Look, t: Circle | Rect): THREE.Object3D {
  const b = new Batch();
  if ("r" in t) {
    const { x, z, r } = t;
    if (t.kind === "tent") b.add(G.prism, CHAR, { x, y: 1.0, z }, { z: Math.PI / 2, y: Math.PI / 2 }, { x: 1.5, y: 3.5, z: 1.7 });
    else if (look.tree === "fir") b.add(G.cone, CHAR, { x, y: 4.0, z }, {}, { x: r * 1.7, y: 7.2, z: r * 1.7 });
    else if (look.tree === "palm") b.add(G.blob, CHAR, { x, y: 5 + r * 2, z }, {}, { x: 3, y: 0.7, z: 3 });
    else b.add(G.blob, CHAR, { x, y: 3.3 + r * 1.4, z }, {}, { x: r * 2.3, y: 1.4 + r * 1.3, z: r * 2.3 });
    // A blackened trunk, whatever the tree.
    if (t.kind === "tree") b.add(G.cyl, CHAR, { x, y: 1.2, z }, {}, { x: 0.34, y: 2.4, z: 0.34 });
  } else {
    b.add(G.box, CHAR, { x: t.x, y: t.h / 2, z: t.z }, {}, { x: t.w + 0.08, y: t.h + 0.06, z: t.d + 0.08 });
    if (t.kind === "house") {
      const flat = look.tree === "palm" || t.h > 7;
      if (flat) b.add(G.box, CHAR, { x: t.x, y: t.h + 0.2, z: t.z }, {}, { x: t.w + 0.4, y: 0.46, z: t.d + 0.4 });
      else b.add(G.roof, CHAR, { x: t.x, y: t.h + 1.1, z: t.z }, { z: Math.PI / 2, y: 0 }, { x: t.d * 0.66, y: t.w + 0.5, z: 2.3 });
    }
  }
  return b.build({ fog: true });
}

const TIMBER = 0x6e5032;
const PLANK = 0x9a7a4e;

/**
 * A watchtower: posts, floors with the stairs coming up through a hole,
 * railings, and a pointed roof high enough over the deck to stand under. The
 * fixed parts go in the map's batch; only the ground-floor walls are kept apart.
 */
function towerView(b: Batch, t: Tower): TowerView {
  const { w, d } = TOWER;
  const top = TOWER_LEVELS * LEVEL;
  const hw = w / 2;
  const hd = d / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(G.box, TIMBER, { x: t.x + sx * (hw - 0.2), y: (top + 3.6) / 2, z: t.z + sz * (hd - 0.2) }, {}, { x: 0.4, y: top + 3.6, z: 0.4 });
  b.add(G.box, PLANK, { x: t.x, y: 0.02, z: t.z }, {}, { x: w - 0.8, y: 0.04, z: d - 0.8 });
  // A floor at each level, with a hole where the stairs below come up through it.
  for (let k = 1; k <= TOWER_LEVELS; k++) {
    const y = k * LEVEL - 0.12;
    const f = flight(t, k - 1);
    const west = f.x0 < t.x;
    const rest = { x0: west ? f.x1 : t.x - hw + 0.4, x1: west ? t.x + hw - 0.4 : f.x0 };
    b.add(G.box, PLANK, { x: (rest.x0 + rest.x1) / 2, y, z: t.z }, {}, { x: rest.x1 - rest.x0, y: 0.24, z: d - 0.8 });
    b.add(G.box, PLANK, { x: (f.x0 + f.x1) / 2, y, z: (t.z - hd + 0.4 + f.z0) / 2 }, {}, { x: f.x1 - f.x0, y: 0.24, z: f.z0 - (t.z - hd + 0.4) });
    // The railing round it: a top rail, a middle one, and a plank at the foot.
    for (const [ry, rh] of [[k * LEVEL + 1.05, 0.12], [k * LEVEL + 0.55, 0.08], [k * LEVEL + 0.12, 0.24]] as const) {
      for (const s of [-1, 1]) {
        b.add(G.box, TIMBER, { x: t.x, y: ry, z: t.z + s * (hd - 0.2) }, {}, { x: w, y: rh, z: 0.14 });
        b.add(G.box, TIMBER, { x: t.x + s * (hw - 0.2), y: ry, z: t.z }, {}, { x: 0.14, y: rh, z: d });
      }
    }
  }
  // Each flight is solid steps from the floor it leaves up to the next.
  for (let k = 0; k < TOWER_LEVELS; k++) {
    const f = flight(t, k);
    const n = STEPS;
    const run = (f.z1 - f.z0) / n;
    for (let i = 0; i < n; i++) {
      const h = (LEVEL * (i + 1)) / n;
      b.add(G.box, i % 2 ? PLANK : 0x8a6c44, { x: (f.x0 + f.x1) / 2, y: f.base + h / 2, z: f.z1 - (i + 0.5) * run }, {}, { x: f.x1 - f.x0, y: h, z: run });
    }
  }
  // The roof over the deck, high enough to stand under.
  b.add(G.prism, 0x8a3a2a, { x: t.x, y: top + 4.4, z: t.z }, { y: Math.PI / 4 + Math.PI / 6 }, { x: hw * 1.45, y: 1.6, z: hw * 1.45 });
  // The ground floor's plank walls, with the door in the south wall and a beam over it.
  const wb = new Batch();
  const th = 0.4;
  wb.add(G.box, PLANK, { x: t.x, y: LEVEL / 2, z: t.z - hd + th / 2 }, {}, { x: w, y: LEVEL, z: th });
  for (const s of [-1, 1]) wb.add(G.box, PLANK, { x: t.x + s * (hw - th / 2), y: LEVEL / 2, z: t.z }, {}, { x: th, y: LEVEL, z: d });
  const piece = (w - DOOR) / 2;
  for (const s of [-1, 1]) wb.add(G.box, PLANK, { x: t.x + s * (DOOR / 2 + piece / 2), y: LEVEL / 2, z: t.z + hd - th / 2 }, {}, { x: piece, y: LEVEL, z: th });
  wb.add(G.box, TIMBER, { x: t.x, y: (2.6 + LEVEL) / 2, z: t.z + hd - th / 2 }, {}, { x: DOOR + 0.3, y: LEVEL - 2.6, z: th + 0.06 });
  return { tower: t, walls: wb.build({ fog: true }) };
}

/** Whether a point is inside a building's four walls. */
export function insideRoom(r: Room, x: number, z: number): boolean {
  return Math.abs(x - r.x) < r.w / 2 && Math.abs(z - r.z) < r.d / 2;
}

function tree(b: Batch, look: Look, x: number, z: number, r: number, rnd: () => number): void {
  const h = 4 + r * 2 + rnd() * 2;
  if (look.tree === "fir") {
    b.add(G.cyl, look.trunk, { x, y: 0.8, z }, {}, { x: 0.25, y: 1.6, z: 0.25 });
    for (let i = 0; i < 3; i++) {
      const s = r * (1.5 - i * 0.35);
      b.add(G.cone, i === 2 && look === LOOKS.snow ? 0xf4f6f8 : look.leaf, { x, y: 2 + i * 1.6, z }, { y: rnd() }, { x: s, y: 2.6, z: s });
    }
  } else if (look.tree === "palm") {
    const lean = (rnd() - 0.5) * 0.3;
    b.add(G.cyl, look.trunk, { x, y: h / 2, z }, { z: lean }, { x: 0.22, y: h, z: 0.22 });
    const tx = x - Math.sin(lean) * h * 0.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd();
      b.add(G.box, look.leaf, { x: tx + Math.sin(a) * 1.3, y: h - 0.2, z: z + Math.cos(a) * 1.3 }, { y: a, x: 0.4 }, { x: 0.6, y: 0.08, z: 2.8 });
    }
  } else {
    b.add(G.cyl, look.trunk, { x, y: h * 0.3, z }, {}, { x: 0.28, y: h * 0.6, z: 0.28 });
    b.add(G.blob, look.leaf, { x, y: h * 0.65, z }, { y: rnd() * 3 }, { x: r * 1.7, y: r * 1.5, z: r * 1.7 });
    b.add(G.blob, shade(look.leaf, 1.12), { x: x + r * 0.5, y: h * 0.75, z: z - r * 0.4 }, {}, r * 1.0);
  }
}

function house(b: Batch, look: Look, q: { x: number; z: number; w: number; d: number; h: number }, rnd: () => number): void {
  const wall = rnd() < 0.5 ? look.wall : shade(look.wall, 0.88);
  b.add(G.box, wall, { x: q.x, y: q.h / 2, z: q.z }, {}, { x: q.w, y: q.h, z: q.d });
  const flat = look.tree === "palm" || q.h > 7;
  if (flat) {
    b.add(G.box, shade(wall, 0.8), { x: q.x, y: q.h + 0.2, z: q.z }, {}, { x: q.w + 0.3, y: 0.4, z: q.d + 0.3 });
  } else {
    b.add(G.roof, look.roof, { x: q.x, y: q.h + 1.1, z: q.z }, { z: Math.PI / 2, y: 0 }, { x: q.d * 0.62, y: q.w + 0.4, z: 2.2 });
  }
  // Windows on every side, and a door on the side facing the lane.
  const floors = Math.max(1, Math.floor(q.h / 3));
  for (let f = 0; f < floors; f++) {
    const y = 1.6 + f * 2.8;
    for (const s of [-1, 1]) {
      for (const k of [-0.25, 0.25]) {
        b.add(G.box, 0x2e4256, { x: q.x + k * q.w, y, z: q.z + s * (q.d / 2 + 0.02) }, {}, { x: 1, y: 1.1, z: 0.06 });
        b.add(G.box, 0x2e4256, { x: q.x + s * (q.w / 2 + 0.02), y, z: q.z + k * q.d }, {}, { x: 0.06, y: 1.1, z: 1 });
      }
    }
  }
  const lane = q.x > 0 ? -1 : 1;
  b.add(G.box, 0x5a3a22, { x: q.x + lane * (q.w / 2 + 0.03), y: 1.1, z: q.z }, {}, { x: 0.06, y: 2.2, z: 1.2 });
}

function shade(color: number, k: number): number {
  const c = new THREE.Color(color).multiplyScalar(k);
  return c.getHex();
}
