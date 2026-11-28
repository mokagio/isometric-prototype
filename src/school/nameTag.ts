import * as THREE from "three";

/** A name floating over someone you can talk to, always turned to face the camera. */
export function nameTag(name: string, colour = "#d8382c"): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = "800 44px 'Trebuchet MS', 'Avenir Next', sans-serif";
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(name).width) + 48;
  canvas.width = w;
  canvas.height = 72;
  ctx.font = font;
  ctx.fillStyle = "rgba(255, 250, 240, 0.95)";
  ctx.strokeStyle = colour;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(3, 3, w - 6, 66, 33);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#1c1c22";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, w / 2, 38);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  const h = 0.42;
  sprite.scale.set((h * w) / 72, h, 1);
  sprite.renderOrder = 10;
  return sprite;
}
