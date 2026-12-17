# Orange · Visual clarity and search

Open. Ship layout and search independently. Use the [navigation plan](01-high-priority.md) for focus, shortcuts and scroll restoration.

## 1. Make incoming damage easy to scan

- [x] In `src/TypeEffectiveness.tsx`, group the computed results by 4×, 2×, ½×, ¼× and 0×. Show neutral types behind a keyboard-accessible disclosure with a count. Omit empty groups.
- [x] In `src/style.css`, remove the nested badge backgrounds. Use one type label per entry and a shared numeric multiplier and plain-language heading per group. For the defending Pokémon, use red for weaknesses, green for resistance, strongest green for immunity and muted neutral styling. Keep distinctions legible without color.
- [x] Retain logged chart updates, unavailable states and exclusions. Align Party defense colors with the same meaning without changing its best-defense calculation.

**Acceptance** — Count all 17 attacking types exactly once after expanding neutral. Check a dual weakness, double resistance and immunity. Update `scripts/reference-smoke.mjs` to assert the displayed group and multiplier without depending on the old nested markup.

## 2. Recover space and improve readability

- [x] Raise type labels to 11–12px, captions and table headers to about 12px and secondary labels to at least 11px. Audit narrow-window overrides, comparison, move slots and reference tables.
- [x] Compact the page header and add collapsible stat filters with an active count. Default to collapsed on short windows. Add an optional compact row density that keeps labels readable.
- [x] Use a single vertical scrolling area for the main catalog with sticky headings. Retain horizontal scrolling where needed. Update history restoration if the scroll container changes.

**Acceptance** — At 960 × 640, target at least four complete Pokémon rows on initial load. At 1440 × 940 and 125% zoom, verify dual types, long names, sorting controls and the comparison bar remain reachable without overlap.

## 3. Separate global lookup and catalog filters

- [x] In `src/App.tsx`, give global search its own query. Keep each tab’s filter values, including `ReferenceBrowser.tsx` type, category and recorded-only choices, until cleared or a new run loads.
- [x] Show the first five results per group with a keyboard-accessible “View all N” expansion. Support arrows, Enter and Escape, announce the active option and keep it visible. Dismiss on outside click.
- [x] Remove misleading filter actions for Party and Run journal. Make catalog filtering available without an overlay. Label reset scope and offer Clear all for text, type, stat bounds and other active filters. Preserve sorting.
- [x] Extend `src/model.ts` filtering with a run-specific machine-to-move lookup. Let users distinguish level-up, egg and TM/HM matches. Do not infer tutor compatibility.

**Acceptance** — In the preview run, search “route” and reach all 48 locations via keyboard. Switch between Fire moves, Pokémon and Party without query leakage. Find a Pokémon by a TM-only move, clear filters and recover the full list. Add filter tests and browser checks, then run `npm test` and `npm run build`.

## Status

Implemented. Incoming damage: `groupMatchups` and `effectOf` in `src/type-effectiveness.ts`, rendered by `src/TypeEffectiveness.tsx`; Party's best-defense cells use the same `eff-*` classes. Multipliers read ½× and ¼× everywhere, including the opponent panel. Layout: compact header, collapsible stat filters (collapsed below 860px tall), compact row density remembered in `localStorage`, and a window-filling Pokémon/Moves catalog (`.catalog-fill`) whose table is the one vertical scroll area; history still restores it by its existing `data-scroll-key`. Search: `lookup` is the only global query; per-tab filters live in `src/filters.ts`; machine moves and move sources are in `src/model.ts`.

Covered by `src/filters.test.ts`, the grouping test in `src/type-effectiveness.test.ts`, the updated `reference-smoke.mjs`, `ui-smoke.mjs`, `navigation-smoke.mjs` and `trainer-smoke.mjs`, and the new `scripts/search-smoke.mjs` (960 × 640 shows 5 complete rows, 8 compact; 125% zoom is simulated in Chromium with a 1152 × 752 viewport at device scale 1.25).

Still manual: a look at real 125% Windows scaling in the desktop app (WebView2), and screen-reader announcement of the active search option.

### Review fixes

- [x] Rank exact lookup matches first, including Surf ahead of HM03. Start a changed lookup at the top and dismiss the results when focus leaves the search controls.
- [x] Match known Gen IV move aliases in Pokémon and item filters. Confirm that Feint Attack finds the logged Faint Attack on TM69.
- [x] Show the first results after filtering or sorting, restore horizontal and vertical offsets on Back, and keep the empty-state reset visible on short screens.
- [x] Reuse the overview's damage grouping in the opponent panel and avoid rebuilding the Pokémon table while navigating lookup results.
