/**
 * Inside the school, as the kids told it. The janitor is mopping and minds
 * nobody, until you make mud in the science lab and walk it down his clean
 * corridor; from then on he chases you whenever he sees you. Your homework is
 * missing: Sam locked it in your locker by accident and lost his key, so find
 * the key, open the locker, and hand the homework in to Mrs Patel. Ten loose
 * pages are hidden round the school as well, for anyone who wants them all.
 */
export type Step =
  /** Go and make mud in the science lab. */
  | "mud"
  /** Muddy shoes: walk them where the janitor is mopping. */
  | "track"
  /** He's after you, and your homework's gone: Sam knows where. */
  | "ask"
  /** Find Sam's lost key. */
  | "key"
  /** Open your locker with it. */
  | "locker"
  /** Hand the homework in to Mrs Patel. */
  | "give"
  | "done";

export const STEPS: readonly Step[] = ["mud", "track", "ask", "key", "locker", "give", "done"];

export interface Hall {
  step: Step;
  /** The ids of the bonus pages picked up so far. */
  found: number[];
  /** Cookies got out of the cafeteria past the chef. */
  cookies: number;
}

export type HallEvent = "makeMud" | "spotted" | "talkSam" | "takeKey" | "openLocker" | "give";

const NEXT: Record<HallEvent, [Step, Step]> = {
  makeMud: ["mud", "track"],
  spotted: ["track", "ask"],
  talkSam: ["ask", "key"],
  takeKey: ["key", "locker"],
  openLocker: ["locker", "give"],
  give: ["give", "done"],
};

export function freshHall(): Hall {
  return { step: "mud", found: [], cookies: 0 };
}

/** Whether the janitor is after you yet. */
export function angry(h: Hall): boolean {
  return h.step !== "mud" && h.step !== "track";
}

/** Where an event takes the story, or the same place if it means nothing yet. */
export function advanceHall(h: Hall, e: HallEvent): Hall {
  const [from, to] = NEXT[e];
  return h.step === from ? { ...h, step: to } : h;
}

/** One more cookie got past the chef. */
export function bankCookie(h: Hall): Hall {
  return { ...h, cookies: h.cookies + 1 };
}

/** Pick up a bonus page; they only turn up once the chase is on. */
export function takePage(h: Hall, id: number): Hall {
  if (!angry(h) || h.found.includes(id)) return h;
  return { ...h, found: [...h.found, id] };
}

export const TEACHER_NAMES = ["Mrs Patel", "Mr Okafor", "Miss Rossi"] as const;
export const FRIEND = "Sam";

export function goalText(h: Hall, pages: number): string {
  switch (h.step) {
    case "mud":
      return "The janitor's mopping... Make some mud in the science lab!";
    case "track":
      return "Muddy shoes! Walk them down the corridor the janitor's cleaning.";
    case "ask":
      return `Your homework's gone! ${FRIEND} knows something — look for the !`;
    case "key":
      return `Find ${FRIEND}'s lost key. It's glowing somewhere in the school.`;
    case "locker":
      return "Open your locker — the one with the gold star, by the science lab.";
    case "give":
      return "Hand your homework in to Mrs Patel.";
    case "done":
      return h.found.length >= pages ? "Homework in, and every page found. Superstar!" : `Homework handed in! Bonus pages: ${h.found.length} of ${pages}.`;
  }
}

export function friendLines(h: Hall): string[] {
  switch (h.step) {
    case "mud":
    case "track":
      return ["Hi! Ugh, the janitor's in a right mood today."];
    case "ask":
      return ["Oh! Your homework... it's in one of the lockers. I put it in there by accident!", "And I locked it, and now the key's hidden somewhere in the school.", "Can you find it? I'm so sorry!"];
    case "key":
      return ["Found my key yet? It's on a red keyring."];
    case "locker":
      return ["My key! Go on, open your locker."];
    default:
      return ["Sorry about your homework! Friends?"];
  }
}

/** What a teacher says: Mrs Patel is the one who wants the homework. */
export function teacherLines(who: number, h: Hall, pages: number): string[] {
  if (who !== 0) return ["Hello! The doors are open — have a look round. Walk, don't run!"];
  if (h.step === "give") {
    const bonus = h.found.length ? `And ${h.found.length} extra pages too — gold star!` : "Well done.";
    return ["Your homework! Thank you.", bonus];
  }
  if (h.step === "done") return h.found.length >= pages ? ["Every single page. Amazing!"] : ["Lovely work today. There are more pages about, if you fancy a hunt."];
  if (!angry(h)) return ["Morning! Mind the janitor's nice clean floor."];
  return ["Have you got your homework for me?"];
}

export const JANITOR_ALERT = ["OI! MUD on my clean floor?!", "Come back here, you!"];
export const JANITOR_SEES = ["There you are! Come here!"];
export const JANITOR_CAUGHT = ["Gotcha! Back to the front door with you!"];
export const JANITOR_WAITS = ["Hmph. I'll get you later."];
export const JANITOR_LOST = ["Where did that kid go?"];

/** Anything out of range starts the floor over, so an old or edited save still plays. */
export function decodeHall(raw: string | null, pages: number): Hall {
  if (!raw) return freshHall();
  try {
    const d = JSON.parse(raw) as Partial<Hall>;
    if (typeof d !== "object" || d === null) return freshHall();
    let step: Step = STEPS.includes(d.step as Step) ? (d.step as Step) : "mud";
    // Shoes don't stay muddy between visits.
    if (step === "track") step = "mud";
    const found = Array.isArray(d.found) ? [...new Set(d.found.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < pages))] : [];
    const cookies = Number.isInteger(d.cookies) && d.cookies! > 0 ? d.cookies! : 0;
    return { step, found, cookies };
  } catch {
    return freshHall();
  }
}

export const HALL_KEY = "school:inside";

export function loadHall(pages: number): Hall {
  try {
    return decodeHall(localStorage.getItem(HALL_KEY), pages);
  } catch {
    return freshHall();
  }
}

export function storeHall(h: Hall): void {
  try {
    localStorage.setItem(HALL_KEY, JSON.stringify(h));
  } catch {
    // storage unavailable — the floor just won't be remembered
  }
}
