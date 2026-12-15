# Games Playground

A browser games prototype: TypeScript, Vite, no framework, and one runtime dependency that only Blockpocalypse uses.
Twenty-two pages, all listed as Rollup inputs in `vite.config.ts`: the games list (`index.html`, entry `home.ts`), Peaceful Plains (`game.html`, entry `main.ts`), Whispering Woods (`woods.html`, entry `woods/main.ts`), Blockpocalypse (`blockpocalypse.html`, entry `blockpocalypse/main.ts`), Amelia's Dungeon (`dungeon.html`, entry `dungeon/main.ts`), Battle of the Gods (`gods.html`, entry `gods/main.ts`), Seaside (`seaside.html`, entry `seaside/main.ts`), Turbo Karts (`race.html`, entry `race/main.ts`), Red vs Blue (`army.html`, entry `army/main.ts`), Zombie City (`zombie.html`, entry `zombie/main.ts`), Carrot Thief (`bunny.html`, entry `bunny/main.ts`), Special Delivery (`mail.html`, entry `mail/main.ts`), Midnight Munchies (`munch.html`, entry `munch/main.ts`), Block Tribes (`tribes.html`, entry `tribes/main.ts`), Playground Showdown (`school.html`, entry `school/main.ts`) and the inside of its school (`school-inside.html`, entry `school/inside/main.ts`, reached only through the playground's doors), a world editor for the Plains (`editor.html`), an island editor for the Woods (`woodsEditor.html`, entry `woods/editor/main.ts`), a coastline editor (`outline.html`), the dungeon builder (`dungeonEditor.html`, entry `dungeon/editor/main.ts`), the asset library (`library.html`, entry `sunnyside/catalogPage.ts`), and credits (`credits.html`).
A new game is an entry in `games.ts` plus its own page and Rollup input.
Only Peaceful Plains is isometric: Whispering Woods is drawn straight down the screen, and shares the input, sprite, loop, and viewport plumbing but none of `iso.ts`.
Blockpocalypse, Amelia's Dungeon, Battle of the Gods, Turbo Karts and Playground Showdown share none of it — see below.

## Art that cannot be redistributed

Nearly every pack credited here forbids redistributing or reselling the art — the free ones as plainly as the paid one, 0x72's CC0 tileset aside — so "which packs restrict redistribution" is not the question that decides anything. Checked against the itch pages on 2026-08-17; do not re-derive it from whether something cost money.

The question that does decide is harm. Amelia's mage is from oboropixel's **paid** pack and is the only art here that is not also a free download, so a copy in a public repo stands in for a payment rather than for a free click.
Those four sheets alone are encrypted: `art-secrets/oboro/mage/*.png.age` is committed and the plaintext under `public/oboro/mage/` is gitignored.
The ciphertext sits outside `public/` because Vite copies that directory wholesale into `dist`, and the deploy has no use for an encrypted copy of art it is already serving.

What the line is drawn around is the repository, not the running game: shipping the game is the licensed use and a browser cannot be sent a sprite it is not allowed to hold, so the deployed site serves the mage and only the tree stays free of her.
That is the distinction to keep hold of before proposing anything here — a public tree of tidily-named sheets lifts back out as a pack, and a game does not.

`npm run art:keygen|art:encrypt|art:decrypt` is the whole interface, over `scripts/art-secrets.sh`, and the deploy calls `art:decrypt` rather than a copy of it, so CI cannot drift from what runs locally.
The key is `~/.age/isometric-prototype.txt` locally and the `AGE_KEY` Actions secret in CI, and there is no recipients file: `encrypt` derives the public half off the identity it needs anyway, so nothing has to be kept in step by hand.
A second person needing to decrypt is where that stops paying, and the `-r` line in `encrypt` is where it would be undone.
age has no default key location and never goes looking, so that path is this project's pick rather than a convention — the script holds it, which is what lets a fresh clone decrypt with no environment at all.
`AGE_KEY` overrides it when set, since CI's key arrives as material rather than a file and must not lose to whatever a developer happens to have on disk.
`~/.config` was rejected for the key: parts of it are symlinks published out of `~/.dotfiles`.
Re-run `encrypt` after touching a mage sheet or adding a recipient, and note `.gitattributes` marks `*.age binary` or git normalises line endings inside the ciphertext.
A clone with no key still builds and still plays — that one skin is simply missing — which is what keeps a fork from being broken by a secret it cannot have.

**Slime and soldier being in this repo's published history is settled and is not a problem**: the free pack is a free download, so there is nothing to purge.
Do not reopen it.
`CREDITS.md` carries the licence half of this for a reader who never opens `.gitignore`.

## Commands

- `npm run dev` — Vite dev server, bound to `host: true` so a phone on the LAN can play it.
- `npm run build` — `tsc` then `vite build`. This is the type check; there is no separate `typecheck` script.
- `npm test` — Vitest, single run. `npm run test:watch` to iterate.

CI only builds and deploys to GitHub Pages (`.github/workflows/deploy.yml`); it does not run the tests.
Run `npm test` and `npm run build` locally before pushing.

## Module conventions

**Split pure logic from DOM.**
Export the testable functions and unit test them; leave the `createX` entry point that builds elements and appends to `document.body` untested.
`stick.ts` is the model: `axisFromDrag` and `steppedCircle` are covered by `stick.test.ts`, `createStick` is not.
Tests run in Vitest's node environment — there is no jsdom, so a test that needs `document` does not belong here.

**Browser globals get stubbed, not mocked away.**
`monsters.test.ts` swaps in a `FakeImage` via `vi.stubGlobal` and settles `onload` by hand, which is also how it asserts the loading state machine.

**Tuning constants are exported and asserted against.**
`SPEED`, `CONTACT`, `MELEE`, `FADE` in `monsters.ts` are exported so the tests express behaviour in terms of the dial rather than a magic number.
Keep that up: a new tunable is a named export, and its test refers to it.

## Rendering

`iso.ts` owns the projection. `SX`/`SY`/`SZ` are half-tile screen steps per grid axis; screen-x runs with `col - row`, screen-y with `col + row`.

Sprites anchor on the **feet** — `(feetX, feetY)` is the centre of the tile the figure stands on, and each sheet's `ANCHOR_X`/`ANCHOR_Y` says where that point sits inside its frame.
Draw order is by `col + row` through `renderer.ts`'s `Entity` list.

Spritesheets live in `public/` and load through `` `${import.meta.env.BASE_URL}...` ``.
The site deploys to a GitHub *project* page served from `/<repo>/`, so a root-absolute path 404s in production.
Every new sheet loader needs a test covering the base prefix, as `monsters.test.ts` does.
The same trap catches anything else `public/` holds, and which escape works depends on where you are writing: from `src/chrome.css` the font is a *root-absolute* `url("/fonts/…")`, which Vite rebases at build, but a page's inline `<style>` gets no such rewrite, so anything there — and every link between pages (`games.test.ts` pins it) — has to be relative.

Any new art or font goes in `CREDITS.md` and `credits.html`.

**Sunnyside sheets** (Whispering Woods) are horizontal strips of 96x64 frames, feet-anchored like everything else here — but *not* where the pack says.
Its metadata gives the origin as (48, 64), the bottom edge; the figure is 11x16 of that frame and stands at y=39, so anchoring on 64 floats it a sprite's height above its own shadow.
Measure a new sheet instead of trusting it: `magick walk.png -crop 96x64+0+0 +repage -format %@ info:`.
Frame counts and fps *are* reliable in the pack's GameMaker metadata (`Sunnyside_World_Gamemaker/sprites/<name>/<name>.yy`): walk is 8 frames, idle 9, both at 12 fps.
A character is layers composited in order — `base_*`, then a hair sheet, then `tools_*` for whatever it is holding — flattened at vendoring time.
The pack draws one facing, so left is `blitFrame`'s `flip` and walking up or down keeps the sprite front-on.

