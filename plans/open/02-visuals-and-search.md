# Orange · Visual clarity and search

Open. Ship layout and search independently. Use the [navigation plan](01-high-priority.md) for focus, shortcuts and scroll restoration.

## 1. Make incoming damage easy to scan

- [ ] In `src/TypeEffectiveness.tsx`, group the computed results by 4×, 2×, ½×, ¼× and 0×. Show neutral types behind a keyboard-accessible disclosure with a count. Omit empty groups.
- [ ] In `src/style.css`, remove the nested badge backgrounds. Use one type label per entry and a shared numeric multiplier and plain-language heading per group. For the defending Pokémon, use red for weaknesses, green for resistance, strongest green for immunity and muted neutral styling. Keep distinctions legible without color.
- [ ] Retain logged chart updates, unavailable states and exclusions. Align Party defense colors with the same meaning without changing its best-defense calculation.

**Acceptance** — Count all 17 attacking types exactly once after expanding neutral. Check a dual weakness, double resistance and immunity. Update `scripts/reference-smoke.mjs` to assert the displayed group and multiplier without depending on the old nested markup.

## 2. Recover space and improve readability

- [ ] Raise type labels to 11–12px, captions and table headers to about 12px and secondary labels to at least 11px. Audit narrow-window overrides, comparison, move slots and reference tables.
- [ ] Compact the page header and add collapsible stat filters with an active count. Default to collapsed on short windows. Add an optional compact row density that keeps labels readable.
- [ ] Use a single vertical scrolling area for the main catalog with sticky headings. Retain horizontal scrolling where needed. Update history restoration if the scroll container changes.

**Acceptance** — At 960 × 640, target at least four complete Pokémon rows on initial load. At 1440 × 940 and 125% zoom, verify dual types, long names, sorting controls and the comparison bar remain reachable without overlap.

## 3. Separate global lookup and catalog filters

- [ ] In `src/App.tsx`, give global search its own query. Keep each tab’s filter values, including `ReferenceBrowser.tsx` type, category and recorded-only choices, until cleared or a new run loads.
- [ ] Show the first five results per group with a keyboard-accessible “View all N” expansion. Support arrows, Enter and Escape, announce the active option and keep it visible. Dismiss on outside click.
- [ ] Remove misleading filter actions for Party and Run journal. Make catalog filtering available without an overlay. Label reset scope and offer Clear all for text, type, stat bounds and other active filters. Preserve sorting.
- [ ] Extend `src/model.ts` filtering with a run-specific machine-to-move lookup. Let users distinguish level-up, egg and TM/HM matches. Do not infer tutor compatibility.

**Acceptance** — In the preview run, search “route” and reach all 48 locations via keyboard. Switch between Fire moves, Pokémon and Party without query leakage. Find a Pokémon by a TM-only move, clear filters and recover the full list. Add filter tests and browser checks, then run `npm test` and `npm run build`.
