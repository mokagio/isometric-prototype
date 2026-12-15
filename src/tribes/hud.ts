import { BUILDINGS, canAfford, costText, ICONS, MENU, type BuildingKind, type Stock } from "./buildings";
import { SOLDIERS, UNITS, type Mode, type SoldierKind } from "./game";
import { MATERIALS } from "./world";

export interface Hud {
  setStock(stock: Stock, mode: Mode): void;
  setHearts(hp: number, max: number): void;
  setArmy(n: number, cap: number, villagers: number): void;
  /** Which way the nearest tribe still standing is, from where the camera looks, and how far; null hides it. */
  setPointer(angle: number | null, metres: number, name: string, colour: number): void;
  /** A line of help under the top bar: what to do next. */
  setHint(text: string | null): void;
  banner(title: string, sub?: string, seconds?: number): void;
  hurt(): void;
  title(saved: Record<Mode, boolean>, onGo: (mode: Mode, fresh: boolean) => void): void;
  buildMenu(stock: Stock, mode: Mode, onPick: (kind: BuildingKind | null) => void): void;
  barracks(why: (k: SoldierKind) => string | null, onTrain: (k: SoldierKind) => void, onClose: () => void, army: () => string): void;
  playing(on: boolean): void;
  update(dt: number): void;
}