`woods/field.ts` holds the ground: a finite `FIELD` square of `TILE` (16px) grass, painted from `grass.png` by a value hash so no map is stored, with dark green past its edge.
World coordinates are **sprite pixels** — `walker.ts` and `field.ts` never see the zoom, and `screenAt` is the only conversion.
The camera keeps the character mid-screen and is deliberately unclamped, so walking to the edge shows the void, as it does in Peaceful Plains.
Trees come out of the same hash, thinned by a local-maximum rule — a cell keeps its tree only by out-claiming its neighbours — which spaces them without a placement pass to store, and is what guarantees no two crowns overlap.
Standing things draw in order of how far down the field they are, so passing behind a crown hides you — deliberately, with no ghost of the kind `occlusion.ts` draws in the other game.
Trunks are solid: `blockedByTree` guards the roots only, and `walk` tries each axis separately so walking into one at an angle slides round it.

`woods/wood.ts` holds everything the wood remembers between frames, since the field itself is a pure function of its seed: how many blows each tree has taken, which are shuddering, and `inReach` for the tree the action button would swing at.
Trees stand still until hit — the pack's 4-frame sway plays once, fast, as a shudder.
`Chop` is the swing clock: frame 6 of the axe strip carries the impact star, so that is the frame the blow lands on, and after `CHOPS_TO_FELL` the tree draws as the tileset's own cut stump instead.
The action button and the spacebar both go through one `swingAxe`, so they cannot drift apart; `Input.jump` is the spacebar, and the press is edge-detected because holding it should not chop twice.
The felling blow bursts three logs out of the stump (`woods/logs.ts`): the only thing in this game that leaves the ground, so `z` lives there and nowhere else, and a log is only collectable once it has settled.

## What the enemies look like

`monsterSkin.ts` is to `monsters.ts` what `heroSkin.ts` is to the hero: the field owns the wave, the chase and the death, and knows nothing about a sheet.
`MONSTER_SKIN` is the one line that says which art is in play, so the slimes are a word away rather than a revert.
A skin says how many creatures it holds (`cast`) and how far above the feet each one's art tops out (`lift`, in screen pixels, so the heart row clears the sprite without the field knowing any sheet geometry); which of the cast walks in is the ladder's call, not the skin's.
`lift` takes a creature rather than being one number per sheet: a cast stands on one baseline in a cell cut for the tallest of them, so a flat figure floats the heart row most of a creature's height over a small one.
A skin with no death animation, as the mons pack is, fades across the whole of `FADE` rather than saving it for a tail with nothing behind it.

The mons sheet is the one asset here that is *re-cut* rather than vendored whole, and `scripts/cutMonsCast.py` is how: the pack lays its 35 creatures out once per animation frame on a grid 30 wide and 31.2 tall, and a fractional cell cannot be indexed by multiplication.
The script recovers the cell edges from the gaps between content instead, and re-lays each creature one per row, four frames across, centred and standing on a fixed baseline so one anchor serves all 35 — taking the box across a creature's four frames together, or the re-cut would flatten out its bob.
It also prints `MON_ART_TOP`, since where each creature reaches up its cell is knowable only at the cut.
Re-run it if the pack is ever updated — the cut is deterministic, so an unchanged pack rewrites the same bytes — and paste that list back; the original sheet stays alongside it, untouched.

## What a kill is worth

`gems.ts` is Peaceful Plains' experience: a blue gem per *heart* the felled monster had, popped out of the body and left lying until the hero walks over it.
A creature is worth what it cost to bring down, so the ladder's tougher waves pay for themselves and the grind never outruns the fight.
It is Whispering Woods' logs in the other game's units — cells, and `z` in the elevation levels the hero's own jump uses, falling under the same gravity so a drop reads like anything else in the air.
`attackAt` hands back what it felled so the drop starts where the blow caught the monster rather than where the knockback throws the body, and a gem in flight cannot be swept up: snatching one mid-hop looks like it was never dropped.
It is thrown out along the bearing *away from whoever struck it*, `THROW` further than `PICKUP_RANGE` reaches, so a kill is always worth a short walk rather than landing in the lap of the hero who earned it — `gems.test.ts` pins that pair too.
Several fan out across `SPREAD` around that bearing, each finding its own landing, so a three-heart creature leaves three things to walk over instead of one pile; the fan stays under a half-turn so no gem in it comes down behind the hero.
Where it comes down is settled at the throw rather than found on impact, and walked back in toward the body until it clears water, lava and any terrace of a different height: a gem that had to be jumped for, or fished out of a river, would stall a ladder that gems gate.

The gem is one 10px tile cut out of the Sunnyside 16px tileset (cell 55, 26 — the blue ore nugget), trimmed to its own content so it stands on the bottom of its frame, as `stump.png` and `log.png` are cut.
It draws at 3x rather than the world's 2x, since a 10px sprite beside a 96px tile is otherwise a speck.

## The ladder

`levels.ts` is what Peaceful Plains is played for. A level is one creature, a number of gems to collect before the next, and how many blows each of that creature takes; one dial moves per level, alternating, so neither the grind nor the fight runs ahead of the other:

| level | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| gems | 6 | 8 | 8 | 10 | 10 | 12 |
| hearts | 1 | 1 | 2 | 2 | 3 | 3 |

Since a kill pays a gem per heart, the gem target is really a count of *blows to land* — which is what keeps a rung with a tougher creature from being cleared in half the kills.
A formula rather than a table, so it never runs out of rungs, and `Progress` is where a run sits on it — the target resets each level and the surplus carries, so picking two up at once on 5 of 6 starts the next level on 1.
The hero's own hearts are untouched by any of it: there is no refill, so a long run is a war of attrition.

`MonsterField.setLevel` is the only way in, and it says what the *next* wave is made of: a wave already walking keeps the creature and the hearts it spawned with, so levelling up never re-skins what is on the field.
A blow takes one heart and only the last one kills, which is what makes `attackAt` return a list rather than nothing — a survivor blinks (`HURT`) where the boss would recoil, since the mons pack draws no hurt pose.
One swing lands on a single frame, so nothing can lose two hearts to one blow and a monster needs no immunity window of its own.
Every blow also shoves: a survivor reels (`RECOIL`, `RECOIL_TIME`), neither advancing nor bumping while it does, and the ground it has to make up afterwards is what a player who keeps swinging is buying.
Without it a creature that takes more than one hit charged a heart for each of them — the bump and the blow resolve in the same frame — and no amount of timing could avoid the trade.
The shove is bounded at both ends and `encounter.test.ts` pins both: long enough that the next swing lands before the monster is back at `CONTACT`, short enough that it is still inside `MELEE` when it does.
A killing blow throws the body the whole of `KNOCKBACK` instead, and through terrain, since it is fading out; a shove stops at the water's edge like a walk.
`hearts.ts` draws the row over a head for the monsters and the boss alike; neither game's own heart row in the corner goes through it.

## The boss

`treant.ts` is Whispering Woods' boss: an enemy that takes five blows and shows five hearts over its head while it does.
It holds the state and the sheet; the game holds where it stands.

The sheet is a *grid*, not a strip — Holder's animated battlers are 4x14 cells of 160px, one pose to a row — so `blitFrame` takes a `row`, and the sheet is vendored byte-identical to the pack rather than cut up, which keeps `magick identify` on it matching the download.
The pack ships no origin, but every pose bottoms out on the same line (y=149 despite standing different heights), so that line is the feet.
Two poses are worth knowing: row 11 runs dark-to-lit and is played *backwards*, which is the fire going out, and row 12 is the slumped hold it settles into.
Row 13 is the pack's credit plate and is never drawn.

It is a battler — one facing, front-on, and no walk cycle anywhere in the sheet — which is why the boss is rooted rather than chasing anybody.
A blow landing mid-roar is absorbed rather than staggering it, so a chopper who simply keeps swinging cannot cancel every roar before it finishes.

Whispering Woods has no hearts to take, so there it is a tree: `woods/bossTree.ts` puts it through the same axe, reach and swing clock the ordinary trees go through, and it bursts an armful of logs instead of three.
It roars and lands nothing — what that buys is a tree plainly awake while you are chopping it.
It draws at 2x rather than the world's own density: a 160px battler at Whispering Woods' 4x would be four tiles across.

## Blockpocalypse

`src/blockpocalypse/` is a voxel side-scroller ported whole from its own repo, and it shares nothing with the rest of the playground but the page furniture: no canvas 2D, no spritesheets, no `iso.ts`, no stick.
It draws with three.js — the one runtime dependency, imported from nowhere else, and the reason `blockpocalypse.html` is the only page whose bundle is half a megabyte.
`src/blockpocalypse/CLAUDE.md` is its own documentation and stayed with the code; read that before touching anything inside the folder.

