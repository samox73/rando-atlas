import reference from "./data/gen4-reference.json";
import type { Dataset } from "./model";

export const referenceId = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]/g, "");
// Names changed after Gen IV, while ZX still logs the original spellings.
const aliases: Record<string, string> = {
  vicegrip: "visegrip",
  faintattack: "feintattack",
  hijumpkick: "highjumpkick",
  smellingsalt: "smellingsalts",
};
export const moveId = (name: string) =>
  aliases[referenceId(name)] ?? referenceId(name);
export const moves = reference.moves;
export const abilities = reference.abilities;
export const referenceSource = reference.sourceUrl;
export type ReferenceMove = (typeof moves)[number];
const movesById = new Map(moves.map((m) => [m.id, m]));
const abilitiesById = new Map(abilities.map((a) => [a.id, a]));
export const getMove = (name: string) => movesById.get(moveId(name));
export const getAbility = (name: string) =>
  abilitiesById.get(referenceId(name));
export const sameMove = (a: string, b: string) => moveId(a) === moveId(b);
export const sameAbility = (a: string, b: string) =>
  referenceId(a) === referenceId(b);
export const powerText = (m: ReferenceMove) =>
  m.category === "Status" ? "—" : m.power || "See effect";
export const accuracyText = (m: ReferenceMove) =>
  m.accuracy === true ? "No check" : `${m.accuracy}%`;
export const targetText: Record<string, string> = {
  normal: "One adjacent Pokémon",
  self: "User",
  allAdjacentFoes: "All adjacent opponents",
  allAdjacent: "All adjacent Pokémon",
  all: "Entire field",
  allySide: "User's side",
  foeSide: "Opponents' side",
  any: "One Pokémon",
  adjacentAlly: "One adjacent ally",
  adjacentAllyOrSelf: "User or adjacent ally",
  randomNormal: "Random adjacent opponent",
  scripted: "Depends on the move (see effect)",
  allies: "User and allies",
  allyTeam: "User's entire party",
  adjacentFoe: "One adjacent opponent",
};
export function moveLearners(data: Dataset, name: string) {
  const machines = data.items.filter(
    (i) => i.move_name && sameMove(i.move_name, name),
  );
  return data.pokemon
    .flatMap((p) => {
      const learned = p.moves.filter((m) => sameMove(m.name, name));
      const compatible = machines.filter((i) => p.machines.includes(i.name));
      return learned.length || compatible.length
        ? [{ pokemon: p, learned, machines: compatible }]
        : [];
    })
    .sort((a, b) => a.pokemon.name.localeCompare(b.pokemon.name));
}
