import { describe, expect, it } from "vitest";
import {
  moves,
  abilities,
  getMove,
  getAbility,
  moveLearners,
  accuracyText,
  powerText,
  targetText,
} from "./reference";
import type { Dataset, Pokemon } from "./model";

describe("Gen IV reference", () => {
  it("includes every Gen IV move and ability, without modern additions", () => {
    expect(moves).toHaveLength(467);
    expect(abilities).toHaveLength(123);
    expect(new Set(moves.map((m) => m.number)).size).toBe(467);
    expect(getMove("Moonblast")).toBeUndefined();
    expect(getAbility("Protean")).toBeUndefined();
    expect(moves.every((m) => Boolean(targetText[m.target]))).toBe(true);
    expect(abilities.every((a) => Boolean(a.gameDescription))).toBe(true);
    expect(getAbility("Run Away")!.gameDescription).toMatch(/getaway.*wild/i);
  });
  it("uses historical stats and effects rather than today's mechanics", () => {
    expect(getMove("Tackle")).toMatchObject({ power: 35, accuracy: 95 });
    expect(getMove("Flamethrower")).toMatchObject({ power: 95, pp: 15 });
    expect(getMove("Knock Off")).toMatchObject({ power: 20 });
    expect(getMove("Thunder Wave")).toMatchObject({ accuracy: 100 });
    expect(getMove("Giga Drain")).toMatchObject({ power: 60 });
    expect(getMove("Growth")!.effect).not.toContain("sun");
    expect(getAbility("Sturdy")!.effect).toContain("OHKO");
    expect(getAbility("Sturdy")!.effect).not.toContain("1 HP");
    expect(getAbility("Drizzle")!.effect).not.toContain("five turns");
    expect(getMove("Hidden Power")!.effect).toContain("30 and 70");
  });
  it("resolves ZX spellings and handles unknown names without guessing", () => {
    for (const [oldName, id] of [
      ["ViceGrip", "visegrip"],
      ["Faint Attack", "feintattack"],
      ["Hi Jump Kick", "highjumpkick"],
      ["SmellingSalt", "smellingsalts"],
      ["ThunderPunch", "thunderpunch"],
    ]) {
      expect(getMove(oldName)?.id).toBe(id);
    }
    expect(getAbility("Compoundeyes")?.id).toBe("compoundeyes");
    expect(getMove("invented move")).toBeUndefined();
    expect(getAbility("constructor")).toBeUndefined();
    expect(accuracyText(getMove("Swift")!)).toBe("No check");
    expect(powerText(getMove("Swords Dance")!)).toBe("—");
    expect(powerText(getMove("Seismic Toss")!)).toBe("See effect");
  });
  it("links learners from this run's levels and machine assignments only", () => {
    const base: Pokemon = {
      id: 1,
      name: "BULBASAUR",
      types: [],
      stats: [1, 1, 1, 1, 1, 1],
      abilities: [],
      held_items: [],
      moves: [{ name: "Faint Attack", level: 7, method: "Level" }],
      machines: ["TM01"],
      evolves_to: [],
    };
    const data = {
      pokemon: [
        base,
        { ...base, id: 2, name: "IVYSAUR", moves: [], machines: ["TM01"] },
        { ...base, id: 3, name: "VENUSAUR", moves: [], machines: ["TM02"] },
      ],
      items: [
        { name: "TM01", move_name: "Feint Attack" },
        { name: "TM02", move_name: "Tackle" },
      ],
    } as Dataset;
    const users = moveLearners(data, "Feint Attack");
    expect(users.map((u) => u.pokemon.name)).toEqual(["BULBASAUR", "IVYSAUR"]);
    expect(users[0].learned[0].level).toBe(7);
    expect(users[0].machines[0].name).toBe("TM01");
    expect(users[1].learned).toEqual([]);
  });
});
