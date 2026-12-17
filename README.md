# Rando Atlas

An offline desktop visualizer for Pokémon Randomizer ZX logs. The initial supported input is **HeartGold, ZX 4.6.1**. Rust + nom parse the log into a versioned model; Tauri hosts a React/TypeScript UI. No ROM is read or modified.

## Try the PoC

- **Windows:** open `artifacts/Rando-Atlas.exe`, then choose **Import log** or drop a `.log` file into the window. WebView2 is required (normally already installed on Windows 10/11).
- **Linux:** `chmod +x artifacts/rando-atlas-linux && ./artifacts/rando-atlas-linux`. This locally built binary requires compatible system GTK 3 / WebKitGTK 4.1 libraries and glibc. Build from source on your distribution if its runtime is older than the build host (Ubuntu 26.04).
- The last successful import is remembered locally when storage permits. JSON exports can also be imported. Files are never uploaded.

## Included

- [Everforest Dark](https://github.com/sainnhe/everforest) (hard contrast) by default, including a dark native Windows window theme and matching startup background.
- Min/max filters for all six base stats and total; type filter; ability and learned-move text matching.
- Ordered multi-column sorting, independent directions, priority controls, and Shift-click headers. Default: SpAtt descending, then INI descending. Secondary sorts break ties.
- Global name search for Pokémon, locations, items/machines, and trainer battles. TM searches also match their randomized move names.
- Pokémon details: stat bars, abilities, held items, level-up and egg moves, TM/HM compatibility, logged evolution links/changes, encounter locations, trainer appearances.
- Location details: encounter tables with slots and level ranges, shops, and items held by local wild Pokémon.
- Trainer details: battle ID, team, levels, abilities, held items, and moves.
- Item details: shops, wild holders, trainer appearances, Pickup level bands, machine assignments, and compatible Pokémon.
- Compare up to four Pokémon; linked details with Back navigation; JSON export; run journal and parse diagnostics.

**INI means Speed.** Internally, stats are always stored as HP, Attack, Defense, Special Attack, Special Defense, Speed. The log uses `SPD` differently in two sections; the parser treats those sections separately.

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
```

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

The opponent scanner's main mode reads the current foe from a running DeSmuME on Windows, for US HeartGold or SoulSilver. Click Start in the scanner panel. Rando Atlas finds the emulator and the game in its memory, then opens each new foe once the battle has started and two readings agree. The species number from memory is mapped to the log's species by National Dex number, and Deoxys, Wormadam, Rotom, Giratina and Shaymin forms by their form number. The emulator's memory is only read, never written. Memory locations follow [NDS-Ironmon-Tracker](https://github.com/Brian0255/NDS-Ironmon-Tracker)'s HGSS tables. In double battles only the first foe is shown. Other emulators, other platforms and non-US versions use the screen OCR fallback below.

The screen OCR fallback (under "Screen OCR (other emulators)") captures a user-selected monitor region and recognizes English species names locally using bundled Tesseract.js data. Choose a screen, drag over the opponent name, then Start. Keep the emulator visible; moving it requires selecting the region again. Stop ends scanning. OCR uses uppercase character restrictions, grayscale and thresholded images, and name-dictionary matching. Agreement between image treatments is preferred; otherwise the closest dictionary candidate with at most a 50% error ratio is used. Before running OCR, the scanner checks the same crop for a high contrast line of letters. After two scans without a name it shows Waiting for battle and continues checking that crop. A recognized name opens automatically. Other text in the same spot can still be mistaken for a battle name. Closing details or navigating manually stops scanning. Use Start scanning to resume with the same region. Nicknames, unreadable pixel fonts and unlabelled alternate forms may require manual navigation. Capture availability on Linux depends on the display server and screen-capture permissions; capture errors appear in the scanner panel. Screen images are processed in memory and are not saved or sent over the network.

The scanner shows the processed name crop and raw readings. Inferred dictionary matches open automatically without manual confirmation. Sprite comparison remains a planned fallback, not part of this OCR pass.

The Party tab lists your members (right-click any Pokémon to add it), or, in the desktop app, reads them and their moves from a running DeSmuME (US HeartGold/SoulSilver; "Keep in sync" re-reads every 3 seconds, and Hidden Power gets its real type from the IVs). It shows four move slots for each member; suggestions are its level-up, egg and TM/HM moves, and `Hidden Power Fire`-style names set Hidden Power's type. Its type coverage table shows, for each of the 17 Gen IV types, the minimum incoming multiplier among members (your best answer to that type, so a weak cell is a gap no member covers) and the number of damaging moves of that type the party knows, which is what matters against Wonder Guard. It applies logged type-chart replacements; move types come from the Gen IV reference data. Abilities, held items and situational battle effects are excluded.

