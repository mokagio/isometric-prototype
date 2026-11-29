export type Mode = "street" | "chase";

export interface Hud {
  /** The corner: a row of hearts or the clock, then the round, then what is left. */
  setCorner(top: string, round: string, info: string): void;
  setGoal(text: string): void;
  /** Which way the goal is from where the camera looks, how far, and its icon. */
  setPointer(angle: number, metres: number, icon: string, above: boolean): void;
  banner(title: string, sub?: string, seconds?: number): void;
  hit(): void;
  title(rounds: Record<Mode, number>, onPick: (mode: Mode) => void): void;
  result(won: boolean, title: string, lines: string[], onNext: () => void, onMenu: () => void): void;
  /** The poop bazooka's own button, in the dog's game. */
  showBazooka(on: boolean, ready: boolean): void;
  /** The bazooka button, or B, is held down, or was tapped since the last look. */
  bazookaHeld(): boolean;
  playing(on: boolean): void;
  update(dt: number): void;
}

export function createHud(): Hud {
  const corner = el("div", "ar-corner");
  const top = el("div", "ar-hearts");
  const round = el("div", "ar-rank");
  const info = el("div", "ar-count");
  corner.append(top, round, info);
  const pointer = el("div", "ml-pointer");
  const icon = el("span", "");
  const arrow = el("span", "ml-arrow");
  arrow.textContent = "➤";
  const far = el("span", "");
  pointer.append(icon, arrow, far);
  const goal = el("div", "ar-goal");
  const banner = el("div", "ar-banner");
  const bannerTitle = el("h2", "");
  const bannerSub = el("p", "");
  banner.append(bannerTitle, bannerSub);
  const red = el("div", "ar-hit");
  const bazooka = document.createElement("button");
  bazooka.type = "button";
  bazooka.className = "ml-bazooka";
  bazooka.innerHTML = "💩<span>Bazooka</span>";
  bazooka.hidden = true;
  let bazookaDown = false;
  let bKey = false;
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
  document.body.append(red, corner, pointer, goal, banner, bazooka);

  let bannerLeft = 0;
  let hitLeft = 0;

  const panel = (inner: (card: HTMLElement, close: () => void) => void): void => {
    const p = el("div", "ar-panel");
    const card = el("div", "ar-card");
    p.append(card);
    document.body.append(p);
    inner(card, () => p.remove());
  };
  const button = (text: string, cls: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.innerHTML = text;
    b.addEventListener("click", onClick);
    return b;
  };

  return {
    setCorner(t, r, i) {
      if (top.innerHTML !== t) top.innerHTML = t;
      if (round.textContent !== r) round.textContent = r;
      if (info.textContent !== i) info.textContent = i;
    },
    setGoal(text) {
      if (goal.textContent !== text) goal.textContent = text;
    },
    setPointer(angle, metres, what, above) {
      arrow.style.transform = `rotate(${angle - Math.PI / 2}rad)`;
      if (icon.textContent !== what) icon.textContent = what;
      const text = `${Math.round(metres)} m${above ? " ⬆ on a roof" : ""}`;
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
    title(rounds, onPick) {
      panel((card, close) => {
        card.classList.add("is-wide");
        card.innerHTML = `<h1 class="ar-title ml-title">📬 Special <span>Delivery</span></h1><p class="ar-lede">Who do you want to be?</p>`;
        const row = el("div", "ar-eras");
        row.append(
          button(`<b>📮 The Mailman</b><span>Post the letters without the dogs catching you.</span><em>Round ${rounds.street + 1}</em>`, "ar-era ml-mode-street", () => {
            close();
            onPick("street");
          }),
          button(`<b>🐕 The Dog</b><span>Chase the mailman all over town: over the roofs, and in cars!</span><em>Round ${rounds.chase + 1}</em>`, "ar-era ml-mode-chase", () => {
            close();
            onPick("chase");
          }),
        );
        card.append(row);
      });
    },
    result(won, title, lines, onNext, onMenu) {
      panel((card, close) => {
        card.innerHTML = `<h1 class="ar-title ${won ? "is-won" : "is-lost"}">${title}</h1>${lines.map((l) => `<p class="ar-lede">${l}</p>`).join("")}`;
        card.append(
          button(won ? "Next round" : "Try again", "ar-go", () => {
            close();
            onNext();
          }),
          button("Change who you are", "ar-back", () => {
            close();
            onMenu();
          }),
        );
      });
    },
    showBazooka(on, ready) {
      bazooka.hidden = !on;
      bazooka.classList.toggle("is-loading", !ready);
      if (!on) bazookaDown = false;
    },
    bazookaHeld() {
      const on = !bazooka.hidden && (bazookaDown || bKey || tapped);
      tapped = false;
      return on;
    },
    playing(on) {
      corner.hidden = !on;
      goal.hidden = !on;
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
