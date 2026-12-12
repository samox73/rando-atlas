// Foe detection from emulator memory (see src-tauri/src/emulator.rs).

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
  const key = `${reading.species}/${reading.form}`;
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
