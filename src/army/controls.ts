import { stickFrom } from "../gods/follow";
import type { Order } from "./ecs";

/**
 * Phone first: a stick wherever the left thumb lands, a drag on the right to
 * look round, and Fire held under the right thumb. Get in, Get out and the
 * squad's orders are buttons that show up only when they mean something.
 */
export interface Controls {
  stick(): { x: number; y: number };
  firing(): boolean;
  takeAct(): boolean;
  takeTurn(): number;
  takeOrder(): Order | null;
  takeSwap(): boolean;
  /** What is in hand, on the switch button, or null to hide it when there is nothing to switch to. */
  weapon(label: string | null): void;
  offer(label: string | null): void;
  /** Show the order buttons, with the current one lit, or hide them. */
  orders(current: Order | null): void;
  fireLabel(text: string): void;
  show(on: boolean): void;
}

const STICK_RADIUS = 56;
const ORDERS: Array<{ order: Order; label: string; key: string }> = [
  { order: "follow", label: "Follow me", key: "1" },
  { order: "hold", label: "Hold here", key: "2" },
  { order: "charge", label: "Charge!", key: "3" },
];

export function createControls(): Controls {
  let fireHeld = false;
  let mouseFire = false;
  let acted = false;
  let turn = 0;
  let ordered: Order | null = null;
  let swapped = false;
  let touchStick = { x: 0, y: 0 };
  const keys = new Set<string>();

  const layer = el("div", "ar-touch");
  const left = el("div", "ar-zone ar-zone-left");
  const right = el("div", "ar-zone ar-zone-right");
  const base = el("div", "ar-stick");
  const knob = el("div", "ar-stick-knob");
  base.appendChild(knob);
  base.hidden = true;
  layer.append(left, right, base);

  const fireBtn = button("ar-fire", "Fire");
  const swapBtn = button("ar-swap", "");
  swapBtn.hidden = true;
  swapBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    swapped = true;
  });
  const actBtn = button("ar-act", "");
  actBtn.hidden = true;
  const orderRow = el("div", "ar-orders");
  orderRow.hidden = true;
  const orderBtns = ORDERS.map((o) => {
    const b = button("ar-order", o.label);
    b.dataset.order = o.order;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      ordered = o.order;
    });
    orderRow.append(b);
    return b;
  });
  document.body.append(layer, fireBtn, swapBtn, actBtn, orderRow);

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

  // A drag turns the camera; with a mouse, holding the button down also fires.
  const drags = new Map<number, number>();
  for (const zone of [right, left]) {
    zone.addEventListener("pointerdown", (e) => {
      if (zone === left && e.pointerType !== "mouse") return;
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      drags.set(e.pointerId, e.clientX);
      if (e.pointerType === "mouse") mouseFire = true;
    });
    zone.addEventListener("pointermove", (e) => {
      const x = drags.get(e.pointerId);
      if (x === undefined) return;
      turn += e.clientX - x;
      drags.set(e.pointerId, e.clientX);
    });
    const end = (e: PointerEvent): void => {
      drags.delete(e.pointerId);
      if (e.pointerType === "mouse") mouseFire = false;
    };
    zone.addEventListener("pointerup", end);
    zone.addEventListener("pointercancel", end);
    zone.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  fireBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    fireBtn.setPointerCapture(e.pointerId);
    fireHeld = true;
  });
  const release = (): void => {
    fireHeld = false;
  };
  fireBtn.addEventListener("pointerup", release);
  fireBtn.addEventListener("pointercancel", release);
  actBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    acted = true;
  });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === "e" || k === "enter") acted = true;
    if (k === "q" || k === "tab") {
      e.preventDefault();
      swapped = true;
    }
    const o = ORDERS.find((x) => x.key === k);
    if (o && !orderRow.hidden) ordered = o.order;
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => {
    keys.clear();
    fireHeld = mouseFire = false;
  });
  const held = (...names: string[]): boolean => names.some((n) => keys.has(n));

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
    firing: () => fireHeld || mouseFire || held(" ", "j"),
    takeAct() {
      const v = acted;
      acted = false;
      return v;
    },
    takeTurn() {
      let t = turn;
      turn = 0;
      if (held("arrowleft")) t -= 9;
      if (held("arrowright")) t += 9;
      return t;
    },
    takeOrder() {
      const o = ordered;
      ordered = null;
      return o;
    },
    takeSwap() {
      const v = swapped;
      swapped = false;
      return v;
    },
    weapon(label) {
      swapBtn.hidden = label === null || fireBtn.hidden;
      if (label !== null && swapBtn.textContent !== label) swapBtn.textContent = label;
    },
    offer(label) {
      actBtn.hidden = label === null;
      if (label !== null && actBtn.textContent !== label) actBtn.textContent = label;
    },
    orders(current) {
      orderRow.hidden = current === null;
      for (const b of orderBtns) b.classList.toggle("is-on", b.dataset.order === current);
    },
    fireLabel(text) {
      if (fireBtn.textContent !== text) fireBtn.textContent = text;
    },
    show(on) {
      layer.hidden = !on;
      fireBtn.hidden = !on;
      if (!on) swapBtn.hidden = true;
      if (!on) {
        actBtn.hidden = true;
        orderRow.hidden = true;
        fireHeld = mouseFire = false;
      }
    },
  };
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  return e;
}

function button(className: string, text: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = className;
  b.type = "button";
  b.textContent = text;
  return b;
}
