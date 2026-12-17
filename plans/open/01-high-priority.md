# Red · High priority fixes

Open. Restore predictable navigation and protect manual party edits. The sync fix can ship independently.

## 1. Give each visit a history entry

- [x] In `src/App.tsx`, replace the detail-only stack and separate comparison flag with entries for catalogs, comparison and details. Keep a cursor and a distinct ID per visit. Capture the originating tab, selected comparison IDs, focus target, document scroll and inner table scroll before leaving.
- [x] Push deliberate visits, including sidebar and saved links. Replace automatic opponent updates in place and ignore repeated readings of the same opponent. Clear forward entries after a new visit and reset history on a successful run change.
- [x] Route toolbar Back/Forward, Alt+Left/Right and mouse side buttons through the same actions. Integrate browser history events and verify WebView2 delivery before adding any native fallback. Prevent double steps and navigation outside the app at the first entry.
- [x] Start new details at the heading. Restore previous positions after rendering on Back and Forward. Restore focus without scrolling. Keep the toolbar reachable on long pages. Back from the first detail returns to the list. Close returns directly to the originating catalog.

**Acceptance** — Scroll to row 161, open a Pokémon, follow a late TM move name, then go Back twice and Forward twice. The new move starts at the top. Each return restores the exact section or row. Repeat via comparison → ability → Back and verify the same members and order. Go Back and choose another link to verify Forward clears.

## 2. Make keyboard actions predictable

- [x] Mount global search outside the hidden catalog subtree. Ctrl+K or Cmd+K opens and focuses it from details and comparison. Closing it restores focus to the previous control.
- [x] Coordinate Escape handling across `App.tsx` and `SavedPokemon.tsx`. Dismiss only the uppermost menu, search panel or detail view per press. Avoid stopping opponent scanning when dismissing a menu.

**Acceptance** — Right-click a Pokémon in details, press Escape once and verify details remain. Open search there, follow a result and return to the same Pokémon.

## 3. Protect manually edited parties

- [x] In `src/Party.tsx` and `src/SavedPokemon.tsx`, distinguish live readings from manual edits. Show sync status and last successful read. Pause automatic writes on manual edits and explain how to resume.
- [x] Preserve the manual snapshot before replacing it. Preview differences before resuming over edits and provide a restore action. Ignore stale responses after pause, run switch or unmount. Keep the previous party on failed or unusable readings.

**Acceptance** — Mock delayed, repeated, incomplete and disconnected reads. Edit a move and remove a member during a pending read. Both changes must survive multiple polling intervals and reopening Party. Verify resume and restore with DeSmuME on Windows.

## Status

Implemented: `src/navigation.ts` (history model), `src/useNavigation.ts` (browser history, scroll/focus, Alt+Arrow, side buttons), `src/party-sync.ts` (stale-safe polling, diff), Rust `PartyReading::Party.count` for partly-written reads. Covered by `src/navigation.test.ts`, `src/party-sync.test.ts`, `scripts/navigation-smoke.mjs` and `scripts/party-sync-smoke.mjs`.

Still manual: physical mouse side buttons and Alt+Left/Right in the desktop app (WebView2); resume and restore against a live DeSmuME session on Windows. No native fallback was added; add one only if WebView2 does not deliver those events.

## Release checks

- [x] Add history transition tests and Playwright coverage to `scripts/reference-smoke.mjs` or a dedicated navigation script. Run `npm test` and `npm run build`. Test physical side buttons in the desktop app separately from Chromium.
