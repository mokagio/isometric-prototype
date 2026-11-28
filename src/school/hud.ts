import { BANDS, HAIRS, SHIRTS, SKINS, STYLES, type Look } from "./look";

export interface Hud {
  setGoal(text: string): void;
  /** Hearts, or null to hide them outside a fight. */
  setHearts(have: number | null, max: number): void;
  /** How near the bully is to saying sorry, 0..1, or null to hide the bar. */
  setSorry(share: number | null): void;
  banner(title: string, sub?: string, seconds?: number): void;
  /** Show lines in the speech box, replacing any still showing; each stays a few seconds or until tapped. */
  say(name: string, lines: string[]): void;
  talking(): boolean;
  /** What is in hand, as an icon in the corner. */
  setCarry(icon: string | null): void;
  openCreator(look: Look, onChange: (look: Look) => void, onDone: () => void): void;
  onDressUp(handler: () => void): void;
  update(dt: number): void;
}

const LINE_TIME = 3.4;

export function createHud(): Hud {
  const corner = el("div", "sc-corner");
  const hearts = el("div", "sc-hearts");
  hearts.hidden = true;
  const carry = el("div", "sc-carry");
  carry.hidden = true;
  const dress = document.createElement("button");
  dress.className = "sc-dress";
  dress.type = "button";
  dress.textContent = "👕 Look";
  corner.append(hearts, carry, dress);

  const goal = el("div", "sc-goal");
  const sorry = el("div", "sc-sorry");
  sorry.innerHTML = `<span class="sc-sorry-name">Bully</span><span class="sc-sorry-bar"><span></span></span><span class="sc-sorry-end">says sorry</span>`;
  sorry.hidden = true;
  const sorryFill = sorry.querySelector<HTMLElement>(".sc-sorry-bar > span")!;

  const banner = el("div", "sc-banner");
  const bannerTitle = el("h2", "");
  const bannerSub = el("p", "");
  banner.append(bannerTitle, bannerSub);

  const speech = el("div", "sc-speech");
  speech.hidden = true;
  const speaker = el("b", "sc-speaker");
  const words = el("p", "");
  speech.append(speaker, words);

  document.body.append(corner, goal, sorry, banner, speech);

  let bannerLeft = 0;
  const queue: Array<{ name: string; text: string }> = [];
  let lineLeft = 0;
  const nextLine = (): void => {
    const line = queue.shift();
    if (!line) {
      speech.hidden = true;
      return;
    }
    speaker.textContent = line.name;
    words.textContent = line.text;
    speech.hidden = false;
    lineLeft = LINE_TIME + line.text.length * 0.02;
  };
  speech.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    nextLine();
  });

  let dressHandler: (() => void) | null = null;
  dress.addEventListener("click", () => dressHandler?.());

  return {
    setGoal(text) {
      if (goal.textContent !== text) goal.textContent = text;
    },
    setHearts(have, max) {
      hearts.hidden = have === null;
      if (have === null) return;
      const html = Array.from({ length: max }, (_, i) => `<span class="sc-heart${i < have ? "" : " is-empty"}">♥</span>`).join("");
      if (hearts.innerHTML !== html) hearts.innerHTML = html;
    },
    setSorry(share) {
      sorry.hidden = share === null;
      if (share !== null) sorryFill.style.width = `${Math.round(share * 100)}%`;
    },
    banner(title, sub = "", seconds = 2.4) {
      bannerTitle.textContent = title;
      bannerSub.textContent = sub;
      banner.classList.add("is-on");
      bannerLeft = seconds;
    },
    say(name, lines) {
      // Whatever just happened is what matters: it talks over anything still being said.
      queue.length = 0;
      for (const text of lines) queue.push({ name, text });
      nextLine();
    },
    talking: () => !speech.hidden,
    setCarry(icon) {
      carry.hidden = icon === null;
      if (icon !== null && carry.textContent !== icon) carry.textContent = icon;
    },
    openCreator(look, onChange, onDone) {
      let current = look;
      const panel = el("div", "sc-panel");
      const card = el("div", "sc-card");
      card.innerHTML = `<h1 class="sc-title">Who are you?</h1><p class="sc-lede">Make your own kid, then head out to the playground.</p>`;
      const row = (title: string, key: keyof Look, swatches: ReadonlyArray<number | null | string>): void => {
        const h = el("h3", "");
        h.textContent = title;
        const list = el("div", "sc-swatches");
        swatches.forEach((s, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "sc-swatch";
          if (typeof s === "number") b.style.background = `#${s.toString(16).padStart(6, "0")}`;
          else if (s === null) b.textContent = "None";
          else b.textContent = s;
          if (typeof s !== "number") b.classList.add("is-word");
          b.setAttribute("aria-label", `${title} ${i + 1}`);
          b.classList.toggle("is-picked", current[key] === i);
          b.addEventListener("click", () => {
            current = { ...current, [key]: i };
            for (const sib of list.children) sib.classList.remove("is-picked");
            b.classList.add("is-picked");
            onChange(current);
          });
          list.append(b);
        });
        card.append(h, list);
      };
      row("Skin", "skin", SKINS);
      row("Hair", "hair", HAIRS);
      row("Hair style", "style", STYLES.map((s) => (s === "bald" ? "Shaved" : s[0]!.toUpperCase() + s.slice(1))));
      row("Jumper", "shirt", SHIRTS);
      row("Headband", "band", BANDS);
      const go = document.createElement("button");
      go.type = "button";
      go.className = "sc-go";
      go.textContent = "Let's go!";
      go.addEventListener("click", () => {
        panel.remove();
        onDone();
      });
      card.append(go);
      panel.append(card);
      document.body.append(panel);
    },
    onDressUp(handler) {
      dressHandler = handler;
    },
    update(dt) {
      if (bannerLeft > 0) {
        bannerLeft -= dt;
        if (bannerLeft <= 0) banner.classList.remove("is-on");
      }
      if (!speech.hidden) {
        lineLeft -= dt;
        if (lineLeft <= 0) nextLine();
      }
    },
  };
}

function el(tag: string, className: string): HTMLElement {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}
