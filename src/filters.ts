// Catalog filters. Each tab keeps its own values until they are cleared or
// another run is loaded. Global search has its own query and never filters.
import { statNames, type Bounds, type MoveSource } from "./model";

export const emptyBounds = (): Bounds =>
  Array.from({ length: 7 }, () => ["", ""]);

export interface Filters {
  pokemon: { text: string; type: string; source: MoveSource; bounds: Bounds };
  locations: { text: string };
  items: { text: string; category: string };
  trainers: { text: string };
  moves: { text: string; type: string; category: string; recorded: boolean };
  abilities: { text: string; recorded: boolean };
}
export type CatalogTab = keyof Filters;

export const emptyFilters = (): Filters => ({
  pokemon: { text: "", type: "", source: "", bounds: emptyBounds() },
  locations: { text: "" },
  items: { text: "", category: "" },
  trainers: { text: "" },
  moves: { text: "", type: "", category: "", recorded: false },
  abilities: { text: "", recorded: false },
});

export const isCatalog = (tab: string): tab is CatalogTab =>
  tab in emptyFilters();

/** Stats with a minimum or maximum set. */
export const activeBounds = (bounds: Bounds) =>
  bounds.filter(([min, max]) => min !== "" || max !== "").length;

/** Active controls in one tab's filters: text, selects, checkboxes, and each
 * bounded stat. */
export function activeCount(f: Filters[CatalogTab]) {
  let n = 0;
  for (const value of Object.values(f)) {
    if (Array.isArray(value)) n += activeBounds(value as Bounds);
    else if (typeof value === "string") n += value.trim() ? 1 : 0;
    else if (value === true) n++;
  }
  return n;
}

export function setFilter<K extends CatalogTab>(
  all: Filters,
  tab: K,
  patch: Partial<Filters[K]>,
): Filters {
  return { ...all, [tab]: { ...all[tab], ...patch } };
}

export function clearFilters(all: Filters, tab: CatalogTab): Filters {
  return { ...all, [tab]: emptyFilters()[tab] };
}

const sourceLabels: Record<string, string> = {
  level: "Level-up moves only",
  egg: "Egg moves only",
  machine: "TM/HM moves only",
};
const typeLabel = (t: string) => t[0] + t.slice(1).toLowerCase();

/** One plain-language line per active filter, e.g. `Speed ≥ 90`. */
export function filterSummary(f: Filters[CatalogTab]): string[] {
  const lines: string[] = [];
  if (f.text.trim()) lines.push(`Text “${f.text.trim()}”`);
  if ("type" in f && f.type) lines.push("Type " + typeLabel(f.type));
  if ("source" in f && f.source) lines.push(sourceLabels[f.source]);
  if ("category" in f && f.category) lines.push("Category " + f.category);
  if ("recorded" in f && f.recorded) lines.push("Recorded in this run");
  if ("bounds" in f)
    f.bounds.forEach(([min, max], i) => {
      const stat = i < statNames.length ? statNames[i] : "Total";
      if (min !== "" && max !== "") lines.push(`${stat} ${min}–${max}`);
      else if (min !== "") lines.push(`${stat} ≥ ${min}`);
      else if (max !== "") lines.push(`${stat} ≤ ${max}`);
    });
  return lines;
}
