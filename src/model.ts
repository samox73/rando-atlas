import { getMove, moveId } from "./reference";

export interface Pokemon {
  id: number;
  name: string;
  types: string[];
  stats: number[];
  abilities: string[];
  held_items: { name: string; frequency: string }[];
  moves: { name: string; level: number | null; method: string }[];
  machines: string[];
  evolves_to: string[];
}
export interface Encounter {
  id: number;
  location: string;
  method: string;
  rate: number;
  slots: { pokemon: string; min: number; max: number }[];
}
export interface Trainer {
  id: number;
  name: string;
  team: {
    pokemon: string;
    level: number;
    ability: string;
    item: string | null;
    moves: string[];
  }[];
}
export interface Item {
  name: string;
  category: string;
  move_name: string | null;
  sources: { kind: string; target: string; detail: string }[];
}
export interface Dataset {
  schema_version: number;
  version: string;
  seed: string;
  settings: string;
  game: string;
  pokemon: Pokemon[];
  encounters: Encounter[];
  trainers: Trainer[];
  shops: { name: string; location: string; items: string[] }[];
  items: Item[];
  evolutions: string[];
  starters: string[];
  statics: { original: string; replacement: string }[];
  trades: string[];
  tutors: { original: string; replacement: string }[];
  notes: string[];
  warnings: { line: number; section: string; message: string }[];
  unparsed: { name: string; lines: string[] }[];
}
export type Entity = {
  kind: "pokemon" | "location" | "item" | "trainer" | "move" | "ability";
  key: string;
};
/** Display labels, in the order stats are stored (HP, Attack, Defense,
 * Special Attack, Special Defense, Speed). The log's own column names (e.g.
 * INI for Speed) are parser input only and are never shown. */
export const statNames = [
  "HP",
  "Attack",
  "Defense",
  "Sp. Atk",
  "Sp. Def",
  "Speed",
];
export const normalize = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[’']/g, "")
    .replace(/♀/g, "female")
    .replace(/♂/g, "male")
    .toLowerCase();
export const matches = (value: string, query: string) =>
  normalize(value).includes(normalize(query.trim()));
export const total = (p: Pokemon) => p.stats.reduce((a, b) => a + b, 0);
export type Bounds = [string, string][];
/** How a Pokémon learns a move in this run. Tutor compatibility is not
 * recorded in the log, so it is never inferred. */
export type MoveSource = "" | "level" | "egg" | "machine";
export const moveSources: { id: MoveSource; label: string }[] = [
  { id: "", label: "Any move source" },
  { id: "level", label: "Level-up" },
  { id: "egg", label: "Egg" },
  { id: "machine", label: "TM/HM" },
];
/** This run's machine → move assignments, e.g. TM20 → Fire Blast. */
export function machineMoves(items: Item[]) {
  return new Map(
    items.flatMap((i) => (i.move_name ? [[i.name, i.move_name] as const] : [])),
  );
}
/** Use the same Gen IV aliases as move details, keeping partial text matches. */
export function itemMatches(item: Item, query: string) {
  if (matches(item.name + " " + (item.move_name ?? ""), query)) return true;
  return !!item.move_name && getMove(query)?.id === moveId(item.move_name);
}
export type LearnedMove = {
  move: string;
  source: Exclude<MoveSource, "">;
  /** "Lv 12", "Egg" or the machine, e.g. "TM20". */
  via: string;
};
/** Every move the Pokémon learns in this run, with how it learns it. */
export function learnedMoves(
  p: Pokemon,
  machines: Map<string, string>,
): LearnedMove[] {
  return [
    ...p.moves.map((m): LearnedMove =>
      m.level === null || /egg/i.test(m.method)
        ? { move: m.name, source: "egg", via: "Egg" }
        : { move: m.name, source: "level", via: "Lv " + m.level },
    ),
    ...p.machines.flatMap((name): LearnedMove[] => {
      const move = machines.get(name);
      return move ? [{ move, source: "machine", via: name }] : [];
    }),
  ];
}
/** Moves matching the query, limited to one source when given. A machine
 * matches by its move or its own name (e.g. "TM20"). */
export function moveMatches(
  p: Pokemon,
  query: string,
  machines: Map<string, string>,
  source: MoveSource = "",
) {
  if (!query.trim()) return [];
  const exact = getMove(query);
  return learnedMoves(p, machines).filter(
    (m) =>
      (!source || m.source === source) &&
      (matches(m.move, query) ||
        (exact && moveId(m.move) === exact.id) ||
        (m.source === "machine" && matches(m.via, query))),
  );
}
export function filterPokemon(
  pokemon: Pokemon[],
  query: string,
  type: string,
  bounds: Bounds,
  {
    machines = new Map<string, string>(),
    source = "",
  }: { machines?: Map<string, string>; source?: MoveSource } = {},
) {
  return pokemon.filter(
    (p) =>
      (!query.trim() ||
        (!source && [p.name, ...p.abilities].some((v) => matches(v, query))) ||
        moveMatches(p, query, machines, source).length > 0) &&
      (!type || p.types.includes(type)) &&
      [...p.stats, total(p)].every(
        (v, i) =>
          (bounds[i][0] === "" || v >= Number(bounds[i][0])) &&
          (bounds[i][1] === "" || v <= Number(bounds[i][1])),
      ),
  );
}
export function locations(data: Dataset) {
  return [
    ...new Set([
      ...data.encounters.map((e) => e.location),
      ...data.shops.map((s) => s.location),
    ]),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}