Four things the port changed, and nothing else did:

- **A subfolder, not the shared `src/`.** It brought its own `backdrop.ts`, `input.ts`, `hud.ts` and `world.ts`, each of which the playground already had under that name and meaning something else.
- **Its stylesheet is a `<link>`, not a `<style>` block.** Every other page's own CSS is short enough to inline; 570 lines is not. It loads after the `chrome.css` that `sharedHead.ts` prepends, so it still wins any tie — and the only tie is `canvas { image-rendering: pixelated }`, which costs a WebGL canvas drawn at device resolution nothing.
- **The gun is imported, not in `public/`.** `?url` from `blockpocalypse/assets/` is how it arrived and it needs no base-prefix care: Vite rewrites a bundled asset's URL, which is what `public/` is exactly not.
- **The card carries the way home.** This game has no `ui.ts` menu, so without the link on the card the only way back to the games list is the browser's own back button.

`src/sunnyside/` names the pack's art — around 210 ground brushes and props — as a manifest over the sheets vendored whole in `public/sunnyside/`, so nothing is re-cut and a wrong tile is a number to change.
`ASSETS.md` is the whole story: what an asset is, how to add one, what the pack's own GameMaker project tells you (and the two things it says that are wrong), and why autotiled paths are deferred.
`draw.ts` is the one painter; the island editor and Whispering Woods both go through it, so a cell someone paints is the cell they later walk on.
`library.html` shows the lot, drawn by that same painter off the same manifest — which makes it the answer to "does everything in there actually draw" as well as somewhere to go looking. It is reached from the editor's sidebar, and `catalog.ts` holds the grouping and the search so both can be tested without a document.

## Amelia's Dungeon

`src/dungeon/` is a top-down dungeon crawler ported whole from its own repo: find the chest, clear the dungeon, drop into a harder one, and the score is how deep you got.
It is orthogonal rather than isometric, and brought its own projection, renderer, hero skins, input, stick and menu, so it shares no game code with the rest of the playground.
`src/dungeon/CLAUDE.md` is its own documentation and stayed with the code; read that before touching anything inside the folder.

What the port changed, and nothing else did:

- **A subfolder, not the shared `src/`.** It brought a `main.ts`, `hero.ts`, `renderer.ts`, `input.ts`, `stick.ts`, `ui.ts` and half a dozen more under names the playground already used for something else.
- **Its editor reaches back out for the furniture it arrived with.** `editorUi.ts`, `painter.ts`, `panPad.ts`, `history.ts` and `files.ts` came from this repo in the first place and were still byte-identical, so the copies are gone and `src/dungeon/editor/` imports the originals — which is the "a fourth editor should be reaching for these" rule collecting on itself.
- **`assetUrl` names the whole path under `public/`.** The game no longer owns a folder there: its dungeon art is `dungeon/`, but Amelia herself is `rpg_hero/` and `oboro/mage/`, sitting with the sheets Peaceful Plains already draws from rather than vendored a second time.
- **The overlays measure from `--ww-inset-*`.** The shared head makes every page `viewport-fit=cover`, which the game's own pages were not, so its flat `--ad-inset: 16px` would have put the stick under the home indicator.
- **The menu carries the way home, and fullscreen.** It has its own `createMenu` rather than the shared one, so "All Games" and the `fullscreen.ts` item are wired into that copy.

Its `ad-` class names, its `ad:` storage keys and its `<style>` blocks stayed as they were — the builder's block is `chrome.css`'s own `.ed-*` furniture recoloured off the tileset, and loads after it, so it wins every tie.

## Battle of the Gods

`src/gods/` is a third-person 3D game in three.js: walk out of a city, past soldiers' camps on the road, into a colosseum where a Greek god waits.
Beating the god wins that god's armour; the blacksmith in town sells bronze pieces for the coins the road pays.
It was designed by two children, and the answers they gave are the spec: Ares first, sword and shield, armour bought in town plus a god's own kit for winning, a Breath of the Wild look, phone first, tablet second, computer last.
It shares nothing with Blockpocalypse's code, only the library, and nothing with the rest of the playground but `createMenu` and the page furniture.

There is no art to vendor and no credit to add: every model is built in code from primitives (`figure.ts` is one doll that hero, bandit, soldier, smith and god are all painted from), so a new god is a `Build` and a kit paint, not a pack.
The look is `toon.ts` — three flat light bands plus a rim of sky light on every silhouette — rather than outlines, which would double the draw calls a phone can afford.
Static scenery goes through `batch.ts`, merged into one mesh per colour for the same reason.

The rules live in modules with no three.js in them, and are what the tests cover: `hero.ts`, `grunts.ts`, `ares.ts`, `armor.ts` (guard, prices, the shield's arc), `world.ts` (layout and collision), `follow.ts` (camera-relative stick, auto-turn, lock-on), `save.ts`.
Headings follow three.js: yaw 0 faces +z, forward is `(sin yaw, cos yaw)`, and `bearing.ts` is the arithmetic; the road runs north toward -z.

The map is big on purpose: the kids asked for a long walk between colosseums, so each god sits 600-700 m from the city, with a `HAMLETS` village (houses, a well, a stall; it heals and restocks like the city) halfway along each old route and soldiers' `CAMPS` every 70 m.
Each hamlet has a merchant behind its stall (`MERCHANTS`): the baker, the potion seller and the village's fishmonger sell food and potions that go into the `pantry.ts` bar along the bottom of the screen (up to `MAX_EACH` of each, tapped or keys 1–4 to use), a weaponsmith sells the Bronze Spear and Iron Sword (`WEAPON_PRICES`), and an armourer runs the blacksmith's own counter.
The open land rolls into hills you can walk over (`terrain.ts`): `heightAt` is level wherever something stands, and `groundY` reads it off the ground mesh's own 8 m grid, so feet, trees, grass and coins all sit on what is drawn.
There are no roads: the kids took them away, so the walkable world is one `OPEN` box of countryside. Nothing points the way until it is bought: the cartographer on the city's plaza sells a compass and a map, kept in the save.
The compass is a dial down the right, north up (north is -z, up the road to Ares), its arrow the way the hero faces and a dot round the rim for every god in `GOD_PLACES`, dimmed once beaten; `compass.ts` is the bearing arithmetic, and Hades is marked at the volcano since Tartarus is off the map. The map (`worldMap.ts`, the Map button or M) lays the whole `OPEN` box across the screen and pauses the game while it is up.
The mountains are only climbed by their stairs — `main.ts` stops the hero at a mountain's foot anywhere else, and keeps Olympus shut until Zeus is beaten, since open land would otherwise walk round his colosseum to the stairs.
Scenery tiles wholly inside the fog, and people past `PEOPLE_FAR`, are not drawn; the sky follows the camera; copses scatter the open land, and grass and flowers only grow round places people gather.

Ares is beaten by not standing in front of him: his shield rings off frontal blows while he is on guard, and the opening is the charge — sidestep it and he runs into the wall and is dazed.
He calls in Spartans at each line in `SUMMON_AT`.
The camps are manned by Ares's own Spartans, dressed as the ones he calls in but fighting as the old bandits did (the `bandit` kind): a soldier knocked flat gets back up unless struck again while down. Every camp past the first on a route keeps a `rider`, built on `horse.ts`'s horse; a rider is a little slower than the hero's run, and goes down for good with its horse.
Each camp pitches two tents and a weapon rack on the side away from the old route, so the straight walks `world.test.ts` pins stay open, and a chest at each tent's mouth (`chestOf`) is opened with the interact button for whatever `loot.ts` rolls: coins always, sometimes food, now and then a merchant's weapon the hero lacks.
The camps restock, and their chests shut and refill, whenever the hero is in the city, which also heals.

The road forks just past the city: north to Ares, east to a fishing village on the coast with Poseidon's colosseum at its heart.
The walkable world is `REGIONS` in `world.ts` — the meadow, the road east, the village and the piers — and everything past them is hills or sea, so a new place to go is a new box there.
Both colosseums are drawn by one `colosseum()` from an `ArenaLook`, built facing +z and turned through `Batch.setFrame` to face its road; `pushOut` keeps each one's wall with its gate open or shut.
Poseidon (`poseidon.ts`) parries from the front while he holds his trident, and the opening is the throw: block it or dodge it, and he is unarmed until it comes back.
At each line in `FLOOD_AT` he floods the arena and three drowned skeletons rise out of it; nothing reaches him while the sea is up, and only the four `SEA_ISLANDS` keep the hero dry.

West of the city a path leads to the volcano (`volcano.ts`): one staircase up its side with skeletons pacing it, no rails, and a crater of lava with a rock island in the middle.
`footing` is the only rule for where you can stand up there — anything it returns null for is a fall, which `pushOut` deliberately does not prevent; within `SAFE_DROP` of the ground a stumble is put back on the stairs instead.
The portal in the middle of the island leads to Tartarus (`hades.ts`), under the world, where the fog and sky turn dark while you are there.
You land on the far one of `ISLANDS`, cross the `BRIDGES` past skeleton camps (a skeleton knocked off an edge falls into the fire; one walking just stops there), and climb a staircase to Hades's roofed colosseum at `TARTARUS.y`; `tartarusFooting` is the only rule for where there is ground, and anywhere else is a fall into the fire.
A third of the way up that last staircase (`COLLAPSE_AT`) a fire monster rises and smashes its foot, the break runs up the steps at `CRUMBLE_SPEED` until just below you, and four lava skeletons climb out above; the steps are an `InstancedMesh` (`hellStairs`) so they can fall, `tartarusFooting` takes the break point, and dying mends them until Hades is beaten.
The colosseum is the same `colosseum()` as the other two, lifted by `ArenaLook.y` and given a roof hung with stalactites.
Hades takes turns between two tricks: he vanishes and comes back behind you, glowing green before he strikes, then stands open; or he strikes the floor, red rings mark where stalactites will land (one under the hero), and they come down after `QUAKE_WARN`. He raises skeletons at each line in `RAISE_AT`.

South of the city, Zeus's colosseum (`zeus.ts`) stands at the foot of Mount Olympus with its back against the bottom step; the back is a gap in the batch filled by `backWall` blocks, and beating him knocks them out and opens it in `pushOut`.
Zeus parries from the front, throws bolts at a hero who keeps away, and calls a storm — rings on the floor, one under the hero, then lightning — that leaves him spent and open.
Beating any god also wins their weapon (`weapons.ts`): claiming the prize puts it in the hero's hand (`armHero` hangs a `weaponModel` in place of the doll's sword), and the wardrobe switches between every one won. Each has its own power and reach; a blow lands with the weapon's power or the armour's, whichever is more. The Bow of Artemis looses arrows that go through the same `swingLands` as a swing, testing where the arrow has got to instead of the blade's arc.
The stairs climb to Olympia on the summit: a monument whose door bursts open the moment the hero reaches the top, and Kronos (`kronos.ts`) strides out — his scythe sweeps all the way round, and his trick slows the hero's whole world (`SLOW`, applied to the hero's own step) until it wears off and leaves him tired and open; the angels' houses, and angels who walk or fly in circles and are only drawn when the hero is near the mountain.

