// In-app navigation history: catalogs, comparison and details, one entry per visit.
import type { Entity } from "./model";

export type Tab =
  | "pokemon"
  | "party"
  | "locations"
  | "items"
  | "trainers"
  | "journal"
  | "moves"
  | "abilities";

/** Every view carries the catalog tab it was opened from. */
export type View =
  | { kind: "catalog"; tab: Tab }
  | { kind: "compare"; tab: Tab; ids: number[] }
  | { kind: "detail"; tab: Tab; entity: Entity; auto?: boolean };

/** Where the reader was when they left an entry. */
export type Snapshot = {
  /** Document scroll offset. */
  y: number;
  /** Scroll offsets of inner scroll areas, by their data-scroll-key. */
  inner: Record<string, number>;
  left?: Record<string, number>;
  /** Signature and occurrence of the focused control, if any. */
  focus: { sig: string; n: number } | null;
  /** Open state of each expandable section (`<details>`) on the page, in
   * document order, keyed by its data-section name when it has one. */
  sections?: { key: string; open: boolean }[];
};

export type Entry = { id: number; view: View; snapshot?: Snapshot };

export type History = {
  entries: Entry[];
  index: number;
  nextId: number;
};

export const startHistory = (tab: Tab = "pokemon", nextId = 1): History => ({
  entries: [{ id: nextId, view: { kind: "catalog", tab } }],
  index: 0,
  nextId: nextId + 1,
});

export const current = (h: History) => h.entries[h.index];

export function sameView(a: View, b: View) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "catalog") return a.tab === b.tab;
  if (a.kind === "compare")
    return (
      b.kind === "compare" &&
      a.ids.length === b.ids.length &&
      a.ids.every((id, i) => b.ids[i] === id)
    );
  return (
    b.kind === "detail" &&
    a.entity.kind === b.entity.kind &&
    a.entity.key === b.entity.key
  );
}

/** Stores where the reader was on the current entry before leaving it. */
export function remember(h: History, snapshot: Snapshot): History {
  const entries = [...h.entries];
  entries[h.index] = { ...entries[h.index], snapshot };
  return { ...h, entries };
}

/** A deliberate visit: drops forward entries and pushes a new one. Visiting
 * the view already shown changes nothing. */
export function visit(h: History, view: View): History {
  if (sameView(current(h).view, view)) return h;
  return {
    entries: [...h.entries.slice(0, h.index + 1), { id: h.nextId, view }],
    index: h.index + 1,
    nextId: h.nextId + 1,
  };
}

/** An automatic opponent update. Repeated readings of the shown opponent change
 * nothing; a new opponent replaces an automatic entry in place and is pushed
 * once otherwise. */
export function autoVisit(h: History, view: View & { kind: "detail" }): History {
  const here = current(h);
  if (sameView(here.view, view)) return h;
  const auto = { ...view, auto: true };
  if (here.view.kind === "detail" && here.view.auto) {
    const entries = [...h.entries];
    entries[h.index] = { id: h.nextId, view: auto };
    return { ...h, entries, nextId: h.nextId + 1 };
  }
  return visit(h, auto);
}

/** Moves the cursor by delta entries; out of range changes nothing. */
export function go(h: History, delta: number): History {
  const index = h.index + delta;
  return index < 0 || index >= h.entries.length || delta === 0
    ? h
    : { ...h, index };
}

/** The index of the catalog a detail or comparison was opened from, or -1 if
 * it is no longer in history. */
export function originIndex(h: History) {
  const tab = current(h).view.tab;
  for (let i = h.index; i >= 0; i--) {
    const v = h.entries[i].view;
    if (v.kind === "catalog") return v.tab === tab ? i : -1;
  }
  return -1;
}

/** The view the toolbar's Close button returns to. */
export const originView = (h: History): View => ({
  kind: "catalog",
  tab: current(h).view.tab,
});
