import { execSync } from "node:child_process";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { sharedHead } from "./src/sharedHead";

// Stamped into saved maps, so a file can be traced back to the code that wrote
// it. Marked dirty when the tree has uncommitted changes, since then the commit
// alone does not describe the writer.
function buildCommit(): string {
  try {
    const commit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    const dirty = execSync("git status --porcelain", { encoding: "utf8" }).trim() !== "";
    return dirty ? `${commit}-dirty` : commit;
  } catch {
    return "unknown"; // built outside a checkout, e.g. from a source tarball
  }
}

export default defineConfig({
  define: { __BUILD_COMMIT__: JSON.stringify(buildCommit()) },
  plugins: [sharedHead()],
  server: { host: true },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        game: resolve(import.meta.dirname, "game.html"),
        woods: resolve(import.meta.dirname, "woods.html"),
        blockpocalypse: resolve(import.meta.dirname, "blockpocalypse.html"),
        dungeon: resolve(import.meta.dirname, "dungeon.html"),
        gods: resolve(import.meta.dirname, "gods.html"),
        seaside: resolve(import.meta.dirname, "seaside.html"),
        race: resolve(import.meta.dirname, "race.html"),
        school: resolve(import.meta.dirname, "school.html"),
        schoolInside: resolve(import.meta.dirname, "school-inside.html"),
        army: resolve(import.meta.dirname, "army.html"),
        zombie: resolve(import.meta.dirname, "zombie.html"),
        bunny: resolve(import.meta.dirname, "bunny.html"),
        mail: resolve(import.meta.dirname, "mail.html"),
        munch: resolve(import.meta.dirname, "munch.html"),
        tribes: resolve(import.meta.dirname, "tribes.html"),
        editor: resolve(import.meta.dirname, "editor.html"),
        dungeonEditor: resolve(import.meta.dirname, "dungeonEditor.html"),
        woodsEditor: resolve(import.meta.dirname, "woodsEditor.html"),
        outline: resolve(import.meta.dirname, "outline.html"),
        library: resolve(import.meta.dirname, "library.html"),
        credits: resolve(import.meta.dirname, "credits.html"),
      },
    },
  },
});