Out in the open country stand two more colosseums: Artemis's (`artemis.ts`) in a thick wood to the north-west, and Kratos's (`kratos.ts`, the god of strength from the myths, deliberately not the video-game character) on bare rock to the south-east.
Artemis keeps her distance, shoots volleys of arrows, leaps away from a hero who closes in and calls wolves when hurt; her opening is the reload. Kratos punches, throws boulders, and slams the ground so a shockwave rolls out; his opening is the stuck fist after a slam.
The kids gave no tricks for either, so those are placeholders to revisit. `pushOut` takes their gates as its last two flags.

Hydra's Peak (`hydra.ts`) stands in the north-east: its stairs are a ledge winding `TURNS` times round the cone, and `peakFooting` finds which pass of the spiral a point is on. The Hydra waits in a pool on top: cut off a head and two grow back after `REGROW_TIME` unless the body is struck first, which seals the stump; only with every head gone does the body take harm. It drops Hydra-scale armour and the Hydra Fang.

The hero can jump (the green button, or C): `hero.air` is how high, and a jump clears Kratos's shockwave, which rolls along the ground.

Medusa (`medusa.ts`) waits in a ruined temple in the south-west forest, ringed by warriors she turned to stone. Her gaze is the trick, after Perseus: look away and it misses, keep looking and you are stone for a while, raise the shield toward her and it rebounds and stuns her, when blows land twice over (`gazeMeets`). She drops serpent-scale armour and the Snake Whip.

The labyrinth (`maze.ts`) stands in the west: walls cut on a grid by a seeded random walk from the door, so it is the same every game and every cell reaches the door, with the Minotaur's room cleared in the middle. The Minotaur (`minotaur.ts`) swings a labrys and charges like a bull; a charge into a wall leaves his horns stuck, which is the opening. He drops horned armour and the Labrys.

On the dev server `window.gods` can read state, teleport the hero and add coins, so a recording can reach the colosseum without walking the road.
Progress is under the `gods:save` storage key.

## Seaside

`src/seaside/` is a cozy top-down pixel game the kids designed: a kid in a seaside town who gardens, fishes, keeps chickens and sells what they gather at the market for seeds. No enemies, no fighting.
It is drawn with the same Sunnyside pack and painter as Whispering Woods — the town is library ground brushes and props laid out in `town.ts`, so `drawGroundCell`/`drawProp` paint it — and borrows that game's `walk`, `Input`, stick and loop, but none of its island.
The kid's fishing, digging and watering strips, the crop stages, soil and items are cut from the pack by `scripts/vendorSeaside.sh` into `public/seaside/`; re-run it rather than editing those files.
The rules are pure and tested: `garden.ts` (a crop grows a stage only while watered, and each stage drinks the water up), `fishing.ts` (reel while it bites, not before or after), `coop.ts`, `market.ts`, `save.ts` under the `seaside:save` key.
Cooking and decorating are the next things the kids asked for.

## Turbo Karts

`src/race/` is a kart racer in three.js with a chase camera: six karts, crystals on the road that hand out a turbo, an oil slick or a homing rocket, and a ladder climbed only by winning.
It borrows Battle of the Gods' `toon.ts` for the look and nothing else of that game; the rest of the playground lends it `createMenu`.

A track is a seed (`track.ts`): control points round a squashed circle, a closed Catmull-Rom through them, re-sampled every `STEP` metres so `s` is arithmetic on an index.
`makeTrack` re-rolls until no stretch of road comes within reach of another's barrier and no corner is tighter than `MIN_TURN_RADIUS`, so every seed is raceable, and `race.test.ts` holds it to that over thirty rungs.
`lateral` is metres right of the centreline facing the way the race runs; past the kerb is grass (`GRASS` of top speed) and at `BARRIER` a tyre wall, which is the only collision a kart has with the course.
Laps count on crossing `s` = 0 (`lapsCrossed`), backwards takes one away, and the grid starts on lap -1 behind the line.

`ladder.ts` is a formula rather than a table: each rung is a longer, twistier track in the next of four themes, with rivals allowed a larger share of their kart's top speed.
Winning the highest open rung opens the next and, while the garage lasts, a new kart (`carsUnlocked`); the player starts at the back of the grid, since the race is the overtaking.
`rival.ts` is the computer driver — aim up its own lane, lift for a bend in proportion to how much the road turns ahead — with a little rubber band (`BAND`) so a race stays close; the test that each of the first dozen tracks is lapped without help is what catches a generator change that makes a corner undriveable.
Items are drawn by place (`drawItem`): the leader gets oil and never a rocket, the back of the pack turbos and rockets.

On a touch screen the kart drives itself forward once the screen has been touched, so the left thumb steers by sliding and the right is free for the brake and the item.
Progress is under the `race:save` key; on the dev server `window.race` can start a rung, hand over an item, put the player on the last stretch, or hand the wheel to the computer for a recording.

## Playground Showdown

