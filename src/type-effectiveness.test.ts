import { describe, expect, it } from "vitest";
import {
  attackTypes,
  incomingEffectiveness,
  runTypeChart,
} from "./type-effectiveness";
const updates = [
  "Replaced: Ghost not very effective vs Steel => Ghost neutral vs Steel",
  "Replaced: Dark not very effective vs Steel => Dark neutral vs Steel",
];
const multipliers = (types: string[], notes: string[] = []) =>
  Object.fromEntries(
    incomingEffectiveness(types, runTypeChart(notes).chart)!.map((m) => [
      m.type,
      m.multiplier,
    ]),
  );
describe("Incoming type effectiveness", () => {
  it("includes all 17 Gen IV types and every attack/defense pairing", () => {
    expect(attackTypes).toHaveLength(17);
    expect(attackTypes).not.toContain("FAIRY");
    for (const row of Object.values(runTypeChart([]).chart)) {
      expect(Object.keys(row)).toHaveLength(17);
      expect(Object.values(row).every((v) => [0, 0.5, 1, 2].includes(v))).toBe(
        true,
      );
    }
  });
  it("multiplies dual types, including double weaknesses, resistances, and immunities", () => {
    expect(multipliers(["FIRE", "FLYING"])).toMatchObject({
      ROCK: 4,
      BUG: 0.25,
      GROUND: 0,
      WATER: 2,
      FIGHTING: 0.5,
      FIRE: 0.5,
    });
    expect(multipliers(["GRASS", "POISON"])).toMatchObject({
      FIRE: 2,
      GRASS: 0.25,
      POISON: 1,
      GROUND: 1,
      PSYCHIC: 2,
    });
    expect(multipliers(["WATER", "GROUND"])).toMatchObject({
      ELECTRIC: 0,
      GRASS: 4,
    });
    expect(multipliers(["NORMAL"])).toMatchObject({
      FIGHTING: 2,
      GHOST: 0,
      PSYCHIC: 1,
    });
  });
  it("applies this run's chart changes before combining the defender's types", () => {
    expect(multipliers(["STEEL"])).toMatchObject({ GHOST: 0.5, DARK: 0.5 });
    expect(multipliers(["STEEL"], updates)).toMatchObject({
      GHOST: 1,
      DARK: 1,
    });
    expect(multipliers(["STEEL", "PSYCHIC"])).toMatchObject({
      GHOST: 1,
      DARK: 1,
    });
    expect(multipliers(["STEEL", "PSYCHIC"], updates)).toMatchObject({
      GHOST: 2,
      DARK: 2,
    });
    expect(runTypeChart(updates).applied).toEqual(updates);
    expect(runTypeChart(updates).unsupported).toEqual([]);
    expect(multipliers(["STEEL"])).toMatchObject({ GHOST: 0.5 }); // no shared mutation between imports
  });
  it("normalizes types without counting duplicate slots twice", () => {
    expect(multipliers([" fire ", "Fire"])).toEqual(multipliers(["FIRE"]));
    expect(incomingEffectiveness([], runTypeChart([]).chart)).toBeNull();
    expect(incomingEffectiveness(["FAIRY"], runTypeChart([]).chart)).toBeNull();
  });
  it("reports unsupported changes rather than silently showing a misleading chart", () => {
    const invalid =
      "Replaced: Ghost barely effective vs Steel => Ghost neutral vs Steel";
    expect(runTypeChart([invalid]).unsupported).toEqual([invalid]);
    expect(runTypeChart(["Unrelated note"]).unsupported).toEqual([]);
    expect(runTypeChart([...updates, ...updates]).applied).toEqual(updates);
    const changed = runTypeChart([
      "Replaced: Ground no effect vs Flying => Ground neutral vs Flying",
    ]);
    expect(changed.chart.GROUND.FLYING).toBe(1);
    expect(changed.unsupported).toEqual([]);
  });
});

describe("Grouped incoming effectiveness", () => {
  it("lists all 17 types once, strongest weakness first, neutral last", async () => {
    const { groupMatchups, multiplierText } = await import(
      "./type-effectiveness"
    );
    const groups = groupMatchups(
      incomingEffectiveness(["FIRE", "FLYING"], runTypeChart([]).chart)!,
    );
    expect(groups.flatMap((g) => g.types).sort()).toEqual(
      [...attackTypes].sort(),
    );
    expect(groups.map((g) => g.multiplier)).toEqual([4, 2, 0.5, 0.25, 0, 1]);
    expect(groups[0]).toMatchObject({ heading: "Double weakness", types: ["ROCK"] });
    expect(groups.find((g) => g.multiplier === 0)!.types).toEqual(["GROUND"]);
    expect(multiplierText(0.25)).toBe("¼×");
    expect(multiplierText(0.5)).toBe("½×");
    const normal = groupMatchups(
      incomingEffectiveness(["NORMAL"], runTypeChart([]).chart)!,
    );
    // Empty groups are omitted.
    expect(normal.map((g) => g.multiplier)).toEqual([2, 0, 1]);
  });
});
