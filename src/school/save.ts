import { cleanLook, type Look } from "./look";
import { STAGES, type Stage } from "./quest";

/** What a run keeps: who you are, and how far the story has got. A fresh save has not picked a look yet. */
export interface Save {
  look: Look | null;
  stage: Stage;
}

export const SAVE_KEY = "school:save";

export function freshSave(): Save {
  return { look: null, stage: "start" };
}

export function decodeSave(raw: string | null): Save {
  if (!raw) return freshSave();
  try {
    const d = JSON.parse(raw) as Record<string, unknown>;
    if (typeof d !== "object" || d === null) return freshSave();
    const stage = STAGES.includes(d.stage as Stage) ? (d.stage as Stage) : "start";
    return { look: d.look === null || d.look === undefined ? null : cleanLook(d.look), stage };
  } catch {
    return freshSave();
  }
}

export function loadSave(): Save {
  try {
    return decodeSave(localStorage.getItem(SAVE_KEY));
  } catch {
    return freshSave();
  }
}

export function storeSave(save: Save): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // storage unavailable — the run just won't be remembered
  }
}