`src/school/` is a third-person 3D game on a school playground, designed by the kids: you can't go into the school yet, so the whole game is the big playground in front of it, and beating the bully there is what opens the doors.
The kids' answers are the spec: annoy the bully by throwing sand at him, which needs a spade, which another kid has (Lily lends it once you find her ball); then dodgeball until he says sorry and becomes a friend; then both a medal from the teacher and the doors unlocking; and you make your own kid at the start.
It borrows Battle of the Gods' doll (`figure.ts`, shrunk to kid size with a bigger head, and dressed in its `uniform` instead of the chiton: the jumper is the kid's pick, the rest is `SCHOOL_UNIFORM`), `toon.ts`, `batch.ts`, `follow.ts` and `bearing.ts`, and the playground's `createMenu`; its controls, HUD and page styles are its own, `sc-` prefixed.

The rules have no three.js in them and are what `school.test.ts` covers: `yard.ts` (layout, collision, and each obstacle's height so a ball sails over the roundabout and bounces off a tree), `quest.ts` (the story's stages, which only move forward in order, and every line anyone says), `dodge.ts` (ball flight, hits, the hero's auto-aim and `lead`, the bully's fetch-close-aim-throw loop), `look.ts`, `save.ts` under `school:save`.
A ball is only `live` until its first bounce, so one that gets past you is safe to pick up; the bully's wind-up glows for the whole of `WIND_UP` so every throw can be seen coming, and his aim is off by up to `SPREAD`, so moving is how you dodge. Losing every heart restarts the dodgeball and keeps the spade.
On the dev server `window.school` reads the state, teleports the hero and jumps the story to a stage.
The two school pages share `src/school/school.css`, linked from each page rather than inlined, since both need all of it.

Through the doors is `src/school/inside/`, its own page, opened only once the save says the bully said sorry. The kids' spec: a janitor mopping, who chases you once you have made mud in the science lab and walked it down his corridor; your homework missing, because Sam locked it in your locker by accident and lost his key, so you find the key, open the locker and hand it in to Mrs Patel; ten loose pages hidden round the school as a bonus nobody has to finish; no locked doors; and only the ground floor. They later swapped the stairs at the end for a door to the cafeteria, with an angry chef in it.
`floor.ts` is the plan on a one-metre grid — a square of corridors with classrooms off both sides, doorways (once locked, now standing open) just past three of its corners and a wall closing it in the fourth, where the last corridor ends at the cafeteria's door (`CAFE`: tables, a serving counter, and the kitchen behind it, `inKitchen`) — plus collision, line of sight (`canSee`; desks don't hide you, walls do) and the breadth-first `distances` the janitor and the kids path by. `pagePlaces` lays the pages out from a fixed seed so a save can list the found ones by id, one in the open corridor of each part.
`hall.ts` is the story (`mud`, `track`, `ask`, `key`, `locker`, `give`, `done`, under `school:inside`; muddy shoes are not saved), `janitor.ts` his wandering, chase and giving up when he has lost sight of you for `LOSE_TIME`, and `wander.ts` the corridor walk he and the kids share.
`chef.ts` is the cafeteria's chef, a side game the story does not need: he stirs with his back turned (only `CHEF_FEEL` gives you away) and turns round to glare every `STIR_TIME`; seen in his kitchen, or with one of his cookies anywhere in the cafeteria, and he chases, slower than you, until you are out of its door. Caught puts you outside it without the cookie; a cookie got out is counted in the save's `cookies`. `inside.test.ts` covers all five.
On the dev server `window.inside` reads the state, teleports the hero or the janitor, and sets the chef's state.

## Red vs Blue

`src/army/` is a third-person capture-the-flag game in three.js, designed by the kids: one soldier on foot who can drive a jeep or tank and fly a helicopter or plane; every mission won is a promotion, and each rank past Private brings one more soldier to order about (Follow, Hold, Charge); red versus blue rather than real armies; World War II and Modern Day picked at the start as two campaigns; a map per mission; losing every heart fails the mission.
They asked for "realistic" and then for it to look like Battle of the Gods, so it borrows that game's doll (`figure.ts`, in uniform), `toon.ts`, `batch.ts`, `follow.ts` and `bearing.ts`; nothing is vendored.

It is built as an entity system, chosen by the kids as the thing to learn from this game: `ecs.ts` is the `World`, and everything in a battle is an `Entity` — an id, a team and a place, plus whichever components it has (`health`, `arms`, `brain`, `car`).
`systems.ts` runs the battle as systems in a fixed order every tick (player, raids, brains, vehicles, spacing, bullets, flags, cleanup) and leaves `GameEvent`s behind; `main.ts` only turns the controls into a `PlayerInput`, draws the world, and reacts to the events with sound, sparks and banners.
None of `systems.ts` touches three.js, so `army.test.ts` fights whole battles headless — that is how the raid that steals your flag and the medic tent that heals you are tested.
A vehicle entity's `place` is its `Vehicle` itself, so moving one moves the other.

Weapons and soldier roles are data, not code (`weapons.ts`): a new weapon or kind of soldier is a row in `WEAPONS` or `ROLES`, the hero's kit grows with rank through `HERO_KIT`, and a thrown weapon is aimed by solving for the arc that lands on the target.
`brain.ts` is a state machine per soldier (`nextMind` is the only place one changes state): red guards chase whoever stole their flag, and `raidPlan` sends parties to steal yours; red carrying it home fails the mission.
`flags.ts` is capture the flag both ways: carried, dropped where the carrier fell, sent home by a friend's touch or after `RETURN_TIME`.
`missions.ts` is the map and collision, `vehicles.ts` the driving: every vehicle steers the way the hero walks (`steerToward`, camera-relative), which the kids asked for after the arrow keys only turned the camera, and a vehicle's armour is `SPECS.hp` drawn as metal hearts.
Nothing waits out in the open but what floats: jeeps and tanks are in the garage east of your flag, planes and helicopters in the aircraft hangar west of it (`layout.garage`, `layout.hangar`, both a `Shed`). Inside, the action button opens the choice; ground vehicles drive out of the doors over an `APRON` that `clear()` keeps empty, and aircraft rise through the hangar's roof, which opens while `World.roof` counts down. A vehicle that was blown up takes `REFIT` seconds before you can have another.
Every vehicle has a mark (`stats`, `vehicleName`): upgrade barrels take a kind up to `MAX_MARK`, each mark adding armour, damage and speed, and past that a `FIREABLE` one (the tank) gets a flamethrower in place of its gun. Upgrades apply at once to one you have out, and are kept in the save's `upgrades`.
Helicopters are Modern Day only. Jumping out of anything in the air opens a parachute, and an empty plane flies on and crashes.
Every map has the sea along its east side (`layout.sea`, `SEA` wide): your gunboat, warship and submarine (`MOORED`) are at the docks by your base from the first mission, `floats` vehicles never leave the water (`afloat`), and anything afloat can only be left close to a beach or riverbank (`toShore`, `SHORE`). Red's warships patrol off red's half from mission 2, and its submarines from mission 3; both are gunners like a red tank (`thinkGunner`).
A river (`layout.river`) runs across the middle of every map into the sea. It is `water` rects, which stop people and cars but never a bullet, with gaps for its bridges; the middle bridge is wider than the `LANE`. Boats sail up it but not past a bridge. Anyone walking or driving to the far bank goes by `viaBridge`, which is how raids and red tanks still reach your flag.
Every map has `TOWERS` watchtowers (`layout.towers`): a plank-walled ground floor with its door facing south, a first floor, and a railed deck on top. Anyone on foot has a height now: `stride` is the one way to take a step, sliding out of whatever is solid at that height (`pushOut` takes `y`, and a rect with `low` only stops people above it), stepping up onto any floor or stair within `STEP` (`support`), and refusing to walk into the side of a staircase (`stairsBlock`); falling is the caller's, at `FALL`, or `CHUTE` for a hero who jumped out of something (`Entity.chute`). Railings are `rail` rects, which stop walkers but never a bullet, so the deck is where you shoot down from; `clearShot` takes the shooter's height for that. Barrels sit on some of each tower's floors, and only open for someone on the same floor.
A submarine under way dives (`DIVE`) and is left out of `bodies`, so nothing sees or hits it; firing a torpedo brings it up for `SURFACE_TIME`, and it has to stop and surface before you can get out.
There is no medic soldier: the kids asked for a medic tent instead, the right-hand tent in your camp (`layout.medic`). Anyone blue beside it gets a heart back every `REST_TIME`, and a squad soldier down to its last heart walks back to it.
Some buildings can be walked into (`layout.rooms`, at least `MIN_ROOMS` a map): their walls are thin `wall` rects with a doorway facing the lane, so they stop people and bullets, and each is drawn on its own (`RoomView`) so its roof lifts and its walls fade while you are inside.
Yellow upgrade barrels (`barrel` entities with `loot`) stand at the back of every building and a couple in the open; walking into one opens it. The first holds the flamethrower and the second the rocket launcher (`lootIn`), and every weapon ever found is kept in the save's `found` and in your kit from then on. The 🎒 Supplies button beside the hearts pauses the battle to pick what is in hand.
The flamethrower does no harm itself: its flames set whoever they touch `burning`, and `burnSystem` takes a heart a second until it goes out.
Fire on the map is `fire.ts`, with no three.js in it: a wrecked vehicle burns for `WRECK_BURN`, flame landing within `FLAME_REACH` of a tree, tent, crate or house sets it alight, and every fire now and then spreads to the next thing that will burn (`SPREAD_REACH`, `SPREAD_CHANCE`), never past `MAX_FIRES` at once. Anyone who walks into one burns for `CATCH`; anyone whose vehicle is blown up under them is thrown clear of its flames first. A burnt-out thing is `burnt` and stays where it stood: the map is one merged mesh that a single tree cannot be taken out of, so `charred` draws a charcoal shell over it instead.
The corner's buttons sit above the full-screen touch layer (`z-index`), or the stick's zone swallows their taps.
On the dev server `window.army` can start a mission, teleport the hero, board a vehicle, upgrade one, send a raid and walk to the red flag; `army:save` keeps each era's wins, the weapons found and the vehicle upgrades.

