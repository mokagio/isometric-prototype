import type { Thing } from "./farm";

export interface Hud {
  setPoop(poop: number, max: number, weapon: string | null): void;
  setLevel(n: number, levels: number, thing: Thing, holding: boolean): void;
  /** Which way the goal is from where the camera looks, and how far. */
  setPointer(angle: number, metres: number, home: boolean): void;
  /** A farmer has seen you: a red warning until they lose you. */
  setAlarm(on: boolean): void;
  /** What to do in the dungeon room the bunny is in, or null out of the dungeon. */
  setDungeon(hint: string | null): void;
  banner(title: string, sub?: string, seconds?: number): void;
  shout(): void;
  title(level: number, levels: number, onGo: () => void): void;
  result(title: string, lines: string[], button: string, onNext: () => void): void;
  /** The bazooka's own fire button, shown once it has been found. */
  showBazooka(on: boolean): void;
  /** The bazooka button, or B, is held down. */
  bazookaHeld(): boolean;
  playing(on: boolean): void;
  update(dt: number): void;
}

export function createHud(): Hud {
  const corner = el("div", "ar-corner");
  const poop = el("div", "bn-carrots");
  const level = el("div", "ar-rank");
  corner.append(poop, level);
  const pointer = el("div", "bn-pointer");
  const target = el("span", "");
  const arrow = el("span", "bn-arrow");
  arrow.textContent = "➤";
  const far = el("span", "");
  pointer.append(target, arrow, far);
  const alarm = el("div", "bn-alarm");
  alarm.textContent = "! The farmer sees you — hide behind a hedge or dive down a hole!";
  alarm.hidden = true;
  const dig = el("div", "bn-dig");
  const digText = el("p", "");
  dig.append(digText);
  dig.hidden = true;
  const shout = el("div", "bn-shout");
  shout.textContent = "GET OFF MY LAWN!";
  const banner = el("div", "ar-banner");
  const bannerTitle = el("h2", "");
  const bannerSub = el("p", "");
  banner.append(bannerTitle, bannerSub);
  const bazooka = document.createElement("button");
  bazooka.type = "button";
  bazooka.className = "bn-bazooka";
  bazooka.innerHTML = "🚀<span>Bazooka</span>";
  bazooka.hidden = true;
  let bazookaDown = false;
  let bKey = false;
  /** A tap quicker than a frame still fires once. */
  let tapped = false;
  bazooka.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    bazookaDown = true;
    tapped = true;
    bazooka.setPointerCapture(e.pointerId);
  });
  for (const ev of ["pointerup", "pointercancel"] as const) bazooka.addEventListener(ev, () => (bazookaDown = false));
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() !== "b") return;
    bKey = true;
    tapped = true;
  });
  window.addEventListener("keyup", (e) => {
    if (e.key.toLowerCase() === "b") bKey = false;
  });
  window.addEventListener("blur", () => (bazookaDown = bKey = false));
  document.body.append(corner, pointer, alarm, dig, shout, banner, bazooka);

  let bannerLeft = 0;
  let shoutLeft = 0;

  const panel = (inner: (card: HTMLElement, close: () => void) => void): void => {
    const p = el("div", "ar-panel");
    const card = el("div", "ar-card");
    p.append(card);
    document.body.append(p);
    inner(card, () => p.remove());
  };
  const bigButton = (text: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ar-go";
    b.textContent = text;
    b.addEventListener("click", onClick);
    return b;
  };

  return {
    setPoop(n, max, weapon) {
      const text = `💩 ${n}/${max}${weapon ? ` · ${weapon}` : " · find a weapon!"}`;
      if (poop.textContent !== text) poop.textContent = text;
    },
    setLevel(n, levels, thing, holding) {
      const text = `Level ${n + 1}/${levels}: ${thing.icon} ${holding ? "Bring it home!" : `You want the ${thing.name}`}`;
      if (level.textContent !== text) level.textContent = text;
    },
    setPointer(angle, metres, home) {
      arrow.style.transform = `rotate(${angle - Math.PI / 2}rad)`;
      const icon = home ? "🏠" : "🎯";
      if (target.textContent !== icon) target.textContent = icon;
      const text = `${Math.round(metres)} m`;
      if (far.textContent !== text) far.textContent = text;
    },
    setAlarm(on) {
      alarm.hidden = !on;
    },
    setDungeon(hint) {
      dig.hidden = hint === null;
      pointer.hidden = hint !== null || corner.hidden;
      if (hint !== null && digText.textContent !== hint) digText.textContent = hint;
    },
    banner(title, sub = "", seconds = 2.6) {
      bannerTitle.textContent = title;
      bannerSub.textContent = sub;
      banner.classList.add("is-on");
      bannerLeft = seconds;
    },
    shout() {
      shout.classList.add("is-on");
      shoutLeft = 2.2;
    },
    title(n, levels, onGo) {
      panel((card, close) => {
        card.innerHTML = `
          <h1 class="ar-title bn-title">🐰 Carrot <span>Thief</span></h1>
          <p class="ar-lede">You are a bunny, and the farm is full of carrots. The farmer is big and angry and wants you off his lawn. ${levels} levels, each harder than the last.</p>
          <ul class="ar-brief">
            <li>🎯 Every level there is something you want. Steal it and bring it home to your burrow 🏠.</li>
            <li>🥕 Eat carrots to make poop 💩.</li>
            <li>🔫 Find the poop pistol and the poop bazooka 🚀 on the farm.</li>
            <li>🥕 Throw a carrot near the farmer to distract him. While he stares at it, shoot him with poop until his health runs out!</li>
            <li>⚠️ Shoot him when he isn't distracted and he sprints after you — faster than you can hop.</li>
            <li>🕳️ Dive down a burrow hole and pop out of another, far from the farmer.</li>
            <li>🌳 He can't see you behind hedges. If he catches you, it's the dungeon: pull levers, find keys and dodge the rats to reach the way-out hole!</li>
          </ul>`;
        card.append(
          bigButton(n > 0 ? `Level ${n + 1}` : "Hop to it!", () => {
            close();
            onGo();
          }),
        );
      });
    },
    result(title, lines, button, onNext) {
      panel((card, close) => {
        card.innerHTML = `<h1 class="ar-title is-won">${title}</h1>${lines.map((l) => `<p class="ar-lede">${l}</p>`).join("")}`;
        card.append(
          bigButton(button, () => {
            close();
            onNext();
          }),
        );
      });
    },
    showBazooka(on) {
      bazooka.hidden = !on;
      if (!on) bazookaDown = false;
    },
    bazookaHeld() {
      const on = !bazooka.hidden && (bazookaDown || bKey || tapped);
      tapped = false;
      return on;
    },
    playing(on) {
      corner.hidden = !on;
      pointer.hidden = !on;
      if (!on) alarm.hidden = true;
    },
    update(dt) {
      if (bannerLeft > 0) {
        bannerLeft -= dt;
        if (bannerLeft <= 0) banner.classList.remove("is-on");
      }
      if (shoutLeft > 0) {
        shoutLeft -= dt;
        if (shoutLeft <= 0) shout.classList.remove("is-on");
      }
    },
  };
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}
