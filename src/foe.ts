// Foe detection from emulator memory (see src-tauri/src/emulator.rs).

export type Battler = {
  species: number;
  form: number;
  level: number;
  hp: number;
  stats: number[];
  stages: number[];
  types: number[];
  moves: number[];
  pp: number[];
  ivs: number[];
  ability: number;
  item: number;
  status: number;
};
export type Battle = {
  player: Battler;
  opponent: Battler;
  ally?: Battler;
  opponent2?: Battler;
};

export type FoeReading =
  | { state: "unsupported" }
  | { state: "no-emulator" }
  | { state: "game-not-found" }
  | { state: "game-loading"; game: string }
  | { state: "not-in-battle"; game: string }
  | {
      state: "in-battle";
      game: string;
      species: number;
      form: number;
      level: number;
      battle?: Battle;
    };

// Gen IV form numbers mapped to ZX's names for alternate forms. Form 0 is the
// base species. ZX logs number base species by National Dex.
const formNames: Record<number, string[]> = {
  386: ["DEOXYS-A", "DEOXYS-D", "DEOXYS-S"],
  413: ["WORMADAM-S", "WORMADAM-T"],
  479: ["ROTOM-H", "ROTOM-W", "ROTOM-FR", "ROTOM-FA", "ROTOM-M"],
  487: ["GIRATINA-O"],
  492: ["SHAYMIN-S"],
};

export function foeName(
  pokemon: { id: number; name: string }[],
  species: number,
  form: number,
) {
  if (species < 1 || species > 493) return null;
  const formName = form > 0 ? formNames[species]?.[form - 1] : undefined;
  const byForm =
    formName &&
    pokemon.find((p) => p.name.toUpperCase() === formName.toUpperCase());
  return (byForm || pokemon.find((p) => p.id === species))?.name ?? null;
}

export type FoeTracker = {
  battleSince: number | null;
  candidate: string | null;
  shown: string | null;
};
export const idleTracker: FoeTracker = {
  battleSince: null,
  candidate: null,
  shown: null,
};

// Battle data is written while the battle starts, so a reading counts only
// once the battle has run for a moment and two polls in a row agree.
export const settleMs = 1000;

/** Navigation is edge-triggered, live HP and PP are not. Require two polls
 * of the same active pair, without tying it to the saved party or its order. */
export function stablePair(
  previous: Battle | undefined,
  reading: FoeReading,
  tracker: FoeTracker,
) {
  if (
    reading.state !== "in-battle" ||
    !reading.battle ||
    !previous ||
    !tracker.shown ||
    tracker.shown !== tracker.candidate
  )
    return undefined;
  const { player, opponent } = reading.battle;
  const same = (a: Battler, b: Pick<Battler, "species" | "form" | "level">) =>
    a.species === b.species && a.form === b.form && a.level === b.level;
  if (
    !same(opponent, reading) ||
    !same(previous.player, player) ||
    !same(previous.opponent, opponent)
  )
    return undefined;
  // Avoid estimating a spread move as a single-target hit mid-switch.
  const field = reading.battle;
  for (const key of ["ally", "opponent2"] as const) {
    const before = previous[key],
      now = field[key];
    if (now && (!before || !same(before, now))) return undefined;
  }
  return field;
}

export function trackFoe(
  tracker: FoeTracker,
  reading: FoeReading,
  now: number,
): { tracker: FoeTracker; open?: { species: number; form: number } } {
  if (reading.state !== "in-battle") return { tracker: idleTracker };
  const battleSince = tracker.battleSince ?? now;
  const valid =
    reading.species >= 1 &&
    reading.species <= 493 &&
    reading.level >= 1 &&
    reading.level <= 100;
  if (!valid || now - battleSince < settleMs)
    return { tracker: { ...tracker, battleSince, candidate: null } };
  const key = `${reading.species}/${reading.form}/${reading.level}`;
  if (key !== tracker.candidate)
    return { tracker: { ...tracker, battleSince, candidate: key } };
  if (key === tracker.shown) return { tracker };
  return {
    tracker: { battleSince, candidate: key, shown: key },
    open: { species: reading.species, form: reading.form },
  };
}

export function describeReading(reading: FoeReading) {
  switch (reading.state) {
    case "unsupported":
      return "Reading emulator memory is only available on Windows.";
    case "no-emulator":
      return "DeSmuME is not running.";
    case "game-not-found":
      return "DeSmuME is running, but HeartGold or SoulSilver (US) was not found.";
    case "game-loading":
      return `${reading.game} found. Waiting for the game to load.`;
    case "not-in-battle":
      return `${reading.game}: waiting for battle`;
    case "in-battle":
      return `${reading.game}: battle started`;
  }
}