## Zombie City

`src/zombie/` is Red vs Blue in a city full of zombies, asked for by the kids: you start at the south end and win by reaching the rescue helicopter on the helipad at the north end (`PAD_R`).
It reuses Red vs Blue rather than copying it: the same entity system shape (`ecs.ts`, `systems.ts` in a fixed order, events for `main.ts` to react to), and that game's bullets, collision, driving, auto-aim, controls, trooper and helicopter models and `army.css` are imported, not duplicated. Only `zombie.css` is its own.
The kids picked the goal and the reuse; everything else is a default to revisit: walkers from the start, runners from city 2, brutes from city 3, cars to drive, shops with supply crates, no squad and no day or night.

`city.ts` lays a city out from its level: a grid of streets `PITCH` apart, blocks that are towers, walk-in shops, parks or car parks, wrecks across some streets, and the plaza with the pad. `zombie.test.ts` walks every level on foot to prove the pad can always be reached.
A zombie's mind (`zombies.ts`) wanders, hunts what it sees and searches where it last saw or heard you, giving up after `SEARCH_TIME`. Every shot is a noise (`makeNoise`), so shooting draws the street in; in a car Fire is the horn, which is louder. Zombies further than `SLEEP` stand still, which is what keeps a big city cheap.
Every zombie is slower than you, so running always works. A car knocks walkers and runners flat above `RUN_OVER`, but a brute stops it dead and dents it. Hordes come in at a street crossing out of sight every `hordeEvery` seconds, never past `MAX_ZOMBIES` standing.
Crates hand out `SUPPLIES` in turn, the shotgun first. The furthest city reached is under `zombie:save`; on the dev server `window.zombie` starts a city, teleports, drives, and puts you by the pad.

## Islands

`woods/island.ts` is what someone built inside Whispering Woods: a brush id per cell and a list of things standing on it.
The island's own shape is never stored — the sea, the water's edge, the bank, its lip and the fence around them all come from the field's size alone — so `buildable` is the only thing that says where a child may paint, and the editor and the file format both defer to it.
Unpainted ground plays as grass, so a half-built island is still somewhere to walk.
Things that lie flat (dug soil, a rug) are their own layer, so a carrot plants *in* the soil rather than beside it; everything else takes its cell to itself.
`woods/ground.ts` draws the island's edge for both pages, and the game hands the editor its island through `handoff.ts` under `ww:island`, keyed off the same `?map=local` query Peaceful Plains uses.

## The island's outline

The coastline `coast.ts` works out from its neighbours is a guess at what somebody wants an island to look like, and describing one in prose was a slow way to find out it was the wrong guess.
`outline.html` hands over the pen: `coastTiles.ts` names every edge tile the pack cut — the grass water's edge and the sand one, the cliff's corners and feet, the ragged grass fringes, the seams, the fence — and the page lays whichever you pick in whichever cell you point at.
Nothing is worked out; `outlineDraw.ts` puts down the tile the cell holds, which is what makes the editor and the game the same picture.
The band outside the fence is all it draws: `editable` stops at `FENCE_RING`, since everything inside is the game's own ground and neither the walker nor the island editor asks the outline's permission.
Unlike the island editor it also zooms and pans (`camera.ts`), because a coastline is drawn a tile at a time along the very edge: the way out stops at the whole island, since there is nothing past it to see, and the way in at four times life size.

A cell is one character, so a saved outline is `FIELD` lines of `FIELD` characters — meant to be read in a diff and pasted into the source the day a drawn island becomes the built-in one.
`grownOutline` writes down what `coast.ts` would have drawn, so the page opens on the island as it stands rather than an empty sea, and drawing is editing.
It reaches the game through `handoff.ts` under `ww:outline` — not by query, unlike a map: the wood wears the last coastline drawn until someone starts over.

## Maps

Every map is `MAP_SIZE` (56) square, generated or hand-built, so the editor can open the world you are playing and the game can play a board you drew.
`mapFormat.ts` owns the file format: `encodeMap`/`decodeMap` (versioned, and validating — a map arrives from a file the player picked), `mapFromWorld`/`worldFromMap` to cross between the two representations, and `readyToPlay` for the unfinished-map offer.
A cell absent from an editor board is a *gap*, `null` in a `MapData`; only `fillEmpty` turns gaps into ground.

Bump `VERSION` whenever the arrays change shape — old files are then refused by name and version rather than half-read.
Every file also records the commit that wrote it (`writtenBy`, from `__BUILD_COMMIT__`), so `git show <commit>:src/mapFormat.ts` is the code that understood it, which is what a converter gets written from.
Unknown fields are ignored on read, so stamps like that can be added without breaking older maps.

A cell carries only its height and surface tile, so `world.ts` is the single rule for what the ground does underfoot.
`isLiquidTile` is sheet row 10, the cracked-pool cube in four hues; `isHazardTile` splits off lava, which the hero can wade at a heart a second (`hazard.ts`), from water and the teal and purple pools, which `blocksTile` keeps impassable.
Water blocks: it is what divides a generated map, and a river you can pay to cross divides nothing.
Only the editor can place lava, so a generated world never charges the hero a heart for the ground.
A new brush of either kind belongs in that row, or the rule needs revisiting — `palette.test.ts` pins every pool tile to a pool-sounding label.

The game and the editor hand work to each other through `handoff.ts`, never in memory: the game stashes its world seed (a world is a pure function of it), the editor stashes a map and asks for it back with `?map=local`.

## UI chrome

`src/chrome.css` holds what every page shares — the `--ww-*` custom properties, and the menu, stick, action-pad and tally rules that `ui.ts`, `stick.ts`, `actionPad.ts` and `tally.ts` build against.
A page's own `<style>` block holds only what is that page's, and loads after the shared sheet, so it wins any tie.
Neither lives in the TypeScript.

`tally.ts` is the corner count both games keep: Whispering Woods' logs and Peaceful Plains' gems are the same widget with a different icon.
Nothing up there places itself: `corner.ts` is the one top-left column, and hearts and tally stack in it in the order they were made.
That is what stops the gem count being drawn over the hearts on a screen narrow enough for ten of them to wrap onto a second row.

`sharedHead.ts` is the other half: a `transformIndexHtml` plugin that injects the shared `<head>` — charset, viewport, the Home Screen metas, the link to `chrome.css` — into every Rollup input.
A new page therefore gets the chrome by being listed in `vite.config.ts` and nothing else, which is what `sharedHead.test.ts` pins, along with no page having grown its own copy of a meta.
The injected `<link>` needs the hook to stay `order: "pre"`, or Vite's HTML pass never sees the href to hash it; and it is a `<link>` rather than an import from an entry module because `credits.html` has no script.

