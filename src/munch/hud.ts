export type Mode = "thief" | "mascot";

export interface Hud {
  setCorner(points: number, level: string, count: string, anger: number | null): void;
  setHint(text: string): void;
  hiding(on: boolean): void;
  /** The red flash and shake of a jump scare. */
  scare(): void;
  banner(title: string, sub?: string, seconds?: number): void;
  title(levels: Record<Mode, number>, points: number, onPick: (m: Mode) => void): void;
  result(won: boolean, title: string, lines: string[], next: string, onNext: () => void, onMenu: () => void): void;
  playing(on: boolean): void;
  update(dt: number): void;
}

export function createHud(): Hud {
  const corner = el("div", "ar-corner");
  const points = el("div", "mn-points");
  const level = el("div", "ar-rank");
  const count = el("div", "ar-count");
  const anger = el("div", "mn-anger");
  corner.append(points, level, count, anger);
  const hint = el("div", "ar-goal");
  const banner = el("div", "ar-banner");
  const bannerTitle = el("h2", "");
  const bannerSub = el("p", "");
  banner.append(bannerTitle, bannerSub);
  const dark = el("div", "mn-dark");
  const hide = el("div", "mn-hide");
  hide.innerHTML = "<p>Hiding… keep still.</p>";
  hide.hidden = true;
  const flash = el("div", "mn-flash");
  document.body.append(dark, hide, flash, corner, hint, banner);

  let bannerLeft = 0;
  let flashLeft = 0;

  const panel = (inner: (card: HTMLElement, close: () => void) => void): void => {
    const p = el("div", "ar-panel mn-panel");
    const card = el("div", "ar-card mn-card");
    p.append(card);
    document.body.append(p);
    inner(card, () => p.remove());
  };
  const button = (html: string, cls: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.innerHTML = html;
    b.addEventListener("click", onClick);
    return b;
  };

  return {
    setCorner(p, l, c, a) {
      const text = `⭐ ${p}`;
      if (points.textContent !== text) points.textContent = text;
      if (level.textContent !== l) level.textContent = l;
      if (count.textContent !== c) count.textContent = c;
      anger.hidden = a === null;
      if (a !== null) {
        const html = `😠 <i><b style="width:${Math.round(a * 100)}%"></b></i>`;
        if (anger.innerHTML !== html) anger.innerHTML = html;
      }
    },
    setHint(text) {
      if (hint.textContent !== text) hint.textContent = text;
      hint.hidden = !text;
    },
    hiding(on) {
      hide.hidden = !on;
    },
    scare() {
      flash.classList.add("is-on");
      document.body.classList.add("mn-shake");
      flashLeft = 0.6;
    },
    banner(title, sub = "", seconds = 2.6) {
      bannerTitle.textContent = title;
      bannerSub.textContent = sub;
      banner.classList.add("is-on");
      bannerLeft = seconds;
    },
    title(levels, total, onPick) {
      panel((card, close) => {
        card.classList.add("is-wide");
        card.innerHTML = `<h1 class="ar-title mn-title">Midnight <span>Munchies</span></h1><p class="ar-lede">The restaurant is closed. The lights are low. The mascots are still here.</p>${total > 0 ? `<p class="ar-lede">⭐ ${total} points so far</p>` : ""}`;
        const row = el("div", "ar-eras");
        row.append(
          button(`<b>🍟 The Thief</b><span>Sneak in and steal the food. Every grab makes the mascots angrier. Hide under tables, in the toilets, in the cupboard.</span><em>Level ${levels.thief + 1} of 30</em>`, "ar-era mn-mode-thief", () => {
            close();
            onPick("thief");
          }),
          button(`<b>🍔 The Mascot</b><span>Be Big Bun. Kids are sneaking in for the food: catch them before they get out!</span><em>Night ${levels.mascot + 1} of 30</em>`, "ar-era mn-mode-mascot", () => {
            close();
            onPick("mascot");
          }),
        );
        card.append(row);
      });
    },
    result(won, title, lines, next, onNext, onMenu) {
      panel((card, close) => {
        card.innerHTML = `<h1 class="ar-title ${won ? "is-won" : "is-lost"}">${title}</h1>${lines.map((l) => `<p class="ar-lede">${l}</p>`).join("")}`;
        card.append(
          button(next, "ar-go", () => {
            close();
            onNext();
          }),
          button("Back to the door", "ar-back", () => {
            close();
            onMenu();
          }),
        );
      });
    },
    playing(on) {
      corner.hidden = !on;
      hint.hidden = !on;
      dark.hidden = !on;
      if (!on) hide.hidden = true;
    },
    update(dt) {
      if (bannerLeft > 0) {
        bannerLeft -= dt;
        if (bannerLeft <= 0) banner.classList.remove("is-on");
      }
      if (flashLeft > 0) {
        flashLeft -= dt;
        if (flashLeft <= 0) {
          flash.classList.remove("is-on");
          document.body.classList.remove("mn-shake");
        }
      }
    },
  };
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}
