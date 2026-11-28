import { ERA_NAMES, ERAS, missionAt, MOORED, type Era, type Mission, type VehicleKind } from "./missions";
import { rankName, squadSize } from "./ranks";
import type { Save } from "./save";
import { SPECS } from "./vehicles";
import { WEAPONS, type WeaponId } from "./weapons";

export interface Hud {
  setGoal(text: string): void;
  setHearts(have: number, max: number): void;
  /** The vehicle you are in, as a row of metal hearts under your own, or null on foot. */
  setMetal(label: string | null, have: number, max: number): void;
  setRank(wins: number): void;
  /** How many red are still standing, and whether you have their flag. */
  setCount(red: number, flag: boolean): void;
  banner(title: string, sub?: string, seconds?: number): void;
  hit(): void;
  /** The era picker: two campaigns, each showing its rank and next mission. */
  pickEra(save: Save, onPick: (era: Era) => void): void;
  brief(m: Mission, wins: number, onGo: () => void, onBack: () => void): void;
  result(won: boolean, lines: string[], onNext: () => void, onMenu: () => void): void;
  onMissions(handler: () => void): void;
  onSupply(handler: () => void): void;
  /** A hangar's or garage's choice: every vehicle in it, ready, being repaired or not unlocked yet; picking one closes it. */
  hangar(shed: "hangar" | "garage", options: Array<{ kind: VehicleKind; name: string; wait: number; locked: boolean }>, onPick: (kind: VehicleKind | null) => void): void;
  /** The supply panel: every weapon carried, the one in hand marked; picking one closes it. */
  supply(pack: Array<{ weapon: WeaponId; ammo: number | null }>, held: number, onPick: (i: number | null) => void): void;
  /** Hide the in-mission corner while a panel is up. */
  playing(on: boolean): void;
  update(dt: number): void;
}

const THEME_ICON: Record<string, string> = { fields: "🌾", beach: "🏝️", town: "🏘️", snow: "❄️", desert: "🏜️", forest: "🌲" };
const VEHICLE_ICON: Record<string, string> = { jeep: "🚙", tank: "🛡️", heli: "🚁", plane: "✈️", boat: "🚤", ship: "🚢", sub: "🐋" };

