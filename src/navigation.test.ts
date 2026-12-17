import { describe, expect, it } from "vitest";
import {
  autoVisit,
  current,
  go,
  originIndex,
  remember,
  startHistory,
  visit,
  type History,
  type View,
} from "./navigation";

const detail = (key: string, kind: "pokemon" | "move" = "pokemon"): View => ({
  kind: "detail",
  tab: "pokemon",
  entity: { kind, key },
});
const foe = (key: string) =>
  ({
    kind: "detail",
    tab: "pokemon",
    entity: { kind: "pokemon", key },
  }) as const;
const keys = (h: History) =>
  h.entries.map((e) =>
    e.view.kind === "detail" ? e.view.entity.key : e.view.kind,
  );

describe("history", () => {
  it("starts at the catalog and gives every visit a distinct id", () => {
    const h = visit(visit(startHistory(), detail("BULBASAUR")), detail("TM20"));
    expect(keys(h)).toEqual(["catalog", "BULBASAUR", "TM20"]);
    expect(new Set(h.entries.map((e) => e.id)).size).toBe(3);
    expect(h.index).toBe(2);
  });

  it("ignores a visit to the view already shown", () => {
    const h = visit(startHistory(), detail("BULBASAUR"));
    expect(visit(h, detail("BULBASAUR"))).toBe(h);
    expect(visit(h, { kind: "catalog", tab: "pokemon" })).not.toBe(h);
  });

  it("steps back and forward within range only", () => {
    const h = visit(visit(startHistory(), detail("A")), detail("B"));
    const back = go(go(h, -1), -1);
    expect(back.index).toBe(0);
    expect(go(back, -1)).toBe(back); // never leaves the app
    expect(go(go(back, 1), 1).index).toBe(2);
    expect(go(h, 1)).toBe(h);
  });

  it("clears forward entries on a new visit after going back", () => {
    let h = visit(visit(startHistory(), detail("A")), detail("B"));
    h = visit(go(h, -1), detail("C"));
    expect(keys(h)).toEqual(["catalog", "A", "C"]);
    expect(go(h, 1)).toBe(h);
  });

  it("keeps the snapshot of the entry left", () => {
    let h = visit(startHistory(), detail("A"));
    h = remember(h, { y: 900, inner: { "pokemon-table": 4000 }, focus: null });
    h = go(visit(h, detail("B")), -1);
    expect(current(h).snapshot?.inner["pokemon-table"]).toBe(4000);
  });

  it("keeps comparison members and their order", () => {
    let h = visit(startHistory(), { kind: "compare", tab: "pokemon", ids: [9, 3, 6] });
    h = go(visit(h, detail("Overgrow", "move")), -1);
    expect(current(h).view).toEqual({ kind: "compare", tab: "pokemon", ids: [9, 3, 6] });
    expect(
      visit(h, { kind: "compare", tab: "pokemon", ids: [3, 9, 6] }),
    ).not.toBe(h);
  });
});

describe("opponent updates", () => {
  it("pushes the first opponent and replaces later ones in place", () => {
    let h = autoVisit(startHistory(), foe("RATTATA"));
    expect(keys(h)).toEqual(["catalog", "RATTATA"]);
    const id = current(h).id;
    h = autoVisit(h, foe("PIDGEY"));
    expect(keys(h)).toEqual(["catalog", "PIDGEY"]);
    expect(current(h).id).not.toBe(id);
    expect(go(h, -1).index).toBe(0); // Back returns to the list
  });

  it("ignores repeated readings of the same opponent", () => {
    const h = autoVisit(startHistory(), foe("RATTATA"));
    expect(autoVisit(h, foe("RATTATA"))).toBe(h);
  });

  it("does not replace a deliberate visit", () => {
    let h = visit(startHistory(), detail("BULBASAUR"));
    h = autoVisit(h, foe("RATTATA"));
    expect(keys(h)).toEqual(["catalog", "BULBASAUR", "RATTATA"]);
  });
});

describe("close", () => {
  it("finds the catalog the view was opened from", () => {
    let h = visit(startHistory("moves"), {
      kind: "detail",
      tab: "moves",
      entity: { kind: "move", key: "Ice Punch" },
    });
    h = visit(h, { kind: "detail", tab: "moves", entity: { kind: "pokemon", key: "A" } });
    expect(originIndex(h)).toBe(0);
  });

  it("reports a missing origin when another catalog intervenes", () => {
    let h = visit(startHistory("moves"), { kind: "catalog", tab: "items" });
    h = visit(h, detail("A")); // tab "pokemon", but the nearest catalog is items
    expect(originIndex(h)).toBe(-1);
  });
});
