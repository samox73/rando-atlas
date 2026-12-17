# Soul Link for two players

Open design. Ship local pairing first, then opt-in sharing. Both players keep their own randomized run and spoiler preferences. Neither needs to send a ROM, save, full log or raw memory. The initial automatic reader targets US HeartGold and SoulSilver on Windows with DeSmuME. Support manual entry when a reader is unavailable.

## 1. Identify individuals and separate the runs

- [ ] Give each player and campaign a persistent local ID. Scope each side's species references to its own game and run. Use the existing run key for local storage, and a separate opaque campaign identifier on the wire.
- [ ] Extend the validated party decoder in `src-tauri/src/pk4.rs` with personality, original trainer identity, nickname, met location, HP and status. Assign a local individual ID from stable evidence, retaining it across evolution, form changes, boxing and reordering. Keep raw identifiers local. Resolve collisions and clones explicitly. A missing party entry means unknown or benched until confirmed.
- [ ] Store individuals separately from the species-based planning party. Preserve favorites, saved moves and backups. Never silently migrate an ambiguous species-only record to an individual.

**Check** — Two Pokémon of the same species remain distinct. Evolve one, rearrange the party, box it and reconnect. Verify the link survives. Load two seeds with different typings for the same species and check each side's details.

## 2. Link catches

- [ ] Model one pair as two individual IDs, encounter key, state, revision and pairing evidence. No individual can belong to two active pairs. Allow manual pairing, correction, unlink and undo with a visible history.
- [ ] Offer matching by shared encounter area or normalized nickname. Suggest only unpaired candidates. Make automatic linking opt-in and require a unique match on both sides. Ask for confirmation for ambiguous routes, gifts, eggs, starters, statics, duplicates and conflicting evidence. Never pair by party slot.
- [ ] Show side-by-side party rows with level, HP, availability and a link badge. Clicking either side opens that player's shared randomized details. Label withheld or stale fields. Handle already-running campaigns with an initial manual pairing screen.

**Check** — Simulate out-of-order catches, two catches in one area, duplicate nicknames, a missed encounter and a manual override. Automatic matching must respect confirmed corrections.

## 3. Connect two installations

- [ ] Start with explicit Host and Join on a LAN or virtual LAN. Use an authenticated encrypted transport and a one-time invitation with peer confirmation. Display what will be shared before connecting. Disconnect and revoke from either side. Stay offline by default. Consider an optional relay later for Internet play.
- [ ] Exchange versioned, size-limited snapshots and sequence-numbered changes for consented fields only. Each player owns their roster. Let the host serialize pair changes with revision checks. On reconnect, reconcile from snapshots and review conflicts. Never replay a stale faint or silently overwrite a manual correction.
- [ ] Share individual summaries, selected randomized species details and optional battle status. An opponent or a full moveset requires separate opt-in. Show connection state and last update. Accept no remote commands to the emulator or file system.

**Check** — Run two isolated clients with different seeds. Test disconnect during a trade, stale and duplicate events, invalid messages, incompatible versions, revoked invitations and both users editing a link at once.

## 4. Nuzlocke rules and Battle Assistant

- [ ] Track caught, skipped, missed and lost pairs by area. Treat sustained zero HP as a warning pending confirmation under the campaign rules. Never infer death from a slot disappearing, an egg, a reset or a failed read. Allow undo. No automatic release or save modification.
- [ ] Show partner alerts, a shared graveyard, optional primary-type and party legality checks, and optional partner battle status. In the external Battle Assistant show the active Pokémon's linked partner, HP and freshness below the matchup. Keep both local weakness lists visible.
- [ ] Add box reading separately after verifying its layout. Until then allow marking a Pokémon as boxed manually.

## Release gate

- [ ] Add Rust decoder fixtures, unit tests for matching and reconciliation, and two-client UI tests with simulated network failure. Run the existing watcher and party-sync regressions. Confirm with two real sessions that switching, evolution, reconnect and manual overrides work.
- [ ] Document transport setup, supported games, storage, export and deletion, consent, spoiler choices and rule defaults. Confirm the players' pairing convention, connectivity and death rules before enabling automation for a campaign.