export function createHud(): Hud {
  const corner = el("div", "ar-corner");
  const topRow = el("div", "ar-toprow");
  const hearts = el("div", "ar-hearts");
  const supplyBtn = document.createElement("button");
  supplyBtn.type = "button";
  supplyBtn.className = "ar-supply";
  supplyBtn.textContent = "🎒 Supplies";
  topRow.append(hearts, supplyBtn);
  const metal = el("div", "ar-metal");
  metal.hidden = true;
  const rank = el("div", "ar-rank");
  const count = el("div", "ar-count");
  const missions = document.createElement("button");
  missions.type = "button";
  missions.className = "ar-missions";
  missions.textContent = "⚑ Missions";
  corner.append(topRow, metal, rank, count, missions);

  const goal = el("div", "ar-goal");
  const banner = el("div", "ar-banner");
  const bannerTitle = el("h2", "");
  const bannerSub = el("p", "");
  banner.append(bannerTitle, bannerSub);
  const red = el("div", "ar-hit");
  const crosshair = el("div", "ar-cross");
  document.body.append(red, crosshair, corner, goal, banner);

  let bannerLeft = 0;
  let hitLeft = 0;
  let missionsHandler: (() => void) | null = null;
  let supplyHandler: (() => void) | null = null;
  supplyBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    supplyHandler?.();
  });
  missions.addEventListener("click", () => missionsHandler?.());

  const panel = (inner: (card: HTMLElement, close: () => void) => void): void => {
    const p = el("div", "ar-panel");
    const card = el("div", "ar-card");
    p.append(card);
    document.body.append(p);
    inner(card, () => p.remove());
  };
  const bigButton = (text: string, cls = "ar-go"): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = text;
    return b;
  };

  return {
    setGoal(text) {
      if (goal.textContent !== text) goal.textContent = text;
    },
    setHearts(have, max) {
      const html = Array.from({ length: max }, (_, i) => `<span class="ar-heart${i < have ? "" : " is-empty"}">♥</span>`).join("");
      if (hearts.innerHTML !== html) hearts.innerHTML = html;
    },
    setMetal(label, have, max) {
      metal.hidden = label === null;
      if (label === null) return;
      const html = `<span class="ar-metal-name">${label}</span>` + Array.from({ length: max }, (_, i) => `<span class="ar-heart${i < have ? "" : " is-empty"}">♥</span>`).join("");
      if (metal.innerHTML !== html) metal.innerHTML = html;
    },
    setRank(wins) {
      const n = squadSize(wins);
      const text = `★ ${rankName(wins)}${n > 0 ? ` · ${n} soldier${n === 1 ? "" : "s"}` : ""}`;
      if (rank.textContent !== text) rank.textContent = text;
    },
    setCount(n, flag) {
      const text = `${flag ? "⚑ Flag taken · " : ""}${n} red left`;
      if (count.textContent !== text) count.textContent = text;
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
    pickEra(save, onPick) {
      panel((card, close) => {
        card.classList.add("is-wide");
        card.innerHTML = `<h1 class="ar-title">Red <span>vs</span> Blue</h1><p class="ar-lede">Sneak into the red base, grab their flag, and bring it home. Win missions to get promoted and command your own soldiers.</p>`;
        const row = el("div", "ar-eras");
        for (const era of ERAS) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `ar-era ar-era-${era}`;
          const next = missionAt(era, save[era]);
          b.innerHTML = `<b>${ERA_NAMES[era]}</b><span>${era === "ww2" ? "Rifles, Shermans, propeller planes" : "Assault rifles, helicopters, jets"}</span><em>★ ${rankName(save[era])} · next: ${next.name}</em>`;
          b.addEventListener("click", () => {
            close();
            onPick(era);
          });
          row.append(b);
        }
        card.append(row);
      });
    },
    brief(m, wins, onGo, onBack) {
      panel((card, close) => {
        const squad = squadSize(wins);
        card.innerHTML = `
          <p class="ar-kicker">${ERA_NAMES[m.era]} · Mission ${m.n + 1}</p>
          <h1 class="ar-title">${THEME_ICON[m.theme] ?? ""} ${m.name}</h1>
          <ul class="ar-brief">
            <li>Capture the <b class="is-red">red flag</b> and carry it back to your <b class="is-blue">blue flag</b>.</li>
            <li>${m.guards} red soldiers${m.redTanks ? `, ${m.redTanks} red tank${m.redTanks === 1 ? "" : "s"}` : ""}${m.redShips ? ` and ${m.redShips === 1 ? "a warship" : `${m.redShips} warships`}${m.redSubs ? " and submarines" : ""} out at sea` : ""} guard it. Watch out: red will try to steal <b class="is-blue">your</b> flag too.</li>
            <li>Hurt? The medic tent ✚ in your camp heals you and your soldiers.</li>
            <li>${squad > 0 ? `You are a ${rankName(wins)}: ${squad} soldier${squad === 1 ? "" : "s"} follow your orders.` : "You are a Private, on your own. Win to get promoted and get soldiers to command."}</li>
            <li>By your base: ${m.vehicles.filter((v) => !MOORED.includes(v)).map((v) => `${VEHICLE_ICON[v]} ${SPECS[v].label}`).join(" · ")} in the garage and the hangar, and a ${VEHICLE_ICON.boat} gunboat, a ${VEHICLE_ICON.ship} warship and a ${VEHICLE_ICON.sub} submarine at the docks. A river runs across the middle: cross it on a bridge, or sail up it.</li>
          </ul>`;
        const go = bigButton("Go!");
        go.addEventListener("click", () => {
          close();
          onGo();
        });
        const back = bigButton("Back", "ar-back");
        back.addEventListener("click", () => {
          close();
          onBack();
        });
        card.append(go, back);
      });
    },
    result(won, lines, onNext, onMenu) {
      panel((card, close) => {
        card.innerHTML = `<h1 class="ar-title ${won ? "is-won" : "is-lost"}">${won ? "Mission complete!" : "Mission failed"}</h1>${lines.map((l) => `<p class="ar-lede">${l}</p>`).join("")}`;
        const next = bigButton(won ? "Next mission" : "Try again");
        next.addEventListener("click", () => {
          close();
          onNext();
        });
        const menu = bigButton("Missions", "ar-back");
        menu.addEventListener("click", () => {
          close();
          onMenu();
        });
        card.append(next, menu);
      });
    },
    onMissions(handler) {
      missionsHandler = handler;
    },
    onSupply(handler) {
      supplyHandler = handler;
    },
    hangar(shed, options, onPick) {
      panel((card, close) => {
        card.innerHTML =
          shed === "hangar"
            ? `<h1 class="ar-title">✈ Aircraft Hangar</h1><p class="ar-lede">Choose what to fly. The roof opens and up you go. Find 🔧 upgrade barrels to make them better.</p>`
            : `<h1 class="ar-title">🛡️ Garage</h1><p class="ar-lede">Choose what to drive out of the doors. Find 🔧 upgrade barrels to make them better.</p>`;
        const grid = el("div", "ar-kit");
        for (const o of options) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ar-kit-item";
          b.disabled = o.wait > 0 || o.locked;
          const note = o.locked ? "🔒 Win more missions" : o.wait > 0 ? `🔧 Repairing… ${o.wait}s` : "Ready";
          b.innerHTML = `<span class="ar-kit-icon">${VEHICLE_ICON[o.kind]}</span><b>${o.name}</b><span class="ar-kit-ammo">${note}</span>`;
          b.addEventListener("click", () => {
            close();
            onPick(o.kind);
          });
          grid.append(b);
        }
        card.append(grid);
        const back = bigButton("Not now", "ar-back");
        back.addEventListener("click", () => {
          close();
          onPick(null);
        });
        card.append(back);
      });
    },
    supply(pack, held, onPick) {
      panel((card, close) => {
        card.innerHTML = `<h1 class="ar-title">🎒 Supplies</h1><p class="ar-lede">Tap a weapon to take it in your hand. Find more in the yellow barrels.</p>`;
        const grid = el("div", "ar-kit");
        pack.forEach((k, i) => {
          const spec = WEAPONS[k.weapon];
          const b = document.createElement("button");
          b.type = "button";
          b.className = "ar-kit-item";
          b.classList.toggle("is-held", i === held);
          b.disabled = k.ammo === 0;
          const ammo = k.ammo === null ? "∞" : `×${k.ammo}`;
          b.innerHTML = `<span class="ar-kit-icon">${spec.icon}</span><b>${spec.name}</b><span class="ar-kit-ammo">${ammo}</span>${i === held ? `<em>In your hand</em>` : ""}`;
          b.addEventListener("click", () => {
            close();
            onPick(i);
          });
          grid.append(b);
        });
        card.append(grid);
        const back = bigButton("Back to the fight", "ar-back");
        back.addEventListener("click", () => {
          close();
          onPick(null);
        });
        card.append(back);
      });
    },
    playing(on) {
      corner.hidden = !on;
      goal.hidden = !on;
      crosshair.hidden = !on;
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
