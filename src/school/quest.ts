/**
 * The story, in the order the kids gave it: annoy the bully with sand, which
 * takes a spade, which Lily only lends once you find her ball; then dodgeball
 * until he says sorry; then a medal, and the school doors open.
 */
export type Stage =
  /** The bully stomps about and Lily is sad at the sandpit. */
  | "start"
  /** Lily asked: find her ball. */
  | "ball"
  /** You have the spade: get sand, throw it at him. */
  | "spade"
  /** He's annoyed: dodgeball until he says sorry. */
  | "dodgeball"
  /** He said sorry; the teacher has a medal and the doors are open. */
  | "won";

export const STAGES: readonly Stage[] = ["start", "ball", "spade", "dodgeball", "won"];

export type Event = "talkLily" | "giveBall" | "sandHit" | "bullySorry";

/** Where an event takes the story, or the same stage if it means nothing yet. */
export function advance(stage: Stage, event: Event): Stage {
  if (stage === "start" && event === "talkLily") return "ball";
  if (stage === "ball" && event === "giveBall") return "spade";
  if (stage === "spade" && event === "sandHit") return "dodgeball";
  if (stage === "dodgeball" && event === "bullySorry") return "won";
  return stage;
}

/** The line along the top of the screen: what to do next. */
export function goal(stage: Stage, carrying: Carry): string {
  switch (stage) {
    case "start":
      return "Stop the bully! Maybe the kid at the sandpit can help.";
    case "ball":
      return carrying === "lostBall" ? "Take the ball back to Lily." : "Find Lily's ball. She kicked it over by the far trees.";
    case "spade":
      return carrying === "sand" ? "Throw the sand at the bully!" : "Scoop up some sand in the sandpit.";
    case "dodgeball":
      return "Dodgeball! Grab a ball and hit the bully until he says sorry.";
    case "won":
      return "You did it! The school doors are open — go inside.";
  }
}

/** What is in the hero's hands. */
export type Carry = "none" | "ball" | "sand" | "lostBall";

/** The spade is Lily's until she lends it, and yours from then on. */
export function hasSpade(stage: Stage): boolean {
  return stage === "spade" || stage === "dodgeball" || stage === "won";
}

/** What each person says when you talk to them, at each point in the story. */
export function lines(who: "lily" | "bully" | "teacher", stage: Stage, carrying: Carry): string[] {
  if (who === "lily") {
    if (stage === "start") return ["The bully kicked my ball over to the far trees.", "If you find it, I'll lend you my spade!"];
    if (stage === "ball") return carrying === "lostBall" ? ["My ball! Thank you!", "Here, have my spade. The sand's lovely and throwy."] : ["It went over by the trees in the far corner."];
    if (stage === "won") return ["You beat him! Want to build a sandcastle?"];
    return ["Go get him!"];
  }
  if (who === "bully") {
    if (stage === "won") return ["Sorry again. Want to play catch later?"];
    if (stage === "dodgeball") return ["You're going down!"];
    return ["What are you looking at, shorty?", "Get lost before I get you."];
  }
  if (stage === "won") return ["Well done today. The doors are open — go and have a look inside!"];
  return ["Play nicely, everyone!", "The doors open after break."];
}

/** How many hits it takes before he says sorry, and how many you can take before trying again. */
export const BULLY_HITS = 6;
export const HERO_HEARTS = 5;
