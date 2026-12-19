import { OpponentScanner } from "./OpponentScanner";
import {
  SavedPokemonProvider,
  SavedSidebar,
  SaveActions,
  QuickSaveActions,
  savedRunKey,
} from "./SavedPokemon";
import { EvolutionFamily } from "./EvolutionFamily";
import { PartyPage } from "./Party";
import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { useNavigation } from "./useNavigation";
import type { Tab } from "./navigation";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  Search,
  Upload,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Users,
  Package,
  ScanLine,
  SlidersHorizontal,
  BookOpen,
  Download,
  Info,
  Check,
  Plus,
  Compass,
  Shield,
  ChevronDown,
  ChevronUp,
  ListFilter,
  Rows3,
} from "lucide-react";
import {
  type Dataset,
  type Pokemon,
  type Item,
  type Entity,
  type Bounds,
  type MoveSource,
  statNames,
  total,
  matches,
  normalize,
  filterPokemon,
  locations,
  machineMoves,
  itemMatches,
  moveMatches,
  moveSources,
} from "./model";
import {
  type CatalogTab,
  type Filters,
  activeBounds,
  activeCount,
  clearFilters,
  emptyBounds,
  filterSummary,
  emptyFilters,
  setFilter,
} from "./filters";
import { datasetSchema } from "./schema";
import { PokemonSprite } from "./PokemonSprite";
import { TypeEffectiveness } from "./TypeEffectiveness";
import { OffensiveCoverage } from "./OffensiveCoverage";
import { runTypeChart } from "./type-effectiveness";
import { ReferenceDetail } from "./ReferenceDetail";
import { ReferenceBrowser } from "./ReferenceBrowser";
import { moves, abilities, getMove } from "./reference";

const title = (s: string) =>
  s.toLowerCase().replace(/(^|[ /-])\S/g, (c) => c.toUpperCase());
const types = [
  "NORMAL",
  "FIRE",
  "WATER",
  "ELECTRIC",
  "GRASS",
  "ICE",
  "FIGHTING",
  "POISON",
  "GROUND",
  "FLYING",
  "PSYCHIC",
  "BUG",
  "ROCK",
  "GHOST",
  "DRAGON",
  "DARK",
  "STEEL",
];
function TypeBadge({ name }: { name: string }) {
  return (
    <span className={"type type-" + name.toLowerCase()}>{title(name)}</span>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Compass size={28} />
      <p>{children}</p>
    </div>
  );
}

