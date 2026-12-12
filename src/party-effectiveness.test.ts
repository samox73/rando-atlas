import { expect, it } from "vitest";
import { partyEffectiveness } from "./type-effectiveness";
const fire = { name: "CHARIZARD", types: ["FIRE", "FLYING"] };
const steel = { name: "METAGROSS", types: ["STEEL", "PSYCHIC"] };
it("uses the maximum across members, not a sum, average, or best resistance", () => {
  const rows = partyEffectiveness([fire, steel], [])!;
  expect(rows).toHaveLength(17);
  expect(rows.find((r) => r.type === "ROCK")).toMatchObject({
    multiplier: 4,
    pokemon: ["CHARIZARD"],
  });
  expect(rows.find((r) => r.type === "GROUND")).toMatchObject({
    multiplier: 2,
    pokemon: ["METAGROSS"],
  });
  expect(rows.find((r) => r.type === "STEEL")?.multiplier).toBe(0.5);
  expect(
    partyEffectiveness([fire], [])!.find((r) => r.type === "GROUND")
      ?.multiplier,
  ).toBe(0);
});
it("applies run changes and includes all members tied for the maximum", () => {
  const notes = [
    "Replaced: Ghost not very effective vs Steel => Ghost neutral vs Steel",
  ];
  expect(
    partyEffectiveness([fire, steel], notes)!.find((r) => r.type === "GHOST"),
  ).toMatchObject({ multiplier: 2, pokemon: ["METAGROSS"] });
  expect(
    partyEffectiveness([fire, steel], [])!.find((r) => r.type === "GHOST")
      ?.pokemon,
  ).toEqual(["CHARIZARD", "METAGROSS"]);
});
it("handles empty parties and unknown data without inventing multipliers", () => {
  expect(partyEffectiveness([], [])).toEqual([]);
  expect(
    partyEffectiveness([{ name: "Unknown", types: ["FAIRY"] }], []),
  ).toBeNull();
  expect(
    partyEffectiveness(
      [fire],
      ["Replaced: Ghost strange vs Steel => Ghost neutral vs Steel"],
    ),
  ).toBeNull();
});
