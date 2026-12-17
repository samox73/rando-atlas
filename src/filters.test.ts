import { describe, expect, it } from "vitest";
import {
  filterPokemon,
  itemMatches,
  learnedMoves,
  machineMoves,
  moveMatches,
  type Item,
  type Pokemon,
} from "./model";
import {
  activeBounds,
  activeCount,
  clearFilters,
  emptyBounds,
  emptyFilters,
  setFilter,
} from "./filters";

const items: Item[] = [
  { name: "TM20", category: "TM", move_name: "Fire Blast", sources: [] },
  { name: "HM03", category: "HM", move_name: "Surf", sources: [] },
  { name: "Potion", category: "Other item", move_name: null, sources: [] },
];
const mon = (name: string, extra: Partial<Pokemon> = {}): Pokemon => ({
  id: 1,
  name,
  types: ["NORMAL"],
  stats: [50, 50, 50, 50, 50, 50],
  abilities: ["Run Away"],
  held_items: [],
  moves: [],
  machines: [],
  evolves_to: [],
  ...extra,
});
const tmOnly = mon("RATTATA", {
  moves: [{ name: "Tackle", level: 1, method: "Level up" }],
  machines: ["TM20"],
});
const eggOnly = mon("PIDGEY", {
  moves: [
    { name: "Fire Blast", level: null, method: "Egg" },
    { name: "Gust", level: 9, method: "Level up" },
  ],
});
const levelOnly = mon("PONYTA", {
  moves: [{ name: "Fire Blast", level: 40, method: "Level up" }],
  machines: ["HM03"],
});
const all = [tmOnly, eggOnly, levelOnly];
const machines = machineMoves(items);

describe("Run-specific machine moves", () => {
  it("finds old log spellings by the name shown in the move catalog", () => {
    const tm = { ...items[0], move_name: "Faint Attack" };
    expect(itemMatches(tm, "Feint Attack")).toBe(true);
    expect(itemMatches(tm, "Feint")).toBe(false);
    expect(
      moveMatches(tmOnly, "Feint Attack", machineMoves([tm]), "machine"),
    ).toEqual([{ move: "Faint Attack", source: "machine", via: "TM20" }]);
    const jumper = mon("HITMONLEE", {
      moves: [{ name: "Hi Jump Kick", level: 20, method: "Level up" }],
    });
    expect(
      filterPokemon([jumper], "High Jump Kick", "", emptyBounds()),
    ).toEqual([jumper]);
  });
  it("maps each machine to the move it teaches in this run", () => {
    expect(machines.get("TM20")).toBe("Fire Blast");
    expect(machines.get("HM03")).toBe("Surf");
    expect(machines.has("Potion")).toBe(false);
  });
  it("labels how each move is learned", () => {
    expect(learnedMoves(eggOnly, machines)).toEqual([
      { move: "Fire Blast", source: "egg", via: "Egg" },
      { move: "Gust", source: "level", via: "Lv 9" },
    ]);
    expect(learnedMoves(tmOnly, machines)).toContainEqual({
      move: "Fire Blast",
      source: "machine",
      via: "TM20",
    });
  });
  it("finds a Pokémon by a move it can only learn from a TM", () => {
    const names = (r: Pokemon[]) => r.map((p) => p.name);
    expect(
      names(filterPokemon([tmOnly], "fire blast", "", emptyBounds())),
    ).toEqual([]);
    expect(
      names(filterPokemon(all, "fire blast", "", emptyBounds(), { machines })),
    ).toEqual(["RATTATA", "PIDGEY", "PONYTA"]);
    expect(moveMatches(tmOnly, "tm20", machines)).toHaveLength(1);
  });
  it("distinguishes level-up, egg and TM/HM matches", () => {
    const by = (source: "level" | "egg" | "machine") =>
      filterPokemon(all, "fire blast", "", emptyBounds(), {
        machines,
        source,
      }).map((p) => p.name);
    expect(by("machine")).toEqual(["RATTATA"]);
    expect(by("egg")).toEqual(["PIDGEY"]);
    expect(by("level")).toEqual(["PONYTA"]);
  });
  it("matches names and abilities only when no move source is chosen", () => {
    expect(
      filterPokemon(all, "rattata", "", emptyBounds(), { machines }),
    ).toEqual([tmOnly]);
    expect(
      filterPokemon(all, "rattata", "", emptyBounds(), {
        machines,
        source: "machine",
      }),
    ).toEqual([]);
  });
  it("never infers tutor compatibility", () => {
    const tutorOnly = mon("ODDISH");
    expect(
      filterPokemon([tutorOnly], "fire blast", "", emptyBounds(), {
        machines,
      }),
    ).toEqual([]);
  });
  it("lists everything with an empty query, whatever the source", () => {
    expect(
      filterPokemon(all, "", "", emptyBounds(), { machines, source: "egg" }),
    ).toHaveLength(3);
  });
});

describe("Catalog filters", () => {
  it("keeps each tab's filters apart", () => {
    let f = emptyFilters();
    f = setFilter(f, "moves", { text: "fire", type: "Fire" });
    f = setFilter(f, "pokemon", { text: "char" });
    expect(f.moves).toMatchObject({ text: "fire", type: "Fire" });
    expect(f.pokemon.text).toBe("char");
    expect(f.items.text).toBe("");
    f = clearFilters(f, "pokemon");
    expect(f.pokemon).toEqual(emptyFilters().pokemon);
    expect(f.moves.type).toBe("Fire");
  });
  it("counts active text, selects, checkboxes and bounded stats", () => {
    const f = emptyFilters();
    expect(activeCount(f.pokemon)).toBe(0);
    const bounds = emptyBounds();
    bounds[0] = ["50", ""];
    bounds[6] = ["", "400"];
    expect(activeBounds(bounds)).toBe(2);
    expect(
      activeCount({
        text: "x",
        type: "FIRE",
        source: "machine",
        bounds,
      }),
    ).toBe(5);
    expect(
      activeCount({ text: " ", type: "", category: "Status", recorded: true }),
    ).toBe(2);
  });
});

describe("Empty-result summaries", () => {
  it("lists each active filter in plain language", async () => {
    const { filterSummary } = await import("./filters");
    const f = emptyFilters();
    expect(filterSummary(f.pokemon)).toEqual([]);
    const bounds = emptyBounds();
    bounds[5] = ["90", ""];
    bounds[3] = ["", "80"];
    bounds[6] = ["300", "400"];
    expect(
      filterSummary({
        text: " blast ",
        type: "FIRE",
        source: "machine",
        bounds,
      }),
    ).toEqual([
      "Text “blast”",
      "Type Fire",
      "TM/HM moves only",
      "Sp. Atk ≤ 80",
      "Speed ≥ 90",
      "Total 300–400",
    ]);
    expect(
      filterSummary({ text: "", type: "", category: "Status", recorded: true }),
    ).toEqual(["Category Status", "Recorded in this run"]);
  });
});
