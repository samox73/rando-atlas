# Rando Atlas

An offline desktop visualizer for Pokémon Randomizer ZX logs. The initial supported input is **HeartGold, ZX 4.6.1**. Rust + nom parse the log into a versioned model; Tauri hosts a React/TypeScript UI. No ROM is read or modified.

## Try the PoC

- **Windows:** open `artifacts/Rando-Atlas.exe`, then choose **Import log** or drop a `.log` file into the window. WebView2 is required (normally already installed on Windows 10/11).
- **Linux:** Build locally with `bash scripts/build-linux.sh`, then run `./artifacts/rando-atlas-linux`. This requires compatible system GTK 3 / WebKitGTK 4.1 libraries and glibc.
- The last successful import is remembered locally when storage permits. JSON exports can also be imported. Files are never uploaded.

## Included

- [Everforest Dark](https://github.com/sainnhe/everforest) (hard contrast) by default, including a dark native Windows window theme and matching startup background.
- Each catalog has its own filter row, kept per tab until cleared or another run loads. Pokémon: text over names, abilities and learned moves (level-up, egg and this run's TM/HM assignments, with a move-source selector and a hint showing how each match is learned; tutor compatibility is never inferred), type, and collapsible min/max bounds for all six base stats and total. **Clear all filters** resets every filter on the tab but keeps sorting; **Reset stat bounds** resets only the bounds. Optional compact row density.
- Ordered multi-column sorting, independent directions, priority controls, and Shift-click headers. Default: Sp. Atk descending, then Speed descending. Secondary sorts break ties.
- Global lookup for Pokémon, locations, items/machines, trainer battles, moves and abilities, with its own query that never filters a catalog. TM searches also match their randomized move names. Five results per group with **View all N**; ↑/↓, Home/End, Enter and Escape work from the search box, and a click outside dismisses it.
- The Pokémon and Moves catalogs fill the window: the table is the one vertical scroll area and its column headings stay visible.
- Incoming damage on Pokémon details is grouped by 4×, 2×, ½×, ¼× and 0×, each with a plain-language heading; neutral types sit behind a disclosure. Red marks weaknesses, green resistances and solid green immunities, in Party defense too.
- Pokémon details: stat bars, abilities, held items, level-up and egg moves, TM/HM compatibility, logged evolution links/changes, encounter locations, trainer appearances.
- Location details: encounter tables with slots and level ranges, shops, and items held by local wild Pokémon.
- Trainer details: battle ID, team, levels, abilities, held items, and moves.
- Item details: shops, wild holders, trainer appearances, Pickup level bands, machine assignments, and compatible Pokémon.
- Compare up to four Pokémon: named chips in selection order, removable even when a filter hides them. JSON export; run journal and parse diagnostics.
- Pokémon rows: click anywhere that is not a control to open details. Favorite and Party toggles appear on hover and keyboard focus. A full party is never changed silently; the alert offers Open Party.
- Expanded sections (party moves, neutral matchups, encounter tables) stay as they were when you return with Back.
- In **Party → Offensive coverage**, choose one or two defending types to see recorded moves that hit for 4× or 2×. On a Pokémon overview, expand **Super-effective party moves** under **Incoming type effectiveness** to compare randomized base Attack against Defense or Sp. Atk against Sp. Def. These comparisons use the run’s type chart and exclude battle modifiers, fixed damage and moves whose attacking type is unknown.
- Empty results list the active filters with a one-click reset; a log that records none of something says so instead.
- History: every catalog, comparison and detail visit is an entry. Back/Forward in the detail toolbar, Alt+Left/Right and mouse side buttons step through it and restore the scroll position (including the table's) and focus. Close returns to the catalog the detail was opened from. Ctrl+K opens a separate lookup anywhere without filtering the catalog. Escape closes one layer at a time (menu, search, then detail). Opponent detection replaces its own entry instead of piling up history.
- Party sync: readings from DeSmuME are applied while the party is live. Editing a move or member by hand pauses sync and keeps the edits; **Resume sync** previews the differences, saves the edited party and offers **Restore edited party**. A failed, empty or incomplete reading disables Resume until a fresh read succeeds. Restore includes saved moves for benched members. Uncheck Keep in sync to use manual reads.

**The log's INI column is Speed.** The app labels stats HP, Attack, Defense, Sp. Atk, Sp. Def and Speed everywhere. Internally, stats are always stored as HP, Attack, Defense, Special Attack, Special Defense, Speed. The log uses `SPD` differently in two sections; the parser treats those sections separately.

## Data limits

Trainer import supports both ZX's detailed multiline format and compact `#8 (Youngster Joey) - TOGEKISS Lv4` format. Compact teams retain names, levels and any recorded held items; abilities and moves are explicitly marked as unrecorded. Saved `.log` imports are reparsed when the app reopens, so parser fixes also apply to the remembered run. Old JSON exports retain their parsed data; reimport the original log to repair those.

Each Pokémon overview includes incoming effectiveness for all 17 Gen IV attacking types. Multipliers combine the Pokémon's logged types, including 4×, 0.25× and immunities. Recorded type-chart replacements are applied before combining dual types, including this run's Ghost/Dark-versus-Steel updates. The chart excludes abilities, held items and situational battle modifiers. Unsupported types or unrecognized chart replacements show an unavailable message rather than guessed values.

Moves and abilities are clickable throughout Pokémon details, teams, comparison, machine details, and tutor replacements. The **Moves** and **Abilities** catalogs and global search open the same linked detail pages. Move details include Gen IV type, category, power, accuracy, PP, priority, target, contact, and battle effects. Ability details include battle effects and the original HGSS description. Reverse links use the imported run's learnsets, TM/HM assignments, ability slots, and trainer teams; they do not substitute vanilla learnsets. Named moves, abilities, and recorded items/Pokémon inside effect descriptions are linked too.

Reference data covers all 467 Gen IV moves and 123 abilities, bundled offline from [Pokémon Showdown](https://github.com/smogon/pokemon-showdown/tree/c554f804259b7fd460bc9f67e12f9a111b33f393) with [PokéAPI's HGSS ability descriptions](https://github.com/PokeAPI/pokeapi/tree/5787c890a4d0650e4c624bf1d17e5e7286b4500c/data/v2/csv). Generation-specific overrides prevent modern stats/effects from being used. Source revisions and attribution are in `public/reference/`; run `node scripts/build-reference.mjs` to regenerate the checked-in JSON. These are standard Gen IV reference mechanics, not ROM-extracted values. Logs with altered move mechanics may differ; unknown names show an unavailable message. Battle effects and in-game descriptions do not constitute an exhaustive catalog of overworld mechanics.

Pokémon table icons and detail sprites are bundled locally for all 505 species/forms in this run and work offline. Icons and HeartGold/SoulSilver artwork come from [PokéAPI/sprites](https://github.com/PokeAPI/sprites); source attribution and the upstream license are included under `public/sprites/`. Alternate forms are mapped by name because ZX's form IDs are not National Dex numbers. Unknown species display a neutral placeholder. To restore the checked-in assets, run `node scripts/fetch-sprites.mjs`.

The log does not contain trainer-to-location mappings, trainer bag items, randomized field/hidden item placements, comprehensive key item data, item descriptions/prices, or exact encounter-slot weights. The UI labels these gaps. Trainer-held items are appearances, not obtainable sources. Shop grouping uses a small explicit HeartGold town-name mapping from the shop labels.

All recorded item names are retained, regardless of category. TM, HM, and Berry categories can be recognized reliably; other names are under **Other item**, including any recorded key items. No vanilla item locations or descriptions are substituted for missing randomized data.

The moveset header logs only one evolution link for some branching species (e.g. Eevee). The evolution family view supplements these partial links with bundled Gen IV reference branches, then applies logged condition changes in order. Reference conditions are labeled; unrecorded conditions for randomized evolution targets remain unknown. Tutor replacement moves are in the journal, but tutor compatibility is not supplied by this log. Static encounters and trades retain their logged descriptions; their locations are not inferred. Wild encounter rows are kept as slots; repeated species are not converted into invented probabilities.

Unknown sections are retained in JSON and shown in the journal. Bad records generate line-numbered warnings. Files without a base-stat table are rejected. Other ZX versions are unvalidated and produce a warning. Import limit: 32 MB. ROM extraction and a full reference item catalog are later work.

## Build from source

Install Node.js 22.12+ (24 LTS recommended), Rust stable, and [Tauri's OS prerequisites](https://tauri.app/start/prerequisites/). Windows requires MSVC C++ Build Tools and WebView2. Ubuntu/Debian requires `build-essential libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libssl-dev`.

```sh
npm ci
npm run desktop
```

Build installers on the destination OS:

```sh
npm run package -- --bundles nsis       # Windows
npm run package -- --bundles deb,appimage # Linux
```

The root Cargo workspace puts build output under `target/`. The parser is its default member, so `cargo test` does not need desktop libraries. `src-tauri` is a thin desktop wrapper; `crates/log-parser` has no Tauri dependency. The frontend queries the parsed model in memory; no database or service is needed.

For the local WSL environment, `scripts/build-linux.sh` and `scripts/build-windows.sh` build standalone binaries into `artifacts/` after `npm run build`. The Windows script uses `cargo-xwin`, the Rust MSVC target, and clang/lld/llvm. These helper scripts use a Cargo cache under the Linux user's home to avoid slow compilation on a Windows mount.

On this machine, double-click `build.cmd` (or run `build.cmd nopause`) to rebuild `artifacts/Rando-Atlas.exe` in one step: it runs `npm run build` with the bundled Node in `../.rando-tools`, then `scripts/build-windows.sh` through WSL. Close the app first; the script refuses to run while it is open.

## Parser CLI and verification

```sh
cargo test -p rando-log
npm test
npm run build
cargo run -p rando-log -- "path/to/randomized.nds.log" run.json
```

`scripts/check-log.sh` imports the user's original log from the parent directory into `.preview/run.json`; that generated data is ignored by Git. With `npm run dev` running and that JSON generated:

```sh
npx playwright install chromium
node scripts/ui-smoke.mjs
node scripts/reference-smoke.mjs
node scripts/navigation-smoke.mjs
node scripts/search-smoke.mjs
node scripts/party-sync-smoke.mjs
node scripts/watcher-smoke.mjs
```

`search-smoke.mjs` checks the catalog at 960 × 640 (at least four complete rows, one scroll area, sticky headings, compact density) and at 125% zoom, keyboard lookup of all 48 "route" locations, per-tab filters without leakage between Moves, Pokémon and Party, a TM-only move filter, and Clear all keeping sorting.

`navigation-smoke.mjs` walks row 161 → Pokémon → a late TM move, Back/Forward with exact scroll and focus, side buttons (synthetic events), Close, comparison order, Escape layering and Ctrl+K over details. `party-sync-smoke.mjs` mocks the desktop bridge to send delayed, repeated, incomplete, failed and disconnected readings while the party is edited. Physical mouse side buttons in WebView2 and a real DeSmuME session still need a manual check in the desktop app.

The smoke check covers importing all 505 Pokémon, complete ordered sorting, combined stat bounds, global search, cross-linked details, Back, comparison, and reopening the saved import. `--native` connects to a test WebView2 instance on port 9223 and imports the actual `.log` through Rust instead. Remote debugging is not enabled in the normal application.

The reference smoke check covers move/ability navigation, reverse learner links, machine links, linked effect text, legacy move names, catalog filters, and trainer links. It also accepts `--native`; set `RANDO_TEST_LOG` to the input log path when running against a packaged test instance.

`scripts/trainer-smoke.mjs` verifies compact trainer cards, teams, Pokémon/item links and remembered imports. It defaults to a parsed compact log at `.preview/sam.json`; override with `RANDO_TRAINER_JSON`. For `--native`, also set `RANDO_TEST_LOG` to the corresponding original log.

`.github/workflows/build.yml` builds and tests on Windows and Ubuntu and uploads packages as CI artifacts; it does not publish releases.

## Next steps

1. ROM-assisted extraction for randomized field items and verified trainer locations.
2. Bundled generation-specific item categories/descriptions and complete evolution metadata, with source labels.
3. Encounter method/level filters, notes/favorites, and spoiler controls.
4. Additional randomizer versions and games via separate import adapters.

Favorites and the six-species party are saved automatically in the desktop WebView's local storage, separately per game, seed and settings string. The source log and JSON export are not modified. These selections stay on this computer and are not included in exported run JSON. Right-click a Pokemon name or sprite for favorite/party actions, or use the buttons in its detail view. Sidebar shortcuts open saved Pokemon directly.


Details now replace the main list while the sidebar remains usable. Close details returns to the list and its filters.

### Live opponent display

Start **Opponent scanner** in the sidebar. Browsing, Back, Close, search and comparison leave detection running. **Stop** ends detection. Importing another run also stops it.

- **Docked panel** is the default. Adjust the width with the slider. On narrow windows the panel floats over the workspace. Hide it with × until the next opponent, or bring it back with **Show opponent**.
- **Sidebar only** keeps the current opponent accessible without opening a report.
- **Separate window** opens Battle Assistant. Choose **Compact** to see only the opponent, or **Battle** to return to the comparison. Use the pin to toggle always-on-top, **Dock** to reattach it, or close the window to continue in the sidebar. Keep the main app running.
- Atlas remembers the position, size and maximized state of both windows across builds. Close either window normally to save its layout. Closing Atlas also saves the open assistant. If a monitor is disconnected, the window opens on an available display.
- **Auto-open overview** lets you choose whether battle starts and switches navigate to the full overview. A repeated reading leaves your current page alone. Consecutive opponents with identical species, form and level can be indistinguishable.

The report shows randomized base stats, possible abilities, incoming damage and up to four recent level-up moves. These are learnset entries. Actual moves can differ. OCR has no level reading, so it shows the end of the learnset. Select **Keep last opponent** to retain the report between battles. The companion shows a waiting message otherwise.

#### Battle Assistant

1. Start the sidebar scanner and choose **Separate window**. The wider view follows active Pokémon in US HeartGold and SoulSilver on Windows with DeSmuME. In doubles, select one Pokémon on each side using the four HP buttons. If a selected Pokémon faints, the comparison follows its surviving partner. Navigation, party order and manual sync settings do not change who is active.
   - Damage and KO warnings apply to the selected pair. Spread moves use the [Gen IV spread modifier](https://github.com/smogon/damage-calc/blob/master/calc/src/mechanics/gen4.ts#L657-L660) when multiple targets are alive. Moves that target the user's partner also show that partner's type multiplier. The estimates do not predict targeting, redirection or combined damage from multiple attackers.
2. Check both sets of weaknesses, resistances and immunities under the HP bars. The active types and logged chart changes are used. The assistant accounts for selected revealed ability immunities, including Levitate, Water Absorb and Flash Fire. Hidden abilities, move exceptions, items or battlefield effects can change the matchup.
3. Compare stats with their stages applied, or check **Base stats** for the randomized species values. The Speed difference does not predict move order. Select a saved party member to preview its base stats and known moves. **Return to active** resumes tracking. This preview also works with OCR or an incomplete reading. No party edits are made.
   - Both sides share a scale for the five combat stats. At the higher active level L, the scale starts at 3 × L + 5. Max HP has its own scale starting at 4 × L + 10. Base stats use 150 as the starting point. Each scale expands to fit the highest value it shows, including the original value before stage changes. Green extensions show gains and red stripes show losses.
   - The signed difference on each row is your stat minus the foe’s corresponding stat. Hover over a move on either side or focus its name with the keyboard to highlight the attacker’s Attack against the defender’s Defense, or Sp. Atk against Sp. Def. The heading shows the two values used in that matchup.
4. Your active moves include PP, type effectiveness and same-type attack bonus (STAB) markers. The opponent starts with possible level-up moves. **Reveal foe moves, item & ability** shows the actual move slots and equipment. Click either Pokémon, move or ability to open its details in Atlas.
5. Revealing both movesets enables **Estimate damage per hit** for live, conscious battlers with a supported chart. Live stats and damage estimates apply [Huge Power and Pure Power](https://github.com/smogon/damage-calc/blob/master/calc/src/mechanics/gen4.ts#L530-L536) to physical Attack after stat stages. A hidden foe's ability stays hidden until revealed. Estimates include type multipliers, STAB and physical burn penalty. They omit weather, items, screens, other damage-modifying abilities and situational effects. Critical rolls assume a critical hit is possible. Special formulas and variable moves may have no estimate. Damage can exceed these baselines.

Implementation references include the [HGSS BattleMon layout](https://github.com/pret/pokeheartgold/blob/master/include/battle/battle.h#L203-L262), [type numbers](https://github.com/pret/pokeheartgold/blob/master/include/constants/pokemon.h), [item IDs](https://github.com/pret/pokeheartgold/blob/master/include/constants/items.h) used for the offline item labels in `src/data/hgss-item-names.json`, and the [Gen IV calculation order](https://github.com/smogon/damage-calc/blob/master/calc/src/mechanics/gen4.ts).

#### Scanner sources

The opponent scanner's main mode reads the current foe from a running DeSmuME on Windows, for US HeartGold or SoulSilver. Click Start in the scanner panel. Rando Atlas finds the emulator and the game in its memory, then reports each new foe once the battle has started and two readings agree. The species number from memory is mapped to the log's species by National Dex number, and Deoxys, Wormadam, Rotom, Giratina and Shaymin forms by their form number. The emulator's memory is only read, never written. Memory locations follow [NDS-Ironmon-Tracker](https://github.com/Brian0255/NDS-Ironmon-Tracker)'s HGSS tables. In double battles only the first foe is shown. Other emulators, other platforms and non-US versions use the screen OCR fallback below.

The screen OCR fallback (under "Screen OCR (other emulators)") captures a user-selected monitor region and recognizes English species names locally using bundled Tesseract.js data. Choose a screen, drag over the opponent name, then Start. Keep the emulator visible; moving it requires selecting the region again. Stop ends scanning. OCR uses uppercase character restrictions, grayscale and thresholded images, and name-dictionary matching. Agreement between image treatments is preferred; otherwise the closest dictionary candidate with at most a 50% error ratio is used. Before running OCR, the scanner checks the same crop for a high contrast line of letters. After two scans without a name it shows Waiting for battle and continues checking that crop. Two consecutive matching names confirm a detection. Other text in the same spot can still be mistaken for a battle name. Browsing leaves the scanner active. Nicknames, unreadable pixel fonts and unlabelled alternate forms may require manual navigation. Capture availability on Linux depends on the display server and screen-capture permissions; capture errors appear in the scanner panel. Screen images are processed in memory and are not saved or sent over the network.

The scanner shows the processed name crop and raw readings. The same display controls apply to both detection methods. Sprite comparison remains a planned fallback, not part of this OCR pass.

The Party tab lists your members (right-click any Pokémon to add it), or, in the desktop app, reads them and their moves from a running DeSmuME (US HeartGold/SoulSilver; "Keep in sync" re-reads every 3 seconds, and Hidden Power gets its real type from the IVs). It shows four move slots for each member; suggestions are its level-up, egg and TM/HM moves, and `Hidden Power Fire`-style names set Hidden Power's type. Its type coverage table shows, for each of the 17 Gen IV types, the minimum incoming multiplier among members (your best answer to that type, so a weak cell is a gap no member covers) and the number of damaging moves of that type the party knows, which is what matters against Wonder Guard. It applies logged type-chart replacements; move types come from the Gen IV reference data. Abilities, held items and situational battle effects are excluded.

