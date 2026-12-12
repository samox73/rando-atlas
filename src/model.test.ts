import { describe, it, expect } from "vitest";
import { filterPokemon, matches, type Pokemon, type Bounds } from "./model";
import { datasetSchema } from "./schema";
const bounds = (): Bounds => Array.from({ length: 7 }, () => ["", ""]);
const p: Pokemon = {
  id: 1,
  name: "BULBASAUR",
  types: ["GRASS", "POISON"],
  stats: [48, 27, 118, 67, 38, 21],
  abilities: ["Heatproof"],
  held_items: [],
  moves: [{ name: "Ice Punch", method: "Egg", level: null }],
  machines: [],
  evolves_to: [],
};
describe("Pokémon discovery", () => {
  it("combines inclusive bounds across individual stats and total", () => {
    const b = bounds();
    b[3] = ["67", "67"];
    b[5] = ["21", "21"];
    b[6] = ["319", "319"];
    expect(filterPokemon([p], "", "GRASS", b)).toEqual([p]);
    b[4] = ["39", ""];
    expect(filterPokemon([p], "", "", b)).toEqual([]);
  });
  it("normalizes punctuation and searches abilities and moves", () => {
    expect(matches("FARFETCH’D", "farfetchd")).toBe(true);
    expect(matches("NIDORAN♀", "nidoranfemale")).toBe(true);
    expect(filterPokemon([p], "ice punch", "", bounds())).toEqual([p]);
    expect(filterPokemon([p], "heatproof", "WATER", bounds())).toEqual([]);
  });
  it("rejects malformed JSON records before rendering", () => {
    expect(
      datasetSchema.safeParse({ schema_version: 1, pokemon: [{ stats: [1] }] })
        .success,
    ).toBe(false);
  });
});
