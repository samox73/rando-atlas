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
export const statNames = ["HP", "Attack", "Defense", "SpAtt", "SpDef", "INI"];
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
export function filterPokemon(
  pokemon: Pokemon[],
  query: string,
  type: string,
  bounds: Bounds,
) {
  return pokemon.filter(
    (p) =>
      matches(
        [p.name, ...p.abilities, ...p.moves.map((m) => m.name)].join(" "),
        query,
      ) &&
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
