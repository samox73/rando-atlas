import { expect, it } from "vitest";
import { partyEffectiveness } from "./type-effectiveness";
const fire = { name: "CHARIZARD", types: ["FIRE", "FLYING"] };
const steel = { name: "METAGROSS", types: ["STEEL", "PSYCHIC"] };
it("uses the best (minimum) across members, not a sum, average, or worst", () => {
  const rows = partyEffectiveness([fire, steel], [])!;
  expect(rows).toHaveLength(17);
  expect(rows.find((r) => r.type === "ROCK")).toMatchObject({
    multiplier: 0.5,
    pokemon: ["METAGROSS"],
  });
  expect(rows.find((r) => r.type === "GROUND")).toMatchObject({
    multiplier: 0,
    pokemon: ["CHARIZARD"],
  });
  expect(rows.find((r) => r.type === "WATER")).toMatchObject({
    multiplier: 1,
    pokemon: ["METAGROSS"],
  });
  expect(
    partyEffectiveness([fire], [])!.find((r) => r.type === "ROCK")?.multiplier,
  ).toBe(4);
});
it("applies run changes and includes all members tied for the minimum", () => {
  const notes = [
    "Replaced: Ghost not very effective vs Steel => Ghost neutral vs Steel",
  ];
  expect(
    partyEffectiveness([fire, steel], notes)!.find((r) => r.type === "GHOST"),
  ).toMatchObject({ multiplier: 1, pokemon: ["CHARIZARD"] });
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