Pages are `viewport-fit=cover`, so the layout runs under the notch and the home indicator, and the `--ww-inset-*` properties (never a flat `16px`) are what keep the chrome clear of them.
What actually clears Safari's tab bar on an iPhone is Add to Home Screen, which the injected `apple-mobile-web-app-capable` enables.
Fullscreen is a menu item that hides itself where the API is missing, which on an iPhone it is — `createMenu` adds it for every game rather than taking it as a `MenuActions` entry, since it asks the game for nothing.
Class names are `ww-` prefixed, and the storage keys are `ww:` — from Whispering Woods, which is what this was called before it became a playground with more than one game in it.
The list page is a title and one button per game, borrowing the menu button's shape, and its backdrop is the game's own grass tiles: `backdrop.ts` renders a water-free flat world through `renderer.ts` rather than shipping a second copy of the art.

## What the editors share

There are three — the map editor, the island editor and the outline editor — and they are furnished from the same four modules rather than each keeping a copy.
`editorUi.ts` builds the sidebar: the swatch grid with its single-select bookkeeping, the tool row with its toggles, the tabs, the file buttons, the hint.
`painter.ts` is the drag — press lays down, dragging keeps laying down, the right button rubs out whichever brush is in hand, and letting go ends a stroke.
`panPad.ts` is the compass of arrows over the board's corner, which greys out an arrow when there is nothing that way.
`history.ts` is undo, and takes its own `clone`/`same`, since a snapshot is a `slice` for a drawing of characters and a JSON round trip for a board.

Undo records once per *stroke*, not per cell: `onStroke` is where each editor calls `record`, and a state no different from the last one is not a step.
A board that arrives whole — opened from a file, loaded from the game — calls `reset` instead, so undo cannot walk back into somebody else's map.
The `.ed-*` class names all live in `chrome.css`; a page's own `<style>` holds only what is that page's, which is why the map editor's height stepper is still in `editor.html`.
A fourth editor should be reaching for these, and anything it has to build for itself is a sign one of them is missing a part.

## Carrot Thief

