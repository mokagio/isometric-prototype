/** Every mission won is a promotion, and every rank past Private brings one more soldier to command. */
export const RANKS = ["Private", "Corporal", "Sergeant", "Lieutenant", "Captain", "Major", "Colonel", "General"] as const;
export type Rank = (typeof RANKS)[number];

/** The most soldiers that follow you, however high you climb: more than this and a phone stops keeping up. */
export const MAX_SQUAD = 6;

export function rankOf(wins: number): number {
  return Math.max(0, Math.min(RANKS.length - 1, Math.floor(wins)));
}

export function rankName(wins: number): Rank {
  return RANKS[rankOf(wins)]!;
}

/** A Private fights alone; a Corporal has one soldier, a Sergeant two, and so on. */
export function squadSize(wins: number): number {
  return Math.min(MAX_SQUAD, rankOf(wins));
}

export function canCommand(wins: number): boolean {
  return squadSize(wins) > 0;
}

/** What a win just did, for the banner: null if it was already the top rank. */
export function promotion(winsBefore: number): { rank: Rank; squad: number } | null {
  if (rankOf(winsBefore + 1) === rankOf(winsBefore)) return null;
  return { rank: rankName(winsBefore + 1), squad: squadSize(winsBefore + 1) };
}