export default function App() {
  const [data, setData] = useState<Dataset | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Global lookup: its own query, shown inline above the catalog or, with
  // Ctrl+K, as an overlay. It never filters a catalog.
  const [searchMode, setSearchMode] = useState<"inline" | "overlay" | null>(null);
  const [lookup, setLookup] = useState("");
  const overlay = searchMode === "overlay";
  const searchOpen = searchMode !== null;
  /** The keyboard-active search option, or -1. */
  const [activeOption, setActiveOption] = useState(-1);
  /** Result groups showing every match instead of the first five. */
  const [expanded, setExpanded] = useState<string[]>([]);
  const changeLookup = (value: string) => {
    setLookup(value);
    setActiveOption(-1);
    setExpanded([]);
  };
  /** The control that opened the search panel, focused again when it closes. */
  const searchReturn = useRef<HTMLElement | null>(null);
  const [searchFocus, setSearchFocus] = useState(0);
  // Catalog filters, kept per tab until cleared or another run loads.
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const updateFilter = <K extends CatalogTab>(
    tab: K,
    patch: Partial<Filters[K]>,
  ) => setFilters((f) => setFilter(f, tab, patch));
  const pf = filters.pokemon;
  const bounds = pf.bounds;
  const setBounds = (update: (b: Bounds) => Bounds) =>
    setFilters((f) =>
      setFilter(f, "pokemon", { bounds: update(f.pokemon.bounds) }),
    );
  const [statsOpen, setStatsOpen] = useState(() => window.innerHeight >= 860);
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem("atlas-density") === "compact";
    } catch {
      return false;
    }
  });
  const [sorting, setSorting] = useState<SortingState>([
    { id: "spatt", desc: true },
    { id: "speed", desc: true },
  ]);
  // Only reset on changes to results, never when returning from a detail.
  useLayoutEffect(() => {
    document.querySelector('[data-scroll-key="pokemon-table"]')?.scrollTo(0, 0);
  }, [pf, sorting]);
  useLayoutEffect(() => {
    document.querySelector('[data-scroll-key="reference-table"]')?.scrollTo(0, 0);
  }, [filters.moves]);
  const [compare, setCompare] = useState<number[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchBox = useRef<HTMLDivElement>(null);
  const scanner = useRef<{ stop: () => void }>(null);
  const importLock = useRef(false);
  const nav = useNavigation(
    () =>
      searchBox.current?.contains(document.activeElement)
        ? searchReturn.current
        : null,
    () => {
      setSearchMode(null);
      searchReturn.current = null;
    },
  );
  const view = nav.view;
  const tab = view.tab;
  const selected = view.kind === "detail" ? view.entity : undefined;
  const comparing = view.kind === "compare" ? view.ids : null;
  const modalOpen = view.kind !== "catalog";
  const typeRules = useMemo(() => runTypeChart(data?.notes ?? []), [data]);
  const closeSearch = (restoreFocus = true, clear = true) => {
    setSearchMode(null);
    setActiveOption(-1);
    if (clear) changeLookup("");
    const target = searchReturn.current;
    searchReturn.current = null;
    if (restoreFocus && target?.isConnected)
      target.focus({ preventScroll: true });
  };
  /** A deliberate visit to a detail page. */
  const open = (entity: Entity) => {
    nav.navigate((here) => ({ kind: "detail", tab: here.tab, entity }));
    setSearchMode(null);
    changeLookup("");
    searchReturn.current = null;
  };
  const closeDetail = () => {
    nav.close();
  };
  const link = (kind: Entity["kind"], key: string, label?: string) => (
    <button
      data-pokemon={kind === "pokemon" ? key : undefined}
      className="text-link"
      onClick={() => open({ kind, key })}
    >
      {label ?? title(key)}
    </button>
  );
  const moveLink = (name?: string | null) =>
    name ? link("move", name, name) : null;
  async function importText(text: string, name: string, remember = true) {
    if (importLock.current) return;
    importLock.current = true;
    setBusy(true);
    setError("");
    try {
      let parsed: Dataset;
      if (name.toLowerCase().endsWith(".json")) {
        const result = datasetSchema.safeParse(JSON.parse(text));
        if (!result.success)
          throw Error(
            "Invalid Rando Atlas export: " +
              result.error.issues[0].path.join(".") +
              " " +
              result.error.issues[0].message,
          );
        parsed = result.data;
      } else {
        if (!isTauri())
          throw Error(
            "Open the desktop app to import a .log file. This browser preview accepts exported JSON.",
          );
        parsed = await invoke<Dataset>("parse_log", { text });
      }
      setData(parsed);
      setFileName(name);
      scanner.current?.stop();
      nav.reset("pokemon");
      setSearchMode(null);
      changeLookup("");
      setCompare([]);
      setFilters(emptyFilters());
      setNotice(
        parsed.warnings.length || parsed.unparsed.length
          ? "Some records need review. See the Run journal import report."
          : "",
      );
      if (remember)
        try {
          localStorage.setItem("atlas-last", JSON.stringify({ text, name }));
        } catch {
          setNotice(
            "Imported successfully. This file is too large to remember automatically.",
          );
        }
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
      importLock.current = false;
    }
  }
  async function importFile(file?: File) {
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) {
      setError("Choose a log smaller than 32 MB.");
      return;
    }
    try {
      await importText(await file.text(), file.name);
    } catch (e) {
      setError(String(e));
    }
  }
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const saved = localStorage.getItem("atlas-last");
      if (saved) {
        const { text, name } = JSON.parse(saved);
        void importText(text, name, false);
      }
    } catch {
      /* A failed cache never blocks a fresh import. */
    }
  }, []);
  // Ctrl/Cmd+K opens search anywhere. Escape dismisses only the uppermost
  // layer: a context menu (SavedPokemon handles it first and cancels the
  // event), then the search panel, then the detail or comparison view.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
      if (!data) return;
      e.preventDefault();
      const active = document.activeElement as HTMLElement | null;
      if (!searchBox.current?.contains(active))
        searchReturn.current =
          active && active !== document.body ? active : null;
      if (!overlay) changeLookup("");
      setSearchMode("overlay");
      setSearchFocus((n) => n + 1);
      return;
    }
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (searchOpen) {
      e.preventDefault();
      closeSearch();
    } else if (modalOpen) {
      e.preventDefault();
      closeDetail();
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (searchFocus) searchInput.current?.focus({ preventScroll: true });
  }, [searchFocus]);
  // A click outside the search panel dismisses it. The inline box keeps its
  // text so focusing it again shows the same results.
  const outsideClick = useRef<(e: MouseEvent) => void>(() => {});
  outsideClick.current = (e) => {
    if (!searchOpen || searchBox.current?.contains(e.target as Node)) return;
    closeSearch(false, overlay);
  };
  useEffect(() => {
    const down = (e: MouseEvent) => outsideClick.current(e);
    document.addEventListener("mousedown", down);
    return () => document.removeEventListener("mousedown", down);
  }, []);
  // Keep the keyboard-active option in view.
  useEffect(() => {
    if (activeOption >= 0)
      document
        .getElementById("search-option-" + activeOption)
        ?.scrollIntoView({ block: "nearest" });
  }, [activeOption, expanded]);
  const allLocations = useMemo(() => (data ? locations(data) : []), [data]);
  const machines = useMemo(() => machineMoves(data?.items ?? []), [data]);
  const filtered = useMemo(
    () =>
      filterPokemon(data?.pokemon ?? [], pf.text, pf.type, bounds, {
        machines,
        source: pf.source,
      }),
    [data, pf.text, pf.type, pf.source, bounds, machines],
  );
  /** Why each listed Pokémon matched a move filter, e.g. "Fire Blast · TM20". */
  const moveHints = useMemo(() => {
    const hints = new Map<string, string>();
    if (!pf.text.trim()) return hints;
    for (const p of filtered) {
      if (!pf.source && matches(p.name, pf.text)) continue;
      const found = moveMatches(p, pf.text, machines, pf.source);
      if (found.length)
        hints.set(
          p.name,
          found
            .slice(0, 2)
            .map((m) => m.move + " · " + m.via)
            .join(", ") + (found.length > 2 ? ` +${found.length - 2}` : ""),
        );
    }
    return hints;
  }, [filtered, pf.text, pf.source, machines]);
  const locationsShown = useMemo(
    () => allLocations.filter((l) => matches(l, filters.locations.text)),
    [allLocations, filters.locations],
  );
  const trainersShown = useMemo(
    () =>
      (data?.trainers ?? []).filter((t) =>
        matches(t.name + " #" + t.id, filters.trainers.text),
      ),
    [data, filters.trainers],
  );
  const itemsShown = useMemo(
    () =>
      (data?.items ?? []).filter(
        (i) =>
          itemMatches(i, filters.items.text) &&
          (!filters.items.category || i.category === filters.items.category),
      ),
    [data, filters.items],
  );
  const pokemonByName = useMemo(
    () => new Map(data?.pokemon.map((p) => [normalize(p.name), p])),
    [data],
  );
  /** A Pokémon that could not be compared because four are selected. */
  const [compareBlocked, setCompareBlocked] = useState("");
  const toggleCompare = (id: number) => {
    if (!compare.includes(id) && compare.length >= 4) {
      setCompareBlocked(
        title(data?.pokemon.find((p) => p.id === id)?.name ?? ""),
      );
      return;
    }
    setCompareBlocked("");
    setCompare((c) =>
      c.includes(id)
        ? c.filter((i) => i !== id)
        : c.length < 4
          ? [...c, id]
          : c,
    );
  };
  const pokemonById = useMemo(
    () => new Map(data?.pokemon.map((p) => [p.id, p])),
    [data],
  );
  const statIds = ["hp", "attack", "defense", "spatt", "spdef", "speed"];
  // Cells read changing values through this ref. Rebuilding the column
  // definitions would give every cell a new component type, remounting the
  // rows and dropping keyboard focus (e.g. after ticking Compare).
  const live = useRef({ compare, moveHints, toggleCompare, open });
  live.current = { compare, moveHints, toggleCompare, open };
  const columns = useMemo<ColumnDef<Pokemon>[]>(
    () => [
      {
        id: "compare",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={"Compare " + title(row.original.name)}
            aria-describedby={
              live.current.compare.length >= 4 &&
              !live.current.compare.includes(row.original.id)
                ? "compare-limit"
                : undefined
            }
            checked={live.current.compare.includes(row.original.id)}
            onChange={() => live.current.toggleCompare(row.original.id)}
          />
        ),
      },
      {
        id: "id",
        accessorKey: "id",
        header: "#",
        cell: ({ getValue }) => (
          <span className="dex-id">{String(getValue()).padStart(3, "0")}</span>
        ),
      },
      {
        id: "name",
        accessorKey: "name",
        header: "Pokémon",
        cell: ({ row }) => (
          <div className="name-cell">
          <button
            data-pokemon={row.original.name}
            className="pokemon-name"
            onClick={() =>
              live.current.open({ kind: "pokemon", key: row.original.name })
            }
          >
            <PokemonSprite pokemon={row.original} />
            <span>
              {title(row.original.name)}
              {live.current.moveHints.has(row.original.name) && (
                <small className="match-hint">
                  {live.current.moveHints.get(row.original.name)}
                </small>
              )}
            </span>
          </button>
          <QuickSaveActions name={row.original.name} />
          </div>
        ),
      },
      {
        id: "types",
        header: "Type",
        enableSorting: false,
        cell: ({ row }) => (
          <span className="badges">
            {row.original.types.map((t) => (
              <TypeBadge key={t} name={t} />
            ))}
          </span>
        ),
      },
      ...statIds.map((id, i): ColumnDef<Pokemon> => ({
        id,
        accessorFn: (p) => p.stats[i],
        header: statNames[i],
        cell: ({ getValue }) => (
          <span
            className={
              "stat-value " + (Number(getValue()) >= 100 ? "strong" : "")
            }
          >
            {String(getValue())}
          </span>
        ),
      })),
      {
        id: "total",
        accessorFn: total,
        header: "Total",
        cell: ({ getValue }) => (
          <strong className="stat-total">{String(getValue())}</strong>
        ),
      },
    ],
    [],
  );
  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    enableMultiSort: true,
  });
  // Moving through lookup results should not rebuild thousands of cells.
  // The row model changes on filter and sort, and the two cell-level
  // inputs below change on comparison and move-hint updates.
  const tableRows = table.getRowModel().rows;
  const tableBody = useMemo(
    () => (
      <tbody>
        {tableRows.map((r) => (
          <tr
            key={r.id}
            data-pokemon={r.original.name}
            className={compare.includes(r.original.id) ? "selected-row" : ""}
            onClick={(e) => {
              // Row space opens details; controls,
              // text selections and modified clicks
              // keep their own meaning.
              if (
                e.button !== 0 ||
                e.ctrlKey ||
                e.metaKey ||
                e.shiftKey ||
                e.altKey ||
                (e.target as HTMLElement).closest(
                  "button, a, input, select, textarea, label, summary",
                ) ||
                window.getSelection()?.toString()
              )
                return;
              e.currentTarget
                .querySelector<HTMLButtonElement>(".pokemon-name")
                ?.focus({ preventScroll: true });
              live.current.open({
                kind: "pokemon",
                key: r.original.name,
              });
            }}
          >
            {r.getVisibleCells().map((c) => (
              <td key={c.id}>
                {flexRender(c.column.columnDef.cell, c.getContext())}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    ),
    [tableRows, compare, moveHints],
  );
  const globalResults = useMemo(() => {
    const query = lookup.trim();
    if (!data || !query) return [];
    const exactMove = getMove(query);
    const term = normalize(query);
    const rank = (e: Entity & { label: string }) =>
      Number(
        normalize(e.key) === term ||
          normalize(e.label) === term ||
          (e.kind === "move" && e.key === exactMove?.name),
      );
    return [
      {
        label: "Pokémon",
        entries: data.pokemon
          .filter((p) => matches(p.name, query))
          .map((p) => ({
            kind: "pokemon" as const,
            key: p.name,
            label: title(p.name),
          })),
      },
      {
        label: "Locations",
        entries: allLocations
          .filter((s) => matches(s, query))
          .map((s) => ({ kind: "location" as const, key: s, label: s })),
      },
      {
        label: "Items & machines",
        entries: data.items
          .filter((i) => itemMatches(i, query))
          .map((i) => ({
            kind: "item" as const,
            key: i.name,
            label: i.name + (i.move_name ? " · " + i.move_name : ""),
          })),
      },
      {
        label: "Trainers",
        entries: data.trainers
          .filter((t) => matches(t.name + " #" + t.id, query))
          .map((t) => ({
            kind: "trainer" as const,
            key: String(t.id),
            label: t.name + " #" + t.id,
          })),
      },
      {
        label: "Moves · Gen IV",
        entries: moves
          .filter((m) => matches(m.name, query) || exactMove?.id === m.id)
          .map((m) => ({ kind: "move" as const, key: m.name, label: m.name })),
      },
      {
        label: "Abilities · Gen IV",
        entries: abilities
          .filter((a) => matches(a.name, query))
          .map((a) => ({
            kind: "ability" as const,
            key: a.name,
            label: a.name,
          })),
      },
    ]
      .filter((g) => g.entries.length)
      .map((g) => {
        g.entries.sort((a, b) => rank(b) - rank(a));
        return g;
      })
      .sort((a, b) => rank(b.entries[0]) - rank(a.entries[0]));
  }, [data, lookup, allLocations]);
  /** Result groups as rendered: the first five matches, or all when expanded,
   * then a "View all" toggle. Options are numbered in keyboard order. */
  const searchGroups = useMemo(() => {
    let n = 0;
    return globalResults.map((g) => {
      const all = expanded.includes(g.label);
      const shown = all ? g.entries : g.entries.slice(0, 5);
      return {
        ...g,
        all,
        options: shown.map((entry) => ({ entry, index: n++ })),
        toggle: g.entries.length > 5 ? n++ : -1,
      };
    });
  }, [globalResults, expanded]);
  const optionCount = searchGroups.reduce(
    (n, g) => n + g.options.length + (g.toggle >= 0 ? 1 : 0),
    0,
  );
  const toggleGroup = (label: string) => {
    const g = searchGroups.find((g) => g.label === label);
    if (!g) return;
    setExpanded((e) =>
      g.all ? e.filter((l) => l !== label) : [...e, label],
    );
    // Expanding keeps the active index, which now names the first newly
    // shown match; collapsing keeps the toggle active.
    setActiveOption(g.options[0].index + 5);
  };
  const activateOption = (index: number) => {
    for (const g of searchGroups) {
      const option = g.options.find((o) => o.index === index);
      if (option) return open({ kind: option.entry.kind, key: option.entry.key });
      if (g.toggle === index) return toggleGroup(g.label);
    }
  };
  const searchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!searchOpen) setSearchMode("inline");
      if (!optionCount) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActiveOption((i) =>
        i < 0
          ? step > 0
            ? 0
            : optionCount - 1
          : (i + step + optionCount) % optionCount,
      );
    } else if (e.key === "Home" && activeOption >= 0) {
      e.preventDefault();
      setActiveOption(0);
    } else if (e.key === "End" && activeOption >= 0) {
      e.preventDefault();
      setActiveOption(optionCount - 1);
    } else if (e.key === "Enter" && optionCount) {
      e.preventDefault();
      activateOption(activeOption >= 0 ? activeOption : 0);
    }
  };
  async function exportData() {
    if (!data) return;
    const text = JSON.stringify(data, null, 2);
    if (isTauri()) {
      try {
        await invoke("export_json", { text });
      } catch (e) {
        setError(String(e));
      }
    } else {
      const url = URL.createObjectURL(
        new Blob([text], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "rando-atlas-" + data.seed + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  function itemSources(item: Item) {
    return item.sources.length ? (
      <div className="source-list">
        {item.sources.map((s, i) => (
          <div className="source" key={i}>
            <span className="source-kind">
              {s.kind === "pokemon"
                ? "Wild held item"
                : s.kind === "trainer"
                  ? "Trainer held item"
                  : s.kind === "shop"
                    ? "Shop"
                    : "Pickup"}
            </span>
            {s.kind === "pokemon" ? (
              link("pokemon", s.target)
            ) : s.kind === "trainer" ? (
              link(
                "trainer",
                s.target,
                data?.trainers.find((t) => String(t.id) === s.target)?.name +
                  " #" +
                  s.target,
              )
            ) : s.kind === "shop" ? (
              link("location", s.target)
            ) : (
              <strong>Level {s.target}</strong>
            )}
            <small>{s.detail}</small>
          </div>
        ))}
      </div>
    ) : (
      <p className="muted">
        Acquisition locations are not recorded in this log.
      </p>
    );
  }
  function pokemonDetail(p: Pokemon) {
    const encounters = data!.encounters.filter((e) =>
      e.slots.some((s) => s.pokemon === p.name),
    );
    const changes = data!.evolutions.filter(
      (e) => e.split(/\s+->/)[0].trim() === p.name,
    );
    return (
      <>
        <div className="detail-hero" data-pokemon={p.name}>
          <PokemonSprite pokemon={p} large />
          <div>
            <span className="eyebrow">
              LOG SPECIES #{String(p.id).padStart(3, "0")}
            </span>
            <h2>{title(p.name)}</h2>
            <div className="badges">
              {p.types.map((t) => (
                <TypeBadge key={t} name={t} />
              ))}
            </div>
          </div>
        </div>
        <SaveActions name={p.name} />
        <section>
          <div className="section-heading">
            <h3>Base stats</h3>
            <span>{total(p)} total</span>
          </div>
          <div className="stat-bars">
            {p.stats.map((v, i) => (
              <div key={i}>
                <label>{statNames[i]}</label>
                <strong>{v}</strong>
                <div className="track">
                  <i style={{ width: Math.min((v / 255) * 100, 100) + "%" }} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <TypeEffectiveness types={p.types} rules={typeRules}>
          <OffensiveCoverage target={p} link={link} />
        </TypeEffectiveness>
        <section>
          <h3>Abilities</h3>
          <div className="chips">
            {p.abilities.map((a) => (
              <span key={a}>{link("ability", a, a)}</span>
            ))}
          </div>
        </section>
        <section>
          <h3>Wild held items</h3>
          {p.held_items.length ? (
            p.held_items.map((i, n) => (
              <div className="line" key={n}>
                {link("item", i.name, i.name)}
                <span>{i.frequency}</span>
              </div>
            ))
          ) : (
            <p className="muted">No held item listed.</p>
          )}
        </section>
        <EvolutionFamily data={data!} pokemon={p} link={link} />
        <section>
          <h3>
            Level-up & egg moves <span className="count">{p.moves.length}</span>
          </h3>
          <div className="move-grid">
            {p.moves.map((m, i) => (
              <div className="move" key={i}>
                <span>{m.level === null ? "Egg" : "Lv " + m.level}</span>
                <strong>{moveLink(m.name)}</strong>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3>
            TM / HM compatibility{" "}
            <span className="count">{p.machines.length}</span>
          </h3>
          <div className="move-grid">
            {p.machines.map((m) => (
              <div className="move" key={m}>
                {link("item", m, m)}
                <span>
                  {moveLink(data!.items.find((i) => i.name === m)?.move_name)}
                </span>
              </div>
            ))}
          </div>
          <p className="caption">
            Move tutor assignments are in the run journal; individual tutor
            compatibility is not recorded.
          </p>
        </section>
        <section>
          <h3>Where to find it</h3>
          {encounters.length ? (
            encounters.map((e) => (
              <div className="source" key={e.id}>
                {link("location", e.location, e.location)}
                <small>
                  {e.method} · Lv{" "}
                  {Math.min(
                    ...e.slots
                      .filter((s) => s.pokemon === p.name)
                      .map((s) => s.min),
                  )}
                  –
                  {Math.max(
                    ...e.slots
                      .filter((s) => s.pokemon === p.name)
                      .map((s) => s.max),
                  )}
                </small>
              </div>
            ))
          ) : (
            <p className="muted">No wild encounters recorded.</p>
          )}
          {data!.starters.includes(p.name) && (
            <p className="callout">Available as a starter.</p>
          )}
          {data!.statics
            .filter((s) => s.replacement.replace(" (egg)", "") === p.name)
            .map((s, i) => (
              <p className="muted" key={i}>
                Static / gift replacement for {s.original}. Location not
                recorded.
              </p>
            ))}
        </section>
        <section>
          <h3>Trainer appearances</h3>
          <div className="chips">
            {data!.trainers
              .filter((t) => t.team.some((m) => m.pokemon === p.name))
              .map((t) => (
                <span key={t.id}>
                  {link("trainer", String(t.id), t.name + " #" + t.id)}
                </span>
              ))}
          </div>
        </section>
      </>
    );
  }
  function detail(entity: Entity) {
    if (!data) return null;
    if (entity.kind === "move" || entity.kind === "ability") {
      return <ReferenceDetail entity={entity} data={data} link={link} />;
    }
    if (entity.kind === "pokemon") {
      const p = pokemonByName.get(normalize(entity.key));
      return p ? (
        pokemonDetail(p)
      ) : (
        <Empty>Details for {entity.key} are not recorded.</Empty>
      );
    }
    if (entity.kind === "item") {
      const i = data.items.find((i) => i.name === entity.key);
      if (!i) return <Empty>Item not recorded.</Empty>;
      const compatible = data.pokemon.filter((p) =>
        p.machines.includes(i.name),
      );
      return (
        <>
          <span className="eyebrow">{i.category}</span>
          <h2>{i.name}</h2>
          {i.move_name && (
            <div className="machine-move">
              <BookOpen />
              <div>
                <small>Teaches in this run</small>
                <strong>{moveLink(i.move_name)}</strong>
              </div>
            </div>
          )}
          <section>
            <h3>Recorded sources & appearances</h3>
            {itemSources(i)}
          </section>
          <p className="callout">
            Ground items, hidden items, key item placements, prices, and item
            effects are not recorded. Trainer-held items are shown as
            appearances, not acquisition sources.
          </p>
          {i.move_name && (
            <section>
              <h3>
                Compatible Pokémon{" "}
                <span className="count">{compatible.length}</span>
              </h3>
              <div className="chips">
                {compatible.map((p) => (
                  <span key={p.id}>{link("pokemon", p.name)}</span>
                ))}
              </div>
            </section>
          )}
        </>
      );
    }
    if (entity.kind === "trainer") {
      const t = data.trainers.find((t) => String(t.id) === entity.key);
      if (!t) return <Empty>Trainer not recorded.</Empty>;
      return (
        <>
          <span className="eyebrow">BATTLE #{t.id}</span>
          <h2>{t.name}</h2>
          <p className="callout">
            Battle location and trainer bag items are not recorded. Repeated
            names represent different battle IDs.
          </p>
          <section>
            <h3>
              Team <span className="count">{t.team.length}</span>
            </h3>
            {!t.team.length && (
              <p className="muted">
                No team members were parsed for this battle. Check the Run
                journal for import warnings.
              </p>
            )}
            {t.team.map((m, i) => (
              <article className="team-card" key={i}>
                <div className="line">
                  {link("pokemon", m.pokemon)}
                  <span className="level">Lv {m.level}</span>
                </div>
                <p>
                  {m.ability
                    ? link("ability", m.ability, m.ability)
                    : "Ability not recorded"}
                </p>
                {m.item && (
                  <div className="held">
                    Holding {link("item", m.item, m.item)}
                  </div>
                )}
                <div className="chips">
                  {m.moves.map((move, j) => (
                    <span key={j}>{moveLink(move)}</span>
                  ))}
                </div>
                {!m.moves.length && (
                  <p className="caption">
                    Moves not recorded for this trainer Pokémon.
                  </p>
                )}
              </article>
            ))}
          </section>
        </>
      );
    }
    const encounters = data.encounters.filter((e) => e.location === entity.key);
    const shops = data.shops.filter((s) => s.location === entity.key);
    const wildSpecies = new Set(
      encounters.flatMap((e) => e.slots.map((s) => s.pokemon)),
    );
    const held = data.pokemon.filter(
      (p) => wildSpecies.has(p.name) && p.held_items.length,
    );
    return (
      <>
        <span className="eyebrow">LOCATION</span>
        <h2>{entity.key}</h2>
        <p className="muted">
          {encounters.length} encounter tables · {shops.length} shops
        </p>
        <section>
          <h3>Wild Pokémon</h3>
          {!encounters.length && (
            <p className="muted">No wild encounter tables recorded.</p>
          )}
          {encounters.map((e) => (
            <details
              className="encounter"
              data-section="encounter"
              key={e.id}
              open
            >
              <summary>
                {e.method}
                <span>Table #{e.id}</span>
              </summary>
              <div className="caption">
                Table rate: {e.rate} · Slot probabilities not recorded
              </div>
              {e.slots.map((s, i) => (
                <div className="line" key={i}>
                  <span className="slot">{String(i + 1).padStart(2, "0")}</span>
                  {link("pokemon", s.pokemon)}
                  <span>
                    Lv {s.min}
                    {s.max !== s.min ? "–" + s.max : ""}
                  </span>
                </div>
              ))}
            </details>
          ))}
        </section>
        <section>
          <h3>Shops & items</h3>
          {shops.length ? (
            shops.map((s) => (
              <div className="shop" key={s.name}>
                <h4>{s.name}</h4>
                <div className="chips">
                  {s.items.map((i, n) => (
                    <span key={n}>{link("item", i, i)}</span>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <p className="muted">No shop inventory recorded.</p>
          )}
          <p className="caption">
            Shop grouping uses the town named in the shop label.
          </p>
        </section>
        <section>
          <h3>Items held by wild Pokémon here</h3>
          {held.length ? (
            held.map((p) => (
              <div className="source" key={p.id}>
                {link("pokemon", p.name)}
                <div className="chips">
                  {p.held_items.map((i, n) => (
                    <span key={n}>
                      {link("item", i.name, i.name)} · {i.frequency}
                    </span>
                  ))}
                </div>
              </div>
            ))
          ) : (
            <p className="muted">No wild held items recorded here.</p>
          )}
        </section>
        <section>
          <h3>Trainers & field items</h3>
          <p className="callout">
            Trainer-to-location links and ground / hidden item placements are
            not recorded in this log. Trainer teams are available in the
            Trainers tab. ROM extraction will fill these gaps after the PoC.
          </p>
        </section>
      </>
    );
  }
  /** The empty state of a catalog. Missing run data and filtered-out rows
   * read differently; only the latter offers a reset, through the same
   * Clear all action as the filter row. */
  const noMatches = (t: CatalogTab, noun: string, recorded: number) => {
    if (!recorded)
      return (
        <div className="empty no-data" role="status">
          <Compass size={28} />
          <p>No {noun} are recorded in this run's log.</p>
        </div>
      );
    const summary = filterSummary(filters[t]);
    return (
      <div className="empty no-matches" role="status">
        <Compass size={28} />
        <p>
          No {noun} match {summary.length === 1 ? "this filter" : "these filters"}
          {summary.length ? ":" : "."}
        </p>
        {summary.length > 0 && (
          <ul className="filter-summary">
            {summary.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {activeCount(filters[t]) > 0 && (
          <button
            className="clear-all"
            onClick={() => setFilters((f) => clearFilters(f, t))}
          >
            Clear all filters
          </button>
        )}
      </div>
    );
  };
  /** A catalog's own filter row: text, the tab's other controls, the result
   * count and Clear all. Never affected by global search. */
  const filterBar = (
    t: CatalogTab,
    label: string,
    placeholder: string,
    controls?: ReactNode,
    count?: ReactNode,
  ) => {
    const n = activeCount(filters[t]);
    const text = filters[t].text;
    return (
      <div className="filter-bar">
        <label className="filter-text">
          <ListFilter size={15} aria-hidden="true" />
          <input
            aria-label={label}
            placeholder={placeholder}
            value={text}
            onChange={(e) => updateFilter(t, { text: e.target.value })}
          />
          {text && (
            <button
              aria-label={"Clear " + label.toLowerCase() + " text"}
              title="Clear filter text"
              onClick={() => updateFilter(t, { text: "" })}
            >
              <X size={14} />
            </button>
          )}
        </label>
        {controls}
        {count !== undefined && <span className="filter-count">{count}</span>}
        {n > 0 && (
          <button
            className="clear-all"
            title="Clear text, type, stat bounds and every other filter on this tab. Sorting is kept."
            onClick={() => setFilters((f) => clearFilters(f, t))}
          >
            Clear all filters <b>{n}</b>
          </button>
        )}
      </div>
    );
  };
  const tabInfo: {
    id: Tab;
    label: string;
    icon: typeof Search;
    count?: number;
  }[] = [
    {
      id: "pokemon",
      label: "Pokémon",
      icon: ScanLine,
      count: data?.pokemon.length,
    },
    { id: "party", label: "Party", icon: Shield },
    {
      id: "locations",
      label: "Locations",
      icon: MapPin,
      count: allLocations.length,
    },
    {
      id: "items",
      label: "Items & machines",
      icon: Package,
      count: data?.items.length,
    },
    {
      id: "trainers",
      label: "Trainers",
      icon: Users,
      count: data?.trainers.length,
    },
    { id: "moves", label: "Moves", icon: BookOpen, count: moves.length },
    {
      id: "abilities",
      label: "Abilities",
      icon: SlidersHorizontal,
      count: abilities.length,
    },
    { id: "journal", label: "Run journal", icon: BookOpen },
  ];
  return (
    <SavedPokemonProvider
      key={savedRunKey(data)}
      data={data}
      open={(name) => open({ kind: "pokemon", key: name })}
      openParty={() => {
        setSearchMode(null);
        nav.navigate(() => ({ kind: "catalog", tab: "party" }));
      }}
    >
      <div
        className={
          "app" +
          (data && (tab === "pokemon" || tab === "moves") && !modalOpen
            ? " catalog-fill"
            : "")
        }
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void importFile(e.dataTransfer.files[0]);
        }}
      >
        <input
          ref={fileInput}
          type="file"
          accept=".log,.json"
          hidden
          onChange={(e) => {
            void importFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-symbol">
              <Compass size={25} />
            </div>
            <div>
              rando<span>ATLAS</span>
            </div>
          </div>
          <div className="workspace-label">YOUR FIELD GUIDE</div>
          <nav>
            {tabInfo.map((t) => (
              <button
                key={t.id}
                className={tab === t.id ? "active" : ""}
                aria-current={
                  tab === t.id && !modalOpen ? "page" : undefined
                }
                onClick={() => {
                  setSearchMode(null);
                  searchReturn.current = null;
                  nav.navigate(() => ({ kind: "catalog", tab: t.id }));
                }}
              >
                <t.icon size={19} />
                <span>{t.label}</span>
                {data && t.count !== undefined && <small>{t.count}</small>}
              </button>
            ))}
          </nav>
          {data && <SavedSidebar />}
          {data && (
            <OpponentScanner
              ref={scanner}
              key={savedRunKey(data)}
              pokemon={data.pokemon}
              notes={data.notes}
              open={open}
              follow={(name) =>
                nav.auto((here) => ({
                  kind: "detail",
                  tab: here.tab,
                  entity: { kind: "pokemon", key: name },
                }))
              }
            />
          )}
          <div className="sidebar-bottom">
            <div className="local-indicator">
              <i /> Offline workspace
            </div>
            <p>Your log stays on this device.</p>
            <button
              className="import-button"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={17} />
              {busy ? "Reading log…" : "Import log"}
            </button>
            {data && (
              <button
                className="export-button"
                onClick={() => void exportData()}
              >
                <Download size={15} />
                Export JSON
              </button>
            )}
            <div className="version">PROOF OF CONCEPT · 0.1</div>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="breadcrumb">
              Workspace <ChevronRight size={14} />
              <strong>
                {data ? "HeartGold / Randomized run" : "New adventure"}
              </strong>
            </div>
            <span className="offline-pill">LOCAL ONLY</span>
          </header>
          <main>
            <div hidden={modalOpen} className="page-top">
              <div className="page-heading">
                <div className="page-title">
                  <h1>{tabInfo.find((t) => t.id === tab)?.label}</h1>
                  <p>
                    {tab === "pokemon"
                      ? "Find the right Pokémon for this run."
                      : tab === "party"
                        ? "Your team's defensive gaps and the attack types it can hit with."
                        : tab === "locations"
                          ? "Explore encounters, shops, and wild held items."
                          : tab === "items"
                            ? "Every recorded item, with links to where it appears."
                            : tab === "trainers"
                              ? "Know the team behind each battle."
                              : tab === "moves"
                                ? "Every Gen IV move, linked to the Pokémon that learn it."
                                : tab === "abilities"
                                  ? "Explore battle effects and the Pokémon that have them."
                                  : "Your seed, special encounters, and import coverage."}
                  </p>
                </div>
                {data && (
                  <div className="run-badge">
                    <span className="run-dot" />
                    <div>
                      <strong>{data.game || "Imported run"}</strong>
                      <small>
                        ZX {data.version} · Seed {data.seed}
                      </small>
                    </div>
                  </div>
                )}
              </div>
              {(error || notice) && (
                <div
                  role={error ? "alert" : "status"}
                  className={error ? "banner error" : "banner"}
                >
                  {error || notice}
                  <button
                    aria-label="Dismiss message"
                    onClick={() => {
                      setError("");
                      setNotice("");
                    }}
                  >
                    <X size={17} />
                  </button>
                </div>
              )}
              {!data && (
                <div className="welcome">
                  <div className="welcome-icon">
                    <Compass size={52} />
                  </div>
                  <span className="eyebrow">
                    A DIFFERENT WORLD. A BETTER MAP.
                  </span>
                  <h2>
                    Your randomizer run,
                    <br />
                    all in one place.
                  </h2>
                  <p>
                    Drop your Pokémon Randomizer ZX log here to explore
                    <br />
                    stats, encounters, trainer teams, and item sources.
                  </p>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                  >
                    <Upload size={18} />
                    {busy ? "Reading your adventure…" : "Choose a log file"}
                  </button>
                  <small>HeartGold · ZX 4.6.1 · No ROM required</small>
                </div>
              )}
            </div>
            {overlay && !modalOpen && <div className="search-spacer" />}
            {data && (!modalOpen || overlay) && (
                    <div
                      ref={searchBox}
                      onBlur={(e) => {
                        if (searchOpen && !e.currentTarget.contains(e.relatedTarget))
                          closeSearch(false, overlay);
                      }}
                      className={
                        "search-wrap" + (overlay ? " search-overlay" : "")
                      }
                      role={overlay ? "search" : undefined}
                    >
                      <Search size={18} />
                      <input
                        ref={searchInput}
                        role="combobox"
                        aria-label="Search everything"
                        aria-autocomplete="list"
                        aria-expanded={searchOpen && !!lookup.trim()}
                        aria-controls={searchOpen && lookup.trim() ? "search-results" : undefined}
                        aria-activedescendant={
                          searchOpen && activeOption >= 0
                            ? "search-option-" + activeOption
                            : undefined
                        }
                        placeholder="Look up any Pokémon, location, item, trainer, move or ability…"
                        value={lookup}
                        onFocus={() => !overlay && setSearchMode("inline")}
                        onKeyDown={searchKey}
                        onChange={(e) => {
                          changeLookup(e.target.value);
                          if (!overlay) setSearchMode("inline");
                        }}
                      />
                      {lookup ? (
                        <button
                          aria-label="Clear search"
                          onClick={() => {
                            changeLookup("");
                            searchInput.current?.focus();
                          }}
                        >
                          <X size={17} />
                        </button>
                      ) : (
                        <kbd>Ctrl K</kbd>
                      )}
                      {overlay && (
                        <button
                          className="search-dismiss"
                          aria-label="Close search"
                          title="Close search (Esc)"
                          onClick={() => closeSearch()}
                        >
                          Esc
                        </button>
                      )}
                      {searchOpen && lookup.trim() && (
                        <div className="search-results" key={lookup}>
                          <div className="line">
                            <strong>Your run & Gen IV reference</strong>
                            <small className="search-keys" aria-hidden="true">
                              ↑↓ choose · Enter open · Esc close
                            </small>
                            <button
                              aria-label="Close search results"
                              onClick={() => closeSearch()}
                            >
                              <X size={16} />
                            </button>
                          </div>
                          <p className="sr-only" role="status">
                            {globalResults.length
                              ? globalResults
                                  .map((g) => `${g.entries.length} ${g.label}`)
                                  .join(", ")
                              : "No matches"}
                          </p>
                          <div
                            id="search-results"
                            role="listbox"
                            aria-label="Search results"
                          >
                            {searchGroups.map((group, gi) => (
                              <div
                                key={group.label}
                                role="group"
                                aria-labelledby={"search-group-" + gi}
                              >
                                <div
                                  className="eyebrow"
                                  id={"search-group-" + gi}
                                >
                                  {group.label}{" "}
                                  <span>{group.entries.length}</span>
                                </div>
                                {group.options.map(({ entry: e, index }) => (
                                  <div
                                    key={e.kind + e.key}
                                    id={"search-option-" + index}
                                    role="option"
                                    aria-selected={index === activeOption}
                                    className={
                                      "search-option" +
                                      (index === activeOption ? " active" : "")
                                    }
                                    onMouseDown={(ev) => ev.preventDefault()}
                                    onMouseMove={() =>
                                      index !== activeOption &&
                                      setActiveOption(index)
                                    }
                                    onClick={() =>
                                      open({ kind: e.kind, key: e.key })
                                    }
                                  >
                                    {e.label}
                                    <ChevronRight size={14} />
                                  </div>
                                ))}
                                {group.toggle >= 0 && (
                                  <div
                                    id={"search-option-" + group.toggle}
                                    role="option"
                                    aria-selected={group.toggle === activeOption}
                                    className={
                                      "search-option search-more" +
                                      (group.toggle === activeOption
                                        ? " active"
                                        : "")
                                    }
                                    onMouseDown={(ev) => ev.preventDefault()}
                                    onClick={() => toggleGroup(group.label)}
                                  >
                                    {group.all
                                      ? "Show fewer " + group.label.split(" ·")[0]
                                      : `View all ${group.entries.length} ${group.label.split(" ·")[0]}`}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                          {!globalResults.length && (
                            <p className="muted">
                              No name matches. To find Pokémon by ability or
                              learned move, use the Pokémon filter.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
            )}
            {(selected || comparing) && (
              <div className="detail-page">
                <aside
                  className={"drawer " + (comparing ? "wide" : "")}
                  role="region"

                  aria-label={comparing ? "Compare Pokémon" : "Details"}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="drawer-toolbar">
                    <div className="drawer-steps">
                      <button
                        disabled={!nav.canBack}
                        title="Back (Alt+Left)"
                        onClick={nav.back}
                      >
                        <ChevronLeft size={17} />
                        Back
                      </button>
                      <button
                        disabled={!nav.canForward}
                        title="Forward (Alt+Right)"
                        onClick={nav.forward}
                      >
                        Forward
                        <ChevronRight size={17} />
                      </button>
                    </div>
                    <span>
                      {comparing ? "COMPARISON" : selected?.kind.toUpperCase()}
                    </span>
                    <button
                      aria-label="Close details"
                      title={
                        "Close (Esc) · back to " +
                        tabInfo.find((t) => t.id === tab)?.label
                      }
                      onClick={closeDetail}
                    >
                      <X size={20} />
                    </button>
                  </div>
                  <div className="drawer-content" key={nav.entry.id}>
                    {selected && detail(selected)}
                    {comparing && (
                      <>
                        <span className="eyebrow">SIDE BY SIDE</span>
                        <h2>Build your shortlist.</h2>
                        <div className="comparison">
                          {comparing
                            .flatMap((id) => {
                              const p = data?.pokemon.find((p) => p.id === id);
                              return p ? [p] : [];
                            })
                            .map((p) => (
                              <div key={p.id}>
                                <h3>{link("pokemon", p.name)}</h3>
                                <div className="badges">
                                  {p.types.map((t) => (
                                    <TypeBadge key={t} name={t} />
                                  ))}
                                </div>
                                {p.stats.map((v, i) => (
                                  <div className="line" key={i}>
                                    <span>{statNames[i]}</span>
                                    <strong>{v}</strong>
                                  </div>
                                ))}
                                <div className="line">
                                  <span>Total</span>
                                  <strong>{total(p)}</strong>
                                </div>
                                <div className="chips">
                                  {p.abilities.map((a, i) => (
                                    <span key={i}>{link("ability", a, a)}</span>
                                  ))}
                                </div>
                                <small>
                                  {p.moves.length} level-up / egg moves
                                  <br />
                                  {p.machines.length} compatible TMs/HMs
                                </small>
                              </div>
                            ))}
                        </div>
                      </>
                    )}
                  </div>
                </aside>
              </div>
            )}
            {data && (
              <div hidden={modalOpen} className="catalog">
                  {tab === "pokemon" && (
                    <>
                      <section className="filters" aria-label="Pokémon filters">
                        {filterBar(
                          "pokemon",
                          "Filter Pokémon",
                          "Name, ability, move or TM…",
                          <>
                            <select
                              aria-label="Type filter"
                              value={pf.type}
                              onChange={(e) =>
                                updateFilter("pokemon", { type: e.target.value })
                              }
                            >
                              <option value="">All types</option>
                              {types.map((t) => (
                                <option key={t} value={t}>
                                  {title(t)}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Move source"
                              title="Match the filter text against moves learned this way. Tutor compatibility is not recorded."
                              value={pf.source}
                              onChange={(e) =>
                                updateFilter("pokemon", {
                                  source: e.target.value as MoveSource,
                                })
                              }
                            >
                              {moveSources.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                            <button
                              className="filter-toggle"
                              aria-expanded={statsOpen}
                              aria-controls="stat-filters"
                              onClick={() => setStatsOpen((o) => !o)}
                            >
                              <SlidersHorizontal size={15} />
                              Stat filters
                              {activeBounds(bounds) > 0 && (
                                <b>{activeBounds(bounds)} active</b>
                              )}
                              {statsOpen ? (
                                <ChevronUp size={15} />
                              ) : (
                                <ChevronDown size={15} />
                              )}
                            </button>
                          </>,
                        )}
                        {pf.source && (
                          <p className="caption filter-note">
                            {pf.text.trim()
                              ? "The filter text matches only " +
                                moveSources
                                  .find((s) => s.id === pf.source)
                                  ?.label.replace("Level-up", "level-up") +
                                " moves."
                              : "Type a move name to match it by this source."}{" "}
                            Tutor compatibility is not recorded in the log.
                          </p>
                        )}
                        <div
                          id="stat-filters"
                          className="stat-panel"
                          hidden={!statsOpen}
                        >
                        <div className="stat-filters">
                          {[...statNames, "Total"].map((s, i) => (
                            <label key={s}>
                              <span>{s}</span>
                              <div>
                                <input
                                  type="number"
                                  min="0"
                                  aria-label={s + " minimum"}
                                  placeholder="Min"
                                  value={bounds[i][0]}
                                  onChange={(e) =>
                                    setBounds((b) =>
                                      b.map((v, n) =>
                                        n === i ? [e.target.value, v[1]] : v,
                                      ),
                                    )
                                  }
                                />
                                <span>–</span>
                                <input
                                  type="number"
                                  min="0"
                                  aria-label={s + " maximum"}
                                  placeholder="Max"
                                  value={bounds[i][1]}
                                  onChange={(e) =>
                                    setBounds((b) =>
                                      b.map((v, n) =>
                                        n === i ? [v[0], e.target.value] : v,
                                      ),
                                    )
                                  }
                                />
                              </div>
                            </label>
                          ))}
                        </div>
                        <button
                          className="subtle"
                          disabled={!activeBounds(bounds)}
                          onClick={() => setBounds(() => emptyBounds())}
                        >
                          Reset stat bounds
                        </button>
                        </div>
                      </section>
                      <div className="sort-bar">
                        <span>
                          <ArrowUpDown size={15} />
                          Sort by
                        </span>
                        {sorting.map((s, i) => (
                          <div className="sort-chip" key={s.id}>
                            <b>{i + 1}</b>
                            <select
                              aria-label={"Sort priority " + (i + 1)}
                              value={s.id}
                              onChange={(e) =>
                                setSorting((old) =>
                                  old.map((v, n) =>
                                    n === i ? { ...v, id: e.target.value } : v,
                                  ),
                                )
                              }
                            >
                              {["id", "name", ...statIds, "total"]
                                .filter(
                                  (id) =>
                                    id === s.id ||
                                    !sorting.some((x) => x.id === id),
                                )
                                .map((id) => (
                                  <option key={id} value={id}>
                                    {id === "id"
                                      ? "Number"
                                      : id === "name"
                                        ? "Name"
                                        : id === "total"
                                          ? "Total"
                                          : statNames[statIds.indexOf(id)]}
                                  </option>
                                ))}
                            </select>
                            <button
                              aria-label={"Toggle sort direction " + (i + 1)}
                              onClick={() =>
                                setSorting((old) =>
                                  old.map((v, n) =>
                                    n === i ? { ...v, desc: !v.desc } : v,
                                  ),
                                )
                              }
                            >
                              {s.desc ? (
                                <ArrowDown size={14} />
                              ) : (
                                <ArrowUp size={14} />
                              )}
                            </button>
                            {i > 0 && (
                              <button
                                aria-label={
                                  "Move priority " + (i + 1) + " earlier"
                                }
                                onClick={() =>
                                  setSorting((old) => {
                                    const next = [...old];
                                    [next[i - 1], next[i]] = [
                                      next[i],
                                      next[i - 1],
                                    ];
                                    return next;
                                  })
                                }
                              >
                                <ChevronLeft size={14} />
                              </button>
                            )}
                            <button
                              aria-label={"Remove sort " + (i + 1)}
                              onClick={() =>
                                setSorting((old) =>
                                  old.filter((_, n) => i !== n),
                                )
                              }
                            >
                              <X size={13} />
                            </button>
                          </div>
                        ))}
                        {sorting.length < 9 && (
                          <button
                            className="subtle"
                            onClick={() => {
                              const id = [
                                "hp",
                                "attack",
                                "defense",
                                "spatt",
                                "spdef",
                                "speed",
                                "total",
                                "name",
                                "id",
                              ].find(
                                (id) => !sorting.some((s) => s.id === id),
                              )!;
                              setSorting([...sorting, { id, desc: true }]);
                            }}
                          >
                            <Plus size={14} />
                            Add sort
                          </button>
                        )}
                        <small>Shift-click columns to add a priority</small>
                      </div>
                      <div
                        className={"table-card" + (compact ? " compact" : "")}
                      >
                        <div className="table-heading">
                          <strong role="status">
                            {filtered.length}
                            <span> of {data.pokemon.length} Pokémon</span>
                          </strong>
                          <span>
                            Randomized base stats
                            <button
                              className="density-toggle"
                              aria-pressed={compact}
                              title="Show more rows at once"
                              onClick={() => {
                                const next = !compact;
                                setCompact(next);
                                try {
                                  localStorage.setItem(
                                    "atlas-density",
                                    next ? "compact" : "comfortable",
                                  );
                                } catch {
                                  /* The preference is optional. */
                                }
                              }}
                            >
                              <Rows3 size={14} />
                              Compact rows
                            </button>
                          </span>
                        </div>
                        <div className="table-scroll" data-scroll-key="pokemon-table">
                          <table>
                            <thead>
                              {table.getHeaderGroups().map((g) => (
                                <tr key={g.id}>
                                  {g.headers.map((h) => (
                                    <th
                                      key={h.id}
                                      aria-sort={
                                        h.column.getIsSorted()
                                          ? h.column.getIsSorted() === "asc"
                                            ? "ascending"
                                            : "descending"
                                          : "none"
                                      }
                                    >
                                      {h.column.getCanSort() ? (
                                        <button
                                          onClick={h.column.getToggleSortingHandler()}
                                        >
                                          {flexRender(
                                            h.column.columnDef.header,
                                            h.getContext(),
                                          )}
                                          {h.column.getIsSorted() && (
                                            <span className="sort-indicator">
                                              {h.column.getIsSorted() === "desc"
                                                ? "↓"
                                                : "↑"}
                                              {h.column.getSortIndex() + 1}
                                            </span>
                                          )}
                                        </button>
                                      ) : (
                                        flexRender(
                                          h.column.columnDef.header,
                                          h.getContext(),
                                        )
                                      )}
                                    </th>
                                  ))}
                                </tr>
                              ))}
                            </thead>
                            {tableBody}
                          </table>
                          {!filtered.length && (
                            noMatches("pokemon", "Pokémon", data.pokemon.length)
                          )}
                        </div>
                      </div>
                      {compare.length > 0 && (
                        <div
                          className="compare-bar"
                          role="region"
                          aria-label="Comparison selection"
                        >
                          <span className="compare-count">
                            <Check size={16} />
                            {compare.length} of 4 selected
                          </span>
                          <ol className="compare-chips">
                            {compare.map((id) => {
                              const p = pokemonById.get(id);
                              const name = p ? title(p.name) : "#" + id;
                              return (
                                <li key={id} data-pokemon={p?.name}>
                                  <span>{name}</span>
                                  <button
                                    aria-label={`Remove ${name} from comparison`}
                                    title="Remove from comparison"
                                    onClick={() => {
                                      setCompareBlocked("");
                                      setCompare((c) =>
                                        c.filter((i) => i !== id),
                                      );
                                    }}
                                  >
                                    <X size={13} />
                                  </button>
                                </li>
                              );
                            })}
                          </ol>
                          <small
                            id="compare-limit"
                            className="compare-limit"
                            role="status"
                          >
                            {compare.length >= 4
                              ? (compareBlocked
                                  ? compareBlocked + " was not added. "
                                  : "Limit reached. ") +
                                "Remove one to add another."
                              : ""}
                          </small>
                          <button
                            className="compare-go"
                            onClick={() => {
                              nav.navigate((here) => ({
                                kind: "compare",
                                tab: here.tab,
                                ids: [...compare],
                              }));
                            }}
                          >
                            Compare Pokémon <ChevronRight size={16} />
                          </button>
                          <button
                            className="subtle"
                            onClick={() => {
                              setCompareBlocked("");
                              setCompare([]);
                            }}
                          >
                            Clear all
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {tab === "locations" && (
                    <>
                    {filterBar(
                      "locations",
                      "Filter locations",
                      "Filter locations by name…",
                      undefined,
                      `${locationsShown.length} of ${allLocations.length} locations`,
                    )}
                    {!locationsShown.length && (
                      noMatches("locations", "locations", allLocations.length)
                    )}
                    <div className="card-grid">
                      {locationsShown.map((l) => (
                          <button
                            className="entity-card"
                            key={l}
                            onClick={() => open({ kind: "location", key: l })}
                          >
                            <MapPin size={22} />
                            <h3>{l}</h3>
                            <p>
                              {
                                new Set(
                                  data.encounters
                                    .filter((e) => e.location === l)
                                    .flatMap((e) =>
                                      e.slots.map((s) => s.pokemon),
                                    ),
                                ).size
                              }{" "}
                              Pokémon ·{" "}
                              {
                                data.encounters.filter((e) => e.location === l)
                                  .length
                              }{" "}
                              encounter tables
                            </p>
                            <small>
                              {
                                data.shops.filter((s) => s.location === l)
                                  .length
                              }{" "}
                              shops <ChevronRight size={16} />
                            </small>
                          </button>
                        ))}
                    </div>
                    </>
                  )}
                  {tab === "items" && (
                    <>
                      {filterBar(
                        "items",
                        "Filter items",
                        "Filter items by name or taught move…",
                        <select
                          aria-label="Item category"
                          value={filters.items.category}
                          onChange={(e) =>
                            updateFilter("items", { category: e.target.value })
                          }
                        >
                          <option value="">All item categories</option>
                          {[...new Set(data.items.map((i) => i.category))].map(
                            (c) => (
                              <option key={c}>{c}</option>
                            ),
                          )}
                        </select>,
                        `${itemsShown.length} of ${data.items.length} recorded items`,
                      )}
                      <p className="caption">
                        All item kinds are accepted. Items without reliable
                        category data are grouped under Other item; unrecorded
                        key items cannot be listed from this log alone.
                      </p>
                      <div className="card-grid">
                        {!itemsShown.length && (
                          noMatches("items", "items", data.items.length)
                        )}
                        {itemsShown.map((i) => (
                            <button
                              className="entity-card item-card"
                              key={i.name}
                              onClick={() =>
                                open({ kind: "item", key: i.name })
                              }
                            >
                              <span className="item-category">
                                {i.category}
                              </span>
                              <h3>{i.name}</h3>
                              <p>{i.move_name ?? "View recorded sources"}</p>
                              <small>
                                {i.sources.length} sources / appearances
                                <ChevronRight size={16} />
                              </small>
                            </button>
                          ))}
                      </div>
                    </>
                  )}
                  {tab === "trainers" && (
                    <>
                      {filterBar(
                        "trainers",
                        "Filter trainers",
                        "Filter by trainer name or battle #…",
                        undefined,
                        `${trainersShown.length} of ${data.trainers.length} battles`,
                      )}
                      <p className="callout">
                        <Info size={16} /> Locations are not recorded. Battle
                        IDs distinguish rematches and repeated names.
                      </p>
                      <div className="card-grid">
                        {!trainersShown.length && (
                          noMatches("trainers", "trainer battles", data.trainers.length)
                        )}
                        {trainersShown.map((t) => (
                            <button
                              className="entity-card"
                              key={t.id}
                              onClick={() =>
                                open({ kind: "trainer", key: String(t.id) })
                              }
                            >
                              <span className="eyebrow">BATTLE #{t.id}</span>
                              <h3>{t.name}</h3>
                              <p>
                                {t.team
                                  .map((m) => title(m.pokemon))
                                  .join(" · ")}
                              </p>
                              <small>
                                {t.team.length ? (
                                  <>
                                    {t.team.length} Pokémon · Lv{" "}
                                    {Math.min(...t.team.map((m) => m.level))}–
                                    {Math.max(...t.team.map((m) => m.level))}
                                  </>
                                ) : (
                                  "Team not recorded"
                                )}
                                <ChevronRight size={16} />
                              </small>
                            </button>
                          ))}
                      </div>
                    </>
                  )}
                  {(tab === "moves" || tab === "abilities") && (
                    <ReferenceBrowser
                      key={tab}
                      kind={tab === "moves" ? "move" : "ability"}
                      filters={filters[tab]}
                      onChange={(patch) => updateFilter(tab, patch)}
                      empty={(total) =>
                        noMatches(
                          tab,
                          tab === "moves" ? "moves" : "abilities",
                          total,
                        )
                      }
                      toolbar={(count, controls) =>
                        filterBar(
                          tab,
                          tab === "moves" ? "Filter moves" : "Filter abilities",
                          tab === "moves"
                            ? "Filter moves by name or effect…"
                            : "Filter abilities by name or effect…",
                          controls,
                          count,
                        )
                      }
                      data={data}
                      link={link}
                    />
                  )}
                  {tab === "party" && <PartyPage data={data} link={link} />}
                  {tab === "journal" && (
                    <div className="journal">
                      <section>
                        <h3>Import report</h3>
                        <p className="muted filename">{fileName}</p>
                        <div className="summary-grid">
                          <div>
                            <strong>{data.pokemon.length}</strong>
                            <span>Pokémon & forms</span>
                          </div>
                          <div>
                            <strong>{data.encounters.length}</strong>
                            <span>Encounter tables</span>
                          </div>
                          <div>
                            <strong>{data.warnings.length}</strong>
                            <span>Parse warnings</span>
                          </div>
                          <div>
                            <strong>{data.unparsed.length}</strong>
                            <span>Unparsed sections</span>
                          </div>
                        </div>
                        <p className="callout">
                          Not recorded: field item placements, trainer
                          locations, trainer bag items, full item descriptions,
                          and exact encounter-slot probabilities.
                        </p>
                        {data.warnings.map((w, i) => (
                          <div className="warning" key={i}>
                            <strong>
                              Line {w.line} · {w.section}
                            </strong>
                            <p>{w.message}</p>
                          </div>
                        ))}
                        {data.unparsed.map((s, i) => (
                          <details key={i} data-section="unparsed">
                            <summary>
                              {s.name || "Unsectioned text"} · {s.lines.length}{" "}
                              lines preserved
                            </summary>
                            <pre>{s.lines.join("\n")}</pre>
                          </details>
                        ))}
                      </section>
                      <section>
                        <h3>Starters</h3>
                        <div className="chips">
                          {data.starters.map((s) => (
                            <span key={s}>{link("pokemon", s)}</span>
                          ))}
                        </div>
                      </section>
                      <section>
                        <h3>Rule changes & notes</h3>
                        {data.notes.map((s, i) => (
                          <p className="muted" key={i}>
                            {s}
                          </p>
                        ))}
                      </section>
                      <section>
                        <h3>Static & gift replacements</h3>
                        <div className="replacement-grid">
                          {data.statics.map((s, i) => (
                            <div className="line" key={i}>
                              <span>{title(s.original)}</span>
                              <span>→</span>
                              {link(
                                "pokemon",
                                s.replacement.replace(" (egg)", ""),
                                title(s.replacement),
                              )}
                            </div>
                          ))}
                        </div>
                      </section>
                      <section>
                        <h3>In-game trades</h3>
                        {data.trades.map((s, i) => (
                          <p className="muted" key={i}>
                            {s}
                          </p>
                        ))}
                      </section>
                      <section>
                        <h3>Move tutor replacements</h3>
                        <div className="replacement-grid">
                          {data.tutors.map((s, i) => (
                            <div className="line" key={i}>
                              <span>{moveLink(s.original)}</span>
                              <span>→</span>
                              <strong>{moveLink(s.replacement)}</strong>
                            </div>
                          ))}
                        </div>
                      </section>
                      <section>
                        <h3>Evolution changes</h3>
                        {data.evolutions.map((s, i) => (
                          <p className="muted" key={i}>
                            {s}
                          </p>
                        ))}
                      </section>
                      <section>
                        <h3>Settings string</h3>
                        <code className="settings-string">{data.settings}</code>
                      </section>
                    </div>
                  )}
                  <footer>
                    <span>
                      <Check size={13} /> Imported locally · ZX {data.version}
                    </span>
                    <span>Stats and moves reflect this randomized run.</span>
                  </footer>
              </div>
            )}
          </main>
        </div>
      </div>
    </SavedPokemonProvider>
  );
}
