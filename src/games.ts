export interface GameEntry {
  name: string;
  /** Page to open, relative — the site is served from a subpath in production. */
  href: string;
}

/** The games on the playground, in the order the list shows them. */
export const GAMES: GameEntry[] = [
  { name: "Peaceful Plains", href: "game.html" },
  { name: "Whispering Woods", href: "woods.html" },
  { name: "Blockpocalypse", href: "blockpocalypse.html" },
  { name: "Amelia's Dungeon", href: "dungeon.html" },
  { name: "Battle of the Gods", href: "gods.html" },
  { name: "Seaside", href: "seaside.html" },
  { name: "Turbo Karts", href: "race.html" },
  { name: "Playground Showdown", href: "school.html" },
  { name: "Red vs Blue", href: "army.html" },
  { name: "Zombie City", href: "zombie.html" },
  { name: "Carrot Thief", href: "bunny.html" },
  { name: "Special Delivery", href: "mail.html" },
  { name: "Midnight Munchies", href: "munch.html" },
  { name: "Block Tribes", href: "tribes.html" },
];
