import type { Level } from "./city";

export interface Hud {
  setGoal(text: string): void;
  setHearts(have: number, max: number): void;
  /** The car you are in, as a row of metal hearts under your own, or null on foot. */
  setMetal(have: number, max: number, driving: boolean): void;
  setLevel(level: Level): void;
  setCount(zombies: number): void;
  /** Where the helicopter is from you: an arrow turned to the screen and the metres left. */
  setPointer(angle: number, metres: number): void;
  banner(title: string, sub?: string, seconds?: number): void;
  hit(): void;
  title(best: number, onGo: () => void): void;
  result(won: boolean, lines: string[], onNext: () => void): void;
  playing(on: boolean): void;
  update(dt: number): void;
}

export function createHud(): Hud {
  const corner = el("div", "ar-corner");
  const hearts = el("div", "ar-hearts");
  const metal = el("div", "ar-metal");
  metal.hidden = true;
  const level = el("div", "ar-rank");
  const count = el("div", "ar-count");
  corner.append(hearts, metal, level, count);

  const pointer = el("div", "zc-pointer");
  const arrow = el("span", "zc-arrow");
  arrow.textContent = "➤";
  const far = el("span", "");
  pointer.append(el("span", ""), arrow, far);
  pointer.firstChild!.textContent = "🚁";

  const goal = el("div", "ar-goal");
  const banner = el("div", "ar-banner");
  const bannerTitle = el("h2", "");
  const bannerSub = el("p", "");
  banner.append(bannerTitle, bannerSub);
  const red = el("div", "ar-hit");
  const crosshair = el("div", "ar-cross");
  document.body.append(red, crosshair, corner, pointer, goal, banner);

  let bannerLeft = 0;
  let hitLeft = 0;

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
  const heartRow = (have: number, max: number): string => Array.from({ length: max }, (_, i) => `<span class="ar-heart${i < have ? "" : " is-empty"}">♥</span>`).join("");

  return {
    setGoal(text) {
      if (goal.textContent !== text) goal.textContent = text;
    },
    setHearts(have, max) {
      const html = heartRow(have, max);
      if (hearts.innerHTML !== html) hearts.innerHTML = html;
    },
    setMetal(have, max, driving) {
      metal.hidden = !driving;
      if (!driving) return;
      const html = `<span class="ar-metal-name">🚗 Car</span>${heartRow(have, max)}`;
      if (metal.innerHTML !== html) metal.innerHTML = html;
    },
    setLevel(l) {
      const text = `🏙️ City ${l.n + 1} · ${l.name}`;
      if (level.textContent !== text) level.textContent = text;
    },
    setCount(n) {
      const text = `🧟 ${n} nearby`;
      if (count.textContent !== text) count.textContent = text;
    },
    setPointer(angle, metres) {
      arrow.style.transform = `rotate(${angle - Math.PI / 2}rad)`;
      const text = `${Math.round(metres)} m`;
      if (far.textContent !== text) far.textContent = text;
    },
    banner(title, sub = "", seconds = 2.6) {
      bannerTitle.textContent = title;
      bannerSub.textContent = sub;
      banner.classList.add("is-on");
      bannerLeft = seconds;
    },
    hit() {
      hitLeft = 0.35;
      red.classList.add("is-on");
    },
    title(best, onGo) {
      panel((card, close) => {
        card.innerHTML = `
          <h1 class="ar-title zc-title">Zombie <span>City</span></h1>
          <p class="ar-lede">The city is full of zombies. A rescue helicopter is waiting on the roof of the world — well, on a helipad at the far north end. Get there alive.</p>
          <ul class="ar-brief">
            <li>🔫 Shoot zombies. Every shot is loud, and loud brings more of them.</li>
            <li>📦 Walk into supply crates in the shops and car parks for a shotgun, a machine gun, grenades and medkits.</li>
            <li>🚗 Jump in a car to run zombies over. Big ones will stop it dead. In a car, Fire honks the horn.</li>
            <li>🏃 Runners are fast, but you are faster. Keep moving!</li>
          </ul>`;
        card.append(
          bigButton(best > 0 ? `Play city ${best + 1}` : "Play", () => {
            close();
            onGo();
          }),
        );
      });
    },
    result(won, lines, onNext) {
      panel((card, close) => {
        card.innerHTML = `<h1 class="ar-title ${won ? "is-won" : "is-lost"}">${won ? "You escaped!" : "Game over"}</h1>${lines.map((l) => `<p class="ar-lede">${l}</p>`).join("")}`;
        card.append(
          bigButton(won ? "Next city" : "Try again", () => {
            close();
            onNext();
          }),
        );
      });
    },
    playing(on) {
      corner.hidden = !on;
      goal.hidden = !on;
      crosshair.hidden = !on;
      pointer.hidden = !on;
    },
    update(dt) {
      if (bannerLeft > 0) {
        bannerLeft -= dt;
        if (bannerLeft <= 0) banner.classList.remove("is-on");
      }
      if (hitLeft > 0) {
        hitLeft -= dt;
        if (hitLeft <= 0) red.classList.remove("is-on");
      }
    },
  };
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}
