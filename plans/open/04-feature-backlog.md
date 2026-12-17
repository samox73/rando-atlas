# Green · Missing features

Open backlog. Each checkbox is a separate deliverable with a verification step. Keep optional features independent of the fixes in the other plans.

## Very high priority · Research moves in place

- [ ] **Move previews.** Extract a compact summary from `src/ReferenceDetail.tsx` and `src/reference.ts`. Show type, category, power, accuracy and effect on hover or focus. Verify Escape dismisses only the preview and clicking still opens full details.
- [ ] **Richer learnsets.** In `src/App.tsx`, show those stats inline beside level, egg or machine source. Preserve separate machine and move links. Check narrow widths, aliases, variable power and missing reference entries.
- [ ] **STAB indicators.** Compare damaging move types against both logged Pokémon types using `src/party-coverage.ts`. Explain same-type attack bonus on focus. Suppress uncertain or ineligible cases, including status moves, fixed damage and untyped Hidden Power. Test dual types and typed Hidden Power.

## High priority · Find candidates and plan battles

- [ ] **Recent history.** Derive a deduplicated recent list from [navigation visits](01-high-priority.md). Show entity kind and name. Verify reopening an entry works and changing runs clears stale links.
- [ ] **Defensive filters.** Use `src/type-effectiveness.ts` to filter by incoming type and weakness, resistance or immunity. State whether resistance includes immunity. Verify logged chart changes and disable unsupported matchups with an explanation.
- [ ] **Dual-type filters.** Add a second type with include or exclude in `src/model.ts` and the filters UI. Verify Water/Ground in either order and Fire excluding Flying, including single-type Fire.
- [ ] **Compare from details.** Reuse the [comparison selection](03-interaction-polish.md) in Pokémon overviews. Verify add, remove, four-member limit and return from comparison without losing the originating page.
- [ ] **Sortable moves.** Add keyboard-accessible sorting to `src/ReferenceBrowser.tsx` for power, accuracy, PP and category. Use numeric values and explicit handling for variable or unavailable values. Verify both directions with active filters.
- [ ] **Machine compatibility.** Intersect the current party with logged compatible species in machine details. Show member names and distinguish an empty party, missing data and no compatible members. Verify the list updates after a party edit.
- [ ] **Opponent matchups.** For a selected foe, show each member’s strongest known type matchup and incoming multipliers for known foe moves. Use current moves and the run chart. Label type-only estimates and missing moves. Test ties, immunities and incomplete trainer teams.

## Medium priority · Personalize a run

- [ ] **Personal notes.** Add editable notes for Pokémon and locations with a saved indicator. Verify reload, deletion, storage failure and separation between runs.
- [ ] **Seen and caught tracking.** Add independent progress controls and filters. Verify changing progress leaves favorites and party untouched.
- [ ] **Named teams.** Save and load named snapshots of members and move slots through `src/SavedPokemon.tsx`. Coordinate with [sync protection](01-high-priority.md). Verify editing a snapshot leaves the live party untouched until explicitly applied.
- [ ] **Spoiler controls.** Add separate reveal preferences for trainer teams, evolutions and randomized encounters. Check detail pages, previews, search and reverse links for accidental disclosure. Verify a one-time reveal leaves defaults unchanged.

## Delivery checks

- [ ] Add Vitest cases for each new calculation and Playwright coverage for interactive flows. Exercise the preview run and incomplete data. Run `npm test` and `npm run build` for each batch.
- [ ] Keep personal data local and scoped to the imported run. Document persistence and export coverage in `README.md`. Verify existing saved parties and favorites still load.
