import { stickFrom } from "../gods/follow";

/**
 * Phone first, like Battle of the Gods: a stick wherever the left thumb lands,
 * a drag on the right to look round, and Throw and Jump under the right thumb.
 * The action button floats up when there is someone to talk to or something to pick up.
 */
export interface Controls {
  stick(): { x: number; y: number };
  takeThrow(): boolean;
  takeJump(): boolean;
  takeAct(): boolean;
  takeTurn(): number;
  offer(label: string | null): void;
  /** Hide the play controls while a panel is up. */
  show(on: boolean): void;
}

const STICK_RADIUS = 56;

export function createControls(): Controls {
  let thrown = false;
  let jumped = false;
  let acted = false;
  let turn = 0;
  let touchStick = { x: 0, y: 0 };
  const keys = new Set<string>();

  const layer = el("div", "sc-touch");
  const left = el("div", "sc-zone sc-zone-left");
  const right = el("div", "sc-zone sc-zone-right");
  const base = el("div", "sc-stick");
  const knob = el("div", "sc-stick-knob");
  base.appendChild(knob);
  base.hidden = true;
  layer.append(left, right, base);

  const pads = el("div", "sc-pads");
  const throwBtn = button("sc-btn sc-throw", "Throw", "Throw");
  const jumpBtn = button("sc-btn sc-jump", "Jump", "Jump");
  pads.append(jumpBtn, throwBtn);
  const actBtn = button("sc-act", "", "");
  actBtn.hidden = true;
  document.body.append(layer, pads, actBtn);

  let stickId: number | null = null;
  let origin = { x: 0, y: 0 };
  left.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") return;
    e.preventDefault();
    stickId = e.pointerId;
    left.setPointerCapture(e.pointerId);
    origin = { x: e.clientX, y: e.clientY };
    base.hidden = false;
    base.style.left = `${origin.x}px`;
    base.style.top = `${origin.y}px`;
    knob.style.transform = "";
  });
  left.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) {
      origin.x += (dx / len) * (len - STICK_RADIUS);
      origin.y += (dy / len) * (len - STICK_RADIUS);
      base.style.left = `${origin.x}px`;
      base.style.top = `${origin.y}px`;
      dx = e.clientX - origin.x;
      dy = e.clientY - origin.y;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    touchStick = stickFrom(dx, dy, STICK_RADIUS);
  });
  const dropStick = (e: PointerEvent): void => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    touchStick = { x: 0, y: 0 };
    base.hidden = true;
  };
  left.addEventListener("pointerup", dropStick);
  left.addEventListener("pointercancel", dropStick);

  // Dragging turns the camera; a mouse click that never dragged is a throw.
  const drags = new Map<number, { x: number; moved: number }>();
  for (const zone of [right, left]) {
    zone.addEventListener("pointerdown", (e) => {
      if (zone === left && e.pointerType !== "mouse") return;
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      drags.set(e.pointerId, { x: e.clientX, moved: 0 });
    });
    zone.addEventListener("pointermove", (e) => {
      const d = drags.get(e.pointerId);
      if (!d) return;
      const dx = e.clientX - d.x;
      d.x = e.clientX;
      d.moved += Math.abs(dx);
      turn += dx;
    });
    const end = (e: PointerEvent): void => {
      const d = drags.get(e.pointerId);
      if (!d) return;
      drags.delete(e.pointerId);
      if (e.pointerType === "mouse" && d.moved < 6) thrown = true;
    };
    zone.addEventListener("pointerup", end);
    zone.addEventListener("pointercancel", end);
    zone.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  throwBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    thrown = true;
  });
  jumpBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    jumped = true;
  });
  actBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    acted = true;
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === " " || k === "j") thrown = true;
    if (k === "e" || k === "enter") acted = true;
    if (k === "c") jumped = true;
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());
  const held = (...names: string[]): boolean => names.some((n) => keys.has(n));

  const take = (get: () => boolean, clear: () => void): boolean => {
    const v = get();
    clear();
    return v;
  };
  return {
    stick() {
      const kx = (held("d") ? 1 : 0) - (held("a") ? 1 : 0);
      const ky = (held("s", "arrowdown") ? 1 : 0) - (held("w", "arrowup") ? 1 : 0);
      if (kx || ky) {
        const len = Math.hypot(kx, ky);
        return { x: kx / len, y: ky / len };
      }
      return touchStick;
    },
    takeThrow: () => take(() => thrown, () => (thrown = false)),
    takeJump: () => take(() => jumped, () => (jumped = false)),
    takeAct: () => take(() => acted, () => (acted = false)),
    takeTurn() {
      let t = turn;
      turn = 0;
      if (held("arrowleft")) t -= 9;
      if (held("arrowright")) t += 9;
      return t;
    },
    offer(label) {
      actBtn.hidden = label === null;
      if (label !== null && actBtn.textContent !== label) actBtn.textContent = label;
    },
    show(on) {
      layer.hidden = !on;
      pads.hidden = !on;
      if (!on) actBtn.hidden = true;
    },
  };
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function button(className: string, label: string, text: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = className;
  b.type = "button";
  if (label) b.setAttribute("aria-label", label);
  b.textContent = text;
  return b;
}
