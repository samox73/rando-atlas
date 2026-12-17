# Yellow · Interaction polish

Open. Build on [navigation](01-high-priority.md) and [catalog filtering](02-visuals-and-search.md). Each section can ship separately.

## 1. Make rows and saved actions easier to use

- [x] In `src/App.tsx`, let clicks on noninteractive Pokémon row space open details. Preserve the existing keyboard-accessible name button. Ignore clicks on controls, text selections and right-clicks.
- [x] Reuse `src/SavedPokemon.tsx` actions for visible Favorite and Party controls on hover and keyboard focus. Expose saved state and accessible names. Keep the context menu and show the six-member limit with a recovery action.

**Acceptance** — Click a stat to open details. Toggle comparison, favorite and party membership without opening details. Repeat using the keyboard. Verify a full party cannot silently drop a member.

## 2. Make comparison selection visible

- [x] Replace the count-only bar with removable named chips in selection order. Keep Clear all and the count. Render comparison columns in the same order, including members hidden by filters.
- [x] At four selections explain how to add another next to the controls. Keep selected checkboxes enabled and expose the limit to keyboard and screen-reader users.

**Acceptance** — Select four Pokémon across different filters, remove one hidden by the current filter and add a replacement. Verify names and order in comparison at both supported window sizes.

## 3. Preserve context and clean up labels

- [x] Use the sticky toolbar from the navigation plan. Save expanded sections by visit ID, restore them before scroll restoration and clear them on run change. Include type-chart notes and neutral matchups.
- [x] Standardize visible stat labels on HP, Attack, Defense, Sp. Atk, Sp. Def and Speed in filters, sorting, tables, comparison and details. Inspect `src/model.ts` consumers first. Preserve parser mappings, exported keys, sort IDs and original logged text.
- [x] Show active filter summaries for empty results across catalogs. Offer a one-click reset using the shared filter action. Distinguish missing run data from filtered-out rows.

**Acceptance** — Expand notes, follow a link and go Back. Confirm the same section remains visible. Sort by Speed and verify the underlying stat is unchanged. Force zero matches in each catalog and verify reset works only where applicable.

## Verification

- [x] Extend `scripts/ui-smoke.mjs` for row actions, comparison and empty states. Update selectors affected by label changes. Run `npm test` and `npm run build`, then check keyboard focus and layout at 960 × 640 and 1440 × 940.

## Status

Implemented. Rows: a click on row space opens details (`App.tsx`, ignoring controls, modified clicks, right-clicks and text selections); `QuickSaveActions` in `SavedPokemon.tsx` adds Favorite and Party toggles that show on hover/focus and stay visible once set. A full party is never changed: an alert names the Pokémon that was not added and offers **Open Party**; the context menu and detail buttons take the same path. Comparison: named chips in selection order with remove buttons, count and Clear all; at four, boxes stay enabled and a status message (also their `aria-describedby`) explains how to add another. Context: `<details>` open state is saved per visit in the navigation snapshot (`data-section` keys) and applied before scroll; history resets on run change. Labels: `statNames` is HP, Attack, Defense, Sp. Atk, Sp. Def, Speed; sort IDs, stored stat order and the parser are unchanged. Empty results show a filter summary (`filterSummary` in `src/filters.ts`) and Clear all only when filters are active; missing run data has its own message and no reset.

Also fixed: the Pokémon table rebuilt its column definitions whenever the comparison changed, which remounted every row and dropped keyboard focus. Cells now read live values through a ref.

Covered by `scripts/ui-smoke.mjs` (at 1440 × 940 and 960 × 640) and `src/filters.test.ts`.

### Review fixes

- [x] Return keyboard focus to the Pokémon name after opening a stat cell and going Back. Use the same target when dismissing a context menu opened on row space.
- [x] Dismiss the full-party warning with Escape or Dismiss, keep details open and restore the triggering control. Clear the warning when a slot becomes available.