export function createHud(): Hud {
  const corner = el("div", "ar-corner bt-corner");
  const stock = el("div", "bt-stock");
  const hearts = el("div", "bt-hearts");
  const army = el("div", "bt-army");
  corner.append(stock, hearts, army);
  const pointer = el("div", "bt-pointer");
  const arrow = el("span", "bt-arrow");
  arrow.textContent = "➤";
  const label = el("span", "");
  pointer.append(arrow, label);
  const hint = el("div", "bt-hint");
  const banner = el("div", "ar-banner");
  const bannerTitle = el("h2", "");
  const bannerSub = el("p", "");
  banner.append(bannerTitle, bannerSub);
  const hit = el("div", "ar-hit");
  document.body.append(corner, pointer, hint, banner, hit);
  let bannerLeft = 0;
  let hitLeft = 0;

  const panel = (inner: (card: HTMLElement, close: () => void) => void, wide = false): void => {
    const p = el("div", "ar-panel bt-panel");
    const card = el("div", wide ? "ar-card is-wide" : "ar-card");
    p.append(card);
    document.body.append(p);
    inner(card, () => p.remove());
  };
  const button = (cls: string, html: string, onClick: () => void, disabled = false): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.innerHTML = html;
    b.disabled = disabled;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick();
    });
    return b;
  };

  return {
    setStock(s, mode) {
      const html = MATERIALS.map((m) => `<span>${ICONS[m]} ${mode === "creative" ? "∞" : s[m]}</span>`).join("");
      if (stock.innerHTML !== html) stock.innerHTML = html;
    },
    setHearts(hp, max) {
      const text = "❤️".repeat(Math.max(0, Math.ceil(hp))) + "🤍".repeat(Math.max(0, max - Math.ceil(hp)));
      if (hearts.textContent !== text) hearts.textContent = text;
    },
    setArmy(n, cap, villagers) {
      const text = `⚔️ ${n}/${cap}  ·  🧑‍🌾 ${villagers}`;
      if (army.textContent !== text) army.textContent = text;
    },
    setPointer(angle, metres, name, colour) {
      pointer.hidden = angle === null || corner.hidden;
      if (angle === null) return;
      arrow.style.transform = `rotate(${angle - Math.PI / 2}rad)`;
      arrow.style.color = `#${colour.toString(16).padStart(6, "0")}`;
      const text = `${name} tribe · ${Math.round(metres)} m`;
      if (label.textContent !== text) label.textContent = text;
    },
    setHint(text) {
      hint.hidden = text === null || corner.hidden;
      if (text !== null && hint.textContent !== text) hint.textContent = text;
    },
    banner(title, sub = "", seconds = 2.6) {
      bannerTitle.textContent = title;
      bannerSub.textContent = sub;
      banner.classList.add("is-on");
      bannerLeft = seconds;
    },
    hurt() {
      hit.classList.add("is-on");
      hitLeft = 0.18;
    },
    title(saved, onGo) {
      panel((card, close) => {
        card.innerHTML = `
          <h1 class="ar-title bt-title">Block <span>Tribes</span></h1>
          <p class="ar-lede">Collect wood, stone, food, iron and gold. Build a town. Train an army and beat the colour tribes — the land goes on for ever, and the tribes further out are tougher.</p>`;
        const modes = el("div", "ar-eras");
        const pick = (mode: Mode, title: string, blurb: string): void => {
          const box = el("div", `bt-mode bt-mode-${mode}`);
          box.innerHTML = `<b>${title}</b><span>${blurb}</span>`;
          if (saved[mode]) {
            box.append(
              button("ar-go", "Carry on", () => {
                close();
                onGo(mode, false);
              }),
              button("ar-back", "New world", () => {
                close();
                onGo(mode, true);
              }),
            );
          } else
            box.append(
              button("ar-go", "Play", () => {
                close();
                onGo(mode, true);
              }),
            );
          modes.append(box);
        };
        pick("survival", "⚔️ Survival", "Start with nothing. Chop, mine and pick by hand; build houses for villagers to help; train soldiers and beat the tribes.");
        pick("creative", "🧱 Creative", "Everything is free and there's no fighting. Build whatever you like, wherever you like.");
        card.append(modes);
      }, true);
    },
    buildMenu(s, mode, onPick) {
      panel((card, close) => {
        card.innerHTML = `<p class="ar-kicker">Build</p><h1 class="ar-title bt-title">What shall we build?</h1>`;
        const grid = el("div", "bt-grid");
        for (const kind of MENU) {
          const def = BUILDINGS[kind];
          const ok = mode === "creative" || canAfford(s, def.cost);
          grid.append(
            button(
              `bt-pick${ok ? "" : " is-poor"}`,
              `<i>${def.icon}</i><b>${def.name}</b><em>${mode === "creative" ? "free" : costText(def.cost)}</em><span>${def.blurb}</span>`,
              () => {
                if (!ok) return;
                close();
                onPick(kind);
              },
              !ok,
            ),
          );
        }
        card.append(
          grid,
          button("ar-back", "Close", () => {
            close();
            onPick(null);
          }),
        );
      }, true);
    },
    barracks(why, onTrain, onClose, armyText) {
      panel((card, close) => {
        const head = el("div", "");
        const grid = el("div", "bt-grid");
        const fill = (): void => {
          head.innerHTML = `<p class="ar-kicker">Barracks</p><h1 class="ar-title bt-title">Train soldiers</h1><p class="ar-lede">${armyText()}</p>`;
          grid.replaceChildren(
            ...SOLDIERS.map((k) => {
              const def = UNITS[k];
              const no = why(k);
              return button(
                `bt-pick${no ? " is-poor" : ""}`,
                `<i>${def.icon}</i><b>${def.name}</b><em>${costText(def.cost)}</em><span>${no ?? `${def.hearts} hearts${def.ranged ? ", shoots arrows" : def.damage > 1 ? ", hits twice as hard" : ""}`}</span>`,
                () => {
                  if (why(k)) return;
                  onTrain(k);
                  fill();
                },
                !!no,
              );
            }),
          );
        };
        fill();
        card.append(
          head,
          grid,
          button("ar-back", "Done", () => {
            close();
            onClose();
          }),
        );
      }, true);
    },
    playing(on) {
      corner.hidden = !on;
      if (!on) {
        pointer.hidden = true;
        hint.hidden = true;
      }
    },
    update(dt) {
      if (bannerLeft > 0) {
        bannerLeft -= dt;
        if (bannerLeft <= 0) banner.classList.remove("is-on");
      }
      if (hitLeft > 0) {
        hitLeft -= dt;
        if (hitLeft <= 0) hit.classList.remove("is-on");
      }
    },
  };
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}