`src/bunny/` is a third-person 3D game the kids designed: you are a bunny on a big farm, stealing from the angry farmer.
Their answers are the spec: the 3D look of Zombie City; `LEVELS` (50) levels, each harder, each wanting one special thing brought home to your burrow (`MISSIONS`, round in turn: the golden carrot, the farmer's hat off the scarecrow, the pie on the windowsill, his keys, the prize pumpkin, his lunch); burrow holes to escape through; carrots eaten to make poop, fired from a poop pistol and a poop bazooka found lying on the farm; farmers with health that poop takes away, but only while a thrown carrot has them distracted; and when a farmer catches you he shouts "Get off my lawn!" and you have to find your way out of a dungeon that grows with the level.
It borrows Red vs Blue's collision (`pushOut`, `clearShot`, `solidAt`), controls and `army.css`, and the gods' doll for the farmer; the bunny is built from spheres in `models.ts`.

`farm.ts` is one fixed farm, the same every level so it can be learned; `bunny.test.ts` walks it to prove every hole, weapon, thing and patrol point can be reached.
`game.ts` is all the rules, with no three.js in it. `difficulty` is the one place a level gets harder: more farmers (up to four), more health, further sight, a shorter knockout and a shorter moment of surprise; the test holds every dial to never getting easier from one level to the next.
A farmer walks his rounds, hears a carrot eaten within `HEAR`, and when he sees you (from `EYE` height: hedges hide a bunny, fences do not) stands surprised for `surprise` seconds and then sprints, faster than a bunny can hop, so being seen means breaking his line of sight or diving down a hole. A hole takes you out of the one furthest from every farmer (`escapeHole`).
With nothing else to do, the action button throws a carrot `THROW` ahead; every farmer within `LURE_HEAR` of where it lands walks over to stare at it for `DISTRACT_TIME`, and only notices a bunny within `NOTICE`. Poop only hurts a distracted farmer (`harm`); hitting one who is not distracted makes him turn and sprint. At no health he is knocked out, and gets up again with all of it.
Each carrot eaten is `POOP_PER_CARROT` poop, up to `MAX_POOP`; a weapon is a row in `WEAPONS`, and the bazooka's splash hits every farmer near where it lands. Weapons found stay found. The kids asked for a button per weapon: the pistol has Fire (Space) and the bazooka its own (`showBazooka`, B), which `Input.use` names; the bazooka button latches a tap shorter than a frame so a quick one still fires.
Caught, the thing goes back to its place and you are in the dungeon (`dungeon.ts`): a row of rooms from the cell to the way-out hole in the last, each room between with a gate on its far side opened by its lever or by carrying its key up to it, and rats running across that send you back to the room's door. `challengeRooms` and `ratsIn` grow it gently with the level (one room and no rats on level 1, at most five rooms and three rats a room), and rats never run at half a bunny's speed; the test walks out of it on several levels. Its coordinates are its own, centred on the origin so `pushOut` keeps you in, and `buildDungeon` draws it at `CELL`, off the edge of the map.
Progress is the next level and the weapons found, under `bunny:save`; on the dev server `window.bunny` starts a level, teleports the bunny or a farmer, arms the bunny, throws it in the dungeon and moves it about there, and presses the action button.

## Special Delivery

`src/mail/` is a third-person 3D game the kids designed, in two halves picked on the title screen: be the mailman and post letters without the dogs catching you, or be the dog and chase the mailman all over town, over the roofs and in cars.
Their answers are the spec: the computer plays whichever side you are not; the mailman's round is a street of houses with a dog in some gardens; the town has roofs you climb up to and jump between; and a sunny town in Zombie City's 3D style.
It borrows Red vs Blue's collision, driving (`drive`, `steerToward`, `canBoard`), controls and `army.css`, Zombie City's car model, and the gods' doll for the mailman; the dogs are built from spheres in `models.ts`.

`town.ts` lays out both places. The street (`layoutStreet`) is houses down both sides, each behind a fenced garden with its gate on the pavement, a mailbox by the door and a kennel. The town (`layoutTown`) is a grid of blocks of four flat-roofed buildings round a `ROOF_GAP`-wide gap, a ladder up each block, and plank bridges from roof to roof across some roads; a bridge is a rect with `low` set, so a car drives under it and `floorAt` lets you stand on it.
`moves.ts` is the parkour for both dog and mailman: run, jump (`JUMP_V`, `GRAVITY`), climb a ladder, and fall off any edge to the street. Neighbouring roofs differ by no more than a jump reaches, and the test makes a running jump from one roof to the next.
`street.ts` is the mailman's round (`roundAt`: more letters, quicker dogs, shorter naps each round). A dog naps and wakes, chases a mailman inside its fence but is clamped to its garden, and a treat tossed near its garden keeps it eating for `TREAT_TIME`. Caught costs one of `TRIES` and puts you back outside the gate.
`chase.ts` is the dog's round, and the kids' second pass at it: no clock, and it ends when the dog splats the mailman with the poop bazooka (its own button, B, `RELOAD` between shots, auto-aimed at him within `AIM_ARC` when the dog can see him). He strolls the roads (`routeTo`), runs from a dog within `SCARED` (for a ladder further from the dog than he is, over the roofs, jumping the gaps where there is roof beyond), and his hunger rises, `RUN_HUNGER` times quicker while he runs, so chasing him is how you make him hungry. Full, he walks to a Burger Barn or a Chicken Shack (`town.restaurants`, `BURGER_SHARE` of the time a burger) and sits inside for `EAT_TIME`; `seen` hides him from a dog outside its walls, so finding which one he is in is the game, and the arrow points at him only while he is seen, at the nearest restaurant otherwise. The restaurants are made-up names on purpose: the site is public, so no real brand goes on it. `chaseAt` makes each round's mailman quicker and further off.
The kids then asked for it more realistic, and picked a busy town and real sounds. `traffic.ts` is the town going about its day, with no three.js in it: cars keep to the right-hand lane (`LANE`, clear of the cars parked at `PARKED`), wait at the `STOP_LINE` for traffic lights that are never green both ways (`lightAt`, each crossing at its own point in the `CYCLE`), queue `GAP` behind the car in front, and brake and honk for a dog, a mailman or a driven car in their lane; people walk round every block's `PAVEMENT` and jump when a dog charges past. Nothing in it can hurt anyone; cars only get in the way, and push a dog or a driven car aside. The mailman's street has a few cars and walkers of its own. `sounds.ts` shapes real-sounding barks, steps, engines, horns, a shop bell, a gate's creak, a mailbox's clunk and birdsong out of noise and oscillators, so there are still no sound files. Then they asked for it to look more like the real world: a sky dome fading from the horizon's haze to blue with the sun in it, framed windows with sills, chimneys, front steps and mown lawns on the houses, kerbs and street lamps, and shopfronts with awnings, parapets and roof kit on the town's buildings, all still merged into one `Batch`.
Progress is each half's round, under `mail:save`; the bazooka button latches a tap shorter than a frame, as Carrot Thief's does; on the dev server `window.mail` starts either half, teleports the player or the mailman, turns the camera, and posts a letter.

## Midnight Munchies

`src/munch/` is a horror game the kids designed, in a fast-food restaurant after closing, with mascots that chase you. Their answers are the spec: scary with jump scares but not as scary as it could be; steal the food, which scores and makes the mascots angrier; 30 levels; caught means a jump scare and the level again, keeping earlier levels' points; hide under tables, in the toilet stalls and in the cupboard; and a second mode where you are a mascot catching the kids who sneak in for the food.
The restaurant is Rumble Burger, and the everyday mascots (Big Bun and his bigger grandad Big Bun Senior, Cluck, Frank, Pizza Pete, the vanilla, strawberry and chocolate milkshakes, and a chip packet whose chips duck in and out with an eye on each tip, and Big Fat Cookie, a sandwich cookie that is not any real brand's, and Sundae Bob, `models.ts`) are made up for this game, deliberately not any real restaurant's or any other game's. The kids then asked for its clown, with a creepy face and an R on the logo for the restaurant's name: Rumbles, in a purple and green striped suit with the R badge (`logoTexture`, drawn on a canvas), who has `CLOWN_LEVEL` (level 3, one of the first few, as they asked) to himself, a little quicker and sharper-eyed than that level's usual mascots but still slower than you, laughing somewhere in the building now and then. The thief plays in first person with a torch, so the scare comes at the screen; the mascot plays in third person.

`restaurant.ts` is the one building: kitchen, storeroom and toilets at the back, the service counter, the dining hall of tables, the soft-play area in its east end (`PLAY`: a climbing frame with a tunnel under it, a crawl tube, a slide and the ball pit, `PIT`, all hiding places, behind nets that are `rail` rects so a mascot sees through them but nobody walks through), which opens east into the play wing the kids asked for when they wanted a bigger playground (`WING`: a two-floor climbing tower with a tunnel under it and a tube slide, a big ball pit, a crawl tube, a playhouse, a roundabout and a birthday party table with food on it). `HALF_W` reaches out to the wing, so the main hall's own walls at `MAIN_W` are rects of their own rather than the edge of the map, the way out in the south wall, and the hiding places, plus the one-metre grid the mascots and kids path on (`openCells`, `distances`, `nextStep`); the test walks it from every den to every hiding place and food spot.
`thief.ts` is the thief's rules: `levelAt` adds food, mascots, speed and sight each level, though a mascot never outruns you even at full anger. A mascot sees you in front of it (`FOV`) or right beside it (`FEEL`), chases, searches where it lost you, and comes to look where it heard a grab (`NOISE`). Hiding beats one that did not watch you go in; one that did (`sawHide`) comes and pulls you out. Stealing `need` opens the way out. Now and then, while nothing is chasing you, a face looms in the dark ahead and is gone (`peek`): the toned-down scares, harmless by rule.
`catcher.ts` is mascot mode: kids come in through the open front door, go for the food, run out with it, and hide when they see you; a hiding place you watched one go into takes a BOO. Too many getting away loses the night.
`main.ts` stages the scare: the mascot that caught you leaves the room and its face lunges up to the camera, with a red flash, a shake and a short sting (`sounds.ts`), all over in a second and a half. The lamps flicker and only the nearest few are real lights. `music.ts` plays its jingle on a music box, and something quicker during a chase.
Progress is the next thief level, the next mascot night and the points, under `munch:save`; on the dev server `window.munch` starts either mode, teleports, turns the camera, moves a mascot, and makes a face peek.

## Block Tribes

`src/tribes/` is a blocky 3D sandbox the kids designed: collect materials, build a town, and lead an army against colour tribes. Their answers are the spec: blocky 3D; made-up tribes told apart by colour (you are Blue); buildings picked from a menu and put down whole; you lead an army rather than fight alone; wood, stone, food, iron and gold (no gems); two modes, creative (everything free, no tribes) and survival; you start alone gathering by hand, and houses bring villagers who help; and land that goes on for ever, with new tribes further out. The name was ours, since they didn't pick one.
It borrows Red vs Blue's controls (its Follow, Hold and Charge buttons are the army's orders, and its swap button is Build) and `army.css`, and the gods' `toon.ts`, `follow.ts` and `bearing.ts`; the people, buildings and land are its own blocks.

`world.ts` is the land, a pure function of the seed: block columns from value noise, sea under `WATER`, and trees, rocks, bushes and iron and gold boulders from a hash, thinned so no two touch. It is cut into `REGION` squares; home is the one at the origin, and `siteAt` puts a village in most of the others (always one in the first ring), `ringOf` rings out from home, and the ground round each village and round home is flattened. `Land` memoises it.
`buildings.ts` is the building menu (`BUILDINGS`, `MENU`), costs, footprints, and a village's layout and garrison (`village`, `garrison`), which grow with the ring.
`game.ts` is all the rules, with no three.js in it: the hero's swing (`swingTarget`: a foe, a village's building, or a node to harvest), villagers (seek the nearest node of their material within `WORK_R` of the hall, work it `LOAD` times, carry it home), soldiers (follow, hold, or charge the nearest village's hall, falling back to follow once it is beaten), guards that never chase past `LEASH`, towers, arrows, and placing and knocking down buildings. Walkers path by `flowTo`, a breadth-first map of steps back from the goal over a window just big enough to reach them (`routeTo`; past the biggest window, to a waypoint on the way), so a charge goes round every tree rather than into one. Nothing is too steep to climb, only slower (`CLIMB`): when stepping up was limited to one block, a march off a cliff into a hollow never came out again. Villages wake within `AWAKE` of the hero and forget their guards when far.
The kids then asked for the tribes to fight each other, and for a village you beat to turn your colour. Every village has a `ruler` (itself, you, or the tribe that took it, in `rulers`), every soldier fights for a side, and anyone on another side is a foe. Every so often (`RAID_EVERY`) each tribe's village sends a raid (`raid`) at the nearest rival within `RAID_RANGE`, never at you; raiders who knock its hall down `conquer` it, recolour it, and stay as its guards. A village you beat is yours: blue, unguarded, and its towers shoot your enemies. `tribes.test.ts` plays it headless, including charging and beating a village on several seeds.
`scene.ts` meshes the land a `CHUNK` at a time, only the faces that can be seen and the nodes baked in, so a used-up tree is a chunk to remesh; buildings are one mesh redrawn when `builtVersion` moves.
Progress is under `tribes:survival` and `tribes:creative`; the land itself is never saved, only its seed. On the dev server `window.tribes` starts a mode on a seed, teleports, gives materials, builds, trains and orders the army, and sends a raid.

## Music

`music.ts` plays the songs in Carrot Thief and Special Delivery, made on the spot with Web Audio so no game ships a sound file. A `Song` is three lines on a grid of sixteenth notes (a kazoo-ish square lead that scoops into each note, a tuba-ish triangle bass, and `k`/`s`/`h`/`w` drums) plus a slide whistle at the end of each loop; the kids asked for music that is exciting but funny.
The songs live with their games (`bunny/songs.ts`, `mail/songs.ts`), and `music.test.ts` holds every one to real notes and lines that loop evenly inside each other. `intensity` speeds a song up by up to a third while the chase is on.
`musicButton` puts a 🎵 button under the menu button, above any panel so it can be turned off from the title, and the choice is kept under `music:muted`.
