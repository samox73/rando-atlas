import { getMove, moves } from "./reference";
import { foeName } from "./foe";
import { attackTypes } from "./type-effectiveness";

export type PartyMove = { pokemon: string; move: string };

/** The attacking type of a known move, or null for status moves and unknown names.
 * "Hidden Power Fire" (any Gen IV type) resolves to that type. */
export function damagingMoveType(name: string) {
  const hidden = name.trim().match(/^hidden\s*power\s+(\w+)$/i);
  if (hidden) {
    const type = hidden[1].toUpperCase();
    return attackTypes.includes(type) && type !== "NORMAL" ? type : null;
  }
  const move = getMove(name);
  // Plain "Hidden Power" has an unknown, IV-dependent type.
  if (!move || move.category === "Status" || move.id === "hiddenpower")
    return null;
  return move.type.toUpperCase();
}

/** Damaging moves the party knows, grouped by attacking type (all 17 types present). */
export function partyMoveCoverage(
  party: { name: string; moves: string[] }[],
): Record<string, PartyMove[]> {
  const coverage: Record<string, PartyMove[]> = Object.fromEntries(
    attackTypes.map((t) => [t, []]),
  );
  for (const p of party)
    for (const move of p.moves) {
      const type = damagingMoveType(move);
      if (type) coverage[type].push({ pokemon: p.name, move: move.trim() });
    }
  return coverage;
}

// Party read from emulator memory (see src-tauri/src/emulator.rs).
export type PartyReading =
  | { state: "unsupported" }
  | { state: "no-emulator" }
  | { state: "game-not-found" }
  | { state: "game-loading"; game: string }
  | {
      state: "party";
      game: string;
      /** Party slots the game reports; members holds those that decoded. */
      count?: number;
      members: {
        species: number;
        form: number;
        level: number;
        moves: number[];
        ivs: number[];
      }[];
    };

const hiddenPowerTypes = [
  "Fighting",
  "Flying",
  "Poison",
  "Ground",
  "Rock",
  "Bug",
  "Ghost",
  "Steel",
  "Fire",
  "Water",
  "Grass",
  "Electric",
  "Psychic",
  "Ice",
  "Dragon",
  "Dark",
];
/** Hidden Power's type from IVs in Gen IV order: HP, Atk, Def, Spe, SpA, SpD. */
export function hiddenPowerType(ivs: number[]) {
  const bits = ivs.reduce((sum, iv, i) => sum + (iv & 1) * 2 ** i, 0);
  return hiddenPowerTypes[Math.floor((bits * 15) / 63)];
}

const movesByNumber = new Map(moves.map((m) => [m.number, m.name]));
const HIDDEN_POWER = 237;

/** Party names and move slots from a memory reading. Members whose species is
 * not in the run are skipped; a repeated species keeps its first moves. */
export function partyFromReading(
  members: Extract<PartyReading, { state: "party" }>["members"],
  pokemon: { id: number; name: string }[],
) {
  const party: string[] = [];
  const moveSlots: Record<string, string[]> = {};
  for (const m of members) {
    const name = foeName(pokemon, m.species, m.form);
    if (!name || party.includes(name)) continue;
    party.push(name);
    moveSlots[name] = m.moves.map((n) =>
      n === HIDDEN_POWER
        ? `Hidden Power ${hiddenPowerType(m.ivs)}`
        : (movesByNumber.get(n) ?? ""),
    );
  }
  return { party, moves: moveSlots };
}

export function describePartyReading(reading: PartyReading) {
  switch (reading.state) {
    case "unsupported":
      return "Reading emulator memory is only available on Windows.";
    case "no-emulator":
      return "DeSmuME is not running.";
    case "game-not-found":
      return "DeSmuME is running, but HeartGold or SoulSilver (US) was not found.";
    case "game-loading":
      return `${reading.game} found. Waiting for the game to load.`;
    case "party":
      return `${reading.game}: ${reading.members.length} Pokémon read`;
  }
}
