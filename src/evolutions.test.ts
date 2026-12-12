import { expect, it } from "vitest";
import { evolutionFamily } from "./EvolutionFamily";
import type { Dataset, Pokemon } from "./model";
function fixture(names: string[], changes: string[] = []) {
  return {
    pokemon: names.map((name, id) => ({ name, id, evolves_to: [] })),
    evolutions: changes,
  } as unknown as Dataset;
}
it("shows the entire Caterpie family from every stage", () => {
  const d = fixture(["CATERPIE", "METAPOD", "BUTTERFREE"]);
  for (const p of d.pokemon)
    expect(evolutionFamily(d, p).edges.map((e) => e.condition)).toEqual([
      "Level 7",
      "Level 10",
    ]);
});
it("includes sibling branches and gives later log changes precedence", () => {
  const d = fixture(
    [
      "EEVEE",
      "VAPOREON",
      "JOLTEON",
      "FLAREON",
      "ESPEON",
      "UMBREON",
      "LEAFEON",
      "GLACEON",
    ],
    ["EEVEE -> ESPEON using a Sun Stone"],
  );
  const edges = evolutionFamily(d, d.pokemon[1]).edges;
  expect(edges).toHaveLength(7);
  expect(edges.find((e) => e.to === "Espeon")?.condition).toBe(
    "using a Sun Stone",
  );
  const p = fixture(
    ["SWINUB", "PILOSWINE", "MAMOSWINE"],
    [
      "PILOSWINE -> MAMOSWINE at level 45",
      "PILOSWINE now evolves into MAMOSWINE at minimum level 40",
    ],
  );
  expect(evolutionFamily(p, p.pokemon[2]).edges[1].condition).toBe(
    "at minimum level 40",
  );
});
