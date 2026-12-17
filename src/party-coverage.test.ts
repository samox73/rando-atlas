import { expect, it } from "vitest";
import {
  damagingMoveType,
  hiddenPowerType,
  partyFromReading,
  partyMoveCoverage,
} from "./party-coverage";

it("types damaging moves and skips status, unknown and untyped Hidden Power", () => {
  expect(damagingMoveType("Flamethrower")).toBe("FIRE");
  expect(damagingMoveType("Faint Attack")).toBe("DARK");
  expect(damagingMoveType("Swords Dance")).toBeNull();
  expect(damagingMoveType("Not A Move")).toBeNull();
  expect(damagingMoveType("Hidden Power")).toBeNull();
  expect(damagingMoveType("Hidden Power Rock")).toBe("ROCK");
  expect(damagingMoveType("hidden power fairy")).toBeNull();
});

it("counts each member's damaging moves per type, across all 17 types", () => {
  const coverage = partyMoveCoverage([
    { name: "CHARIZARD", moves: ["Flamethrower", "Air Slash", "Roost", ""] },
    { name: "TYRANITAR", moves: ["Crunch", "Stone Edge", "Fire Fang", ""] },
  ]);
  expect(Object.keys(coverage)).toHaveLength(17);
  expect(coverage.FIRE).toEqual([
    { pokemon: "CHARIZARD", move: "Flamethrower" },
    { pokemon: "TYRANITAR", move: "Fire Fang" },
  ]);
  expect(coverage.FLYING).toHaveLength(1);
  expect(coverage.GHOST).toEqual([]);
  expect(Object.values(coverage).flat()).toHaveLength(5);
});

it("computes Hidden Power's type from IVs", () => {
  expect(hiddenPowerType([31, 31, 31, 31, 31, 31])).toBe("Dark");
  expect(hiddenPowerType([0, 0, 0, 0, 0, 0])).toBe("Fighting");
  // HP, Atk, Def, Spe odd; SpA, SpD even: bits 0b001111 = 15 -> 15*15/63 = 3
  expect(hiddenPowerType([31, 31, 31, 31, 30, 30])).toBe("Ground");
});

it("turns a memory reading into party names and move slots", () => {
  const pokemon = [
    { id: 466, name: "ELECTIVIRE" },
    { id: 479, name: "ROTOM" },
    { id: 479, name: "ROTOM-W" },
  ];
  const result = partyFromReading(
    [
      {
        species: 466,
        form: 0,
        level: 27,
        moves: [209, 237, 0, 999],
        ivs: [31, 31, 31, 31, 31, 31],
      },
      {
        species: 479,
        form: 2,
        level: 30,
        moves: [56, 0, 0, 0],
        ivs: [0, 0, 0, 0, 0, 0],
      },
      {
        species: 466,
        form: 0,
        level: 5,
        moves: [1, 0, 0, 0],
        ivs: [0, 0, 0, 0, 0, 0],
      },
      {
        species: 494,
        form: 0,
        level: 5,
        moves: [1, 0, 0, 0],
        ivs: [0, 0, 0, 0, 0, 0],
      },
    ],
    pokemon,
  );
  expect(result.party).toEqual(["ELECTIVIRE", "ROTOM-W"]);
  expect(result.moves.ELECTIVIRE).toEqual([
    "Spark",
    "Hidden Power Dark",
    "",
    "",
  ]);
  expect(result.moves["ROTOM-W"]).toEqual(["Hydro Pump", "", "", ""]);
});
