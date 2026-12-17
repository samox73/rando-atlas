import { OpponentScanner } from "./OpponentScanner";
import {
  SavedPokemonProvider,
  SavedSidebar,
  SaveActions,
  savedRunKey,
} from "./SavedPokemon";
import { EvolutionFamily } from "./EvolutionFamily";
import { PartyPage } from "./Party";
import { useState, useRef, useEffect, useMemo, type ReactNode } from "react";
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
} from "lucide-react";
import {
  type Dataset,
  type Pokemon,
  type Item,
  type Entity,
  type Bounds,
  statNames,
  total,
  matches,
  normalize,
  filterPokemon,
  locations,
} from "./model";
import { datasetSchema } from "./schema";
import { PokemonSprite } from "./PokemonSprite";
import { TypeEffectiveness } from "./TypeEffectiveness";
import { runTypeChart } from "./type-effectiveness";
import { ReferenceDetail } from "./ReferenceDetail";
import { ReferenceBrowser } from "./ReferenceBrowser";
import { moves, abilities, getMove } from "./reference";

type Tab =
  | "pokemon"
  | "party"
  | "locations"
  | "items"
  | "trainers"
  | "journal"
  | "moves"
  | "abilities";
const emptyBounds = (): Bounds => Array.from({ length: 7 }, () => ["", ""]);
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
  const [tab, setTab] = useState<Tab>("pokemon");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [bounds, setBounds] = useState<Bounds>(emptyBounds);
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [sorting, setSorting] = useState<SortingState>([
    { id: "spatt", desc: true },
    { id: "speed", desc: true },
  ]);
  const [history, setHistory] = useState<Entity[]>([]);
  const [compare, setCompare] = useState<number[]>([]);
  const [comparing, setComparing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const scanner = useRef<{ stop: () => void }>(null);
  const importLock = useRef(false);
  const selected = history.at(-1);
  const modalOpen = Boolean(selected || comparing);
  const typeRules = useMemo(() => runTypeChart(data?.notes ?? []), [data]);
  const open = (entity: Entity) => {
    scanner.current?.stop();
    setHistory((h) => [...h, entity]);
    setSearchOpen(false);
    setComparing(false);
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
      setHistory([]);
      setCompare([]);
      setQuery("");
      setBounds(emptyBounds());
      setType("");
      setCategory("");
      setTab("pokemon");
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
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        searchInput.current?.focus();
      }
      if (e.key === "Escape") {
        scanner.current?.stop();
        setHistory([]);
        setComparing(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const allLocations = useMemo(() => (data ? locations(data) : []), [data]);
  const filtered = useMemo(
    () => filterPokemon(data?.pokemon ?? [], query, type, bounds),
    [data, query, type, bounds],
  );
  const pokemonByName = useMemo(
    () => new Map(data?.pokemon.map((p) => [normalize(p.name), p])),
    [data],
  );
  const toggleCompare = (id: number) =>
    setCompare((c) =>
      c.includes(id)
        ? c.filter((i) => i !== id)
        : c.length < 4
          ? [...c, id]
          : c,
    );
  const statIds = ["hp", "attack", "defense", "spatt", "spdef", "speed"];
  const columns = useMemo<ColumnDef<Pokemon>[]>(
    () => [
      {
        id: "compare",
        header: "",
        enableSorting: false,
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={"Compare " + row.original.name}
            checked={compare.includes(row.original.id)}
            disabled={compare.length >= 4 && !compare.includes(row.original.id)}
            onChange={() => toggleCompare(row.original.id)}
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
          <button
            data-pokemon={row.original.name}
            className="pokemon-name"
            onClick={() => open({ kind: "pokemon", key: row.original.name })}
          >
            <PokemonSprite pokemon={row.original} />
            {title(row.original.name)}
          </button>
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
    [compare],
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
  const globalResults = useMemo(() => {
    if (!data || !query.trim()) return [];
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
          .filter((i) => matches(i.name + " " + (i.move_name ?? ""), query))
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
          .filter((m) => matches(m.name, query) || getMove(query)?.id === m.id)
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
    ];
  }, [data, query, allLocations]);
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
          <p className="caption">INI = Speed · SpDef = Special Defense</p>
        </section>
        <TypeEffectiveness types={p.types} rules={typeRules} />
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
            <details className="encounter" key={e.id} open>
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
    >
      <div
        className="app"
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
                onClick={() => {
                  scanner.current?.stop();
                  setHistory([]);
                  setComparing(false);
                  setTab(t.id);
                  setSearchOpen(false);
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
              open={(name) => {
                setHistory((history) =>
                  history.at(-1)?.kind === "pokemon" &&
                  history.at(-1)?.key === name
                    ? history
                    : [{ kind: "pokemon", key: name }],
                );
                setComparing(false);
              }}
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
            {(selected || comparing) && (
              <div className="detail-page">
                <aside
                  className={"drawer " + (comparing ? "wide" : "")}
                  role="region"

                  aria-label={comparing ? "Compare Pokémon" : "Details"}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="drawer-toolbar">
                    <button
                      disabled={history.length < 2}
                      onClick={() => {
                        scanner.current?.stop();
                        setHistory((h) => h.slice(0, -1));
                      }}
                    >
                      <ChevronLeft size={17} />
                      Back
                    </button>
                    <span>
                      {comparing ? "COMPARISON" : selected?.kind.toUpperCase()}
                    </span>
                    <button
                      autoFocus
                      aria-label="Close details"
                      onClick={() => {
                        scanner.current?.stop();
                        setHistory([]);
                        setComparing(false);
                      }}
                    >
                      <X size={20} />
                    </button>
                  </div>
                  <div
                    className="drawer-content"
                    key={selected?.kind + ":" + selected?.key}
                  >
                    {selected && detail(selected)}
                    {comparing && (
                      <>
                        <span className="eyebrow">SIDE BY SIDE</span>
                        <h2>Build your shortlist.</h2>
                        <div className="comparison">
                          {data?.pokemon
                            .filter((p) => compare.includes(p.id))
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
            <div hidden={modalOpen}>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">RANDOMIZER COMPANION</div>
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
              {!data ? (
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
              ) : (
                <>
                  <div className="search-wrap">
                    <Search size={20} />
                    <input
                      ref={searchInput}
                      aria-label="Search everything"
                      placeholder="Search Pokémon, moves, abilities, items, or locations…"
                      value={query}
                      onFocus={() => setSearchOpen(true)}
                      onChange={(e) => {
                        setQuery(e.target.value);
                        setSearchOpen(true);
                      }}
                    />
                    {query ? (
                      <button
                        aria-label="Clear search"
                        onClick={() => setQuery("")}
                      >
                        <X size={17} />
                      </button>
                    ) : (
                      <kbd>Ctrl K</kbd>
                    )}
                    {searchOpen && query.trim() && (
                      <div className="search-results">
                        <div className="line">
                          <strong>Your run & Gen IV reference</strong>
                          <button
                            aria-label="Close search results"
                            onClick={() => setSearchOpen(false)}
                          >
                            <X size={16} />
                          </button>
                        </div>
                        {globalResults.map((group) => (
                          <div key={group.label}>
                            <div className="eyebrow">
                              {group.label} <span>{group.entries.length}</span>
                            </div>
                            {group.entries.slice(0, 5).map((e) => (
                              <button
                                key={e.kind + e.key}
                                onClick={() => open(e)}
                              >
                                {e.label}
                                <ChevronRight size={14} />
                              </button>
                            ))}
                          </div>
                        ))}
                        {globalResults.every((g) => !g.entries.length) && (
                          <p className="muted">
                            No name matches. The Pokémon table also searches
                            abilities and learned moves.
                          </p>
                        )}
                        <button
                          className="search-close"
                          onClick={() => setSearchOpen(false)}
                        >
                          Show filtered{" "}
                          {tabInfo
                            .find((t) => t.id === tab)
                            ?.label.toLowerCase()}
                        </button>
                      </div>
                    )}
                  </div>
                  {tab === "pokemon" && (
                    <>
                      <section className="filters">
                        <div className="filter-header">
                          <span>
                            <SlidersHorizontal size={16} />
                            Base stat filters
                          </span>
                          <div>
                            <select
                              aria-label="Type filter"
                              value={type}
                              onChange={(e) => setType(e.target.value)}
                            >
                              <option value="">All types</option>
                              {types.map((t) => (
                                <option key={t} value={t}>
                                  {title(t)}
                                </option>
                              ))}
                            </select>
                            <button
                              className="subtle"
                              onClick={() => {
                                setBounds(emptyBounds());
                                setType("");
                              }}
                            >
                              Reset filters
                            </button>
                          </div>
                        </div>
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
                      <div className="table-card">
                        <div className="table-heading">
                          <strong>
                            {filtered.length}
                            <span> of {data.pokemon.length} Pokémon</span>
                          </strong>
                          <span>
                            Randomized base stats <i /> INI = Speed
                          </span>
                        </div>
                        <div className="table-scroll">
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
                            <tbody>
                              {table.getRowModel().rows.map((r) => (
                                <tr
                                  key={r.id}
                                  className={
                                    compare.includes(r.original.id)
                                      ? "selected-row"
                                      : ""
                                  }
                                >
                                  {r.getVisibleCells().map((c) => (
                                    <td key={c.id}>
                                      {flexRender(
                                        c.column.columnDef.cell,
                                        c.getContext(),
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {!filtered.length && (
                            <Empty>
                              No Pokémon match these filters. Try a wider stat
                              range.
                            </Empty>
                          )}
                        </div>
                      </div>
                      {compare.length > 0 && (
                        <div className="compare-bar">
                          <span>
                            <Check size={16} />
                            {compare.length} selected · up to 4
                          </span>
                          <button
                            onClick={() => {
                              scanner.current?.stop();
                              setComparing(true);
                              setHistory([]);
                            }}
                          >
                            Compare Pokémon <ChevronRight size={16} />
                          </button>
                          <button
                            className="subtle"
                            onClick={() => setCompare([])}
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  {tab === "locations" && (
                    <div className="card-grid">
                      {allLocations
                        .filter((l) => matches(l, query))
                        .map((l) => (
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
                  )}
                  {tab === "items" && (
                    <>
                      <div className="list-toolbar">
                        <span>
                          {
                            data.items.filter(
                              (i) =>
                                matches(
                                  i.name + " " + (i.move_name ?? ""),
                                  query,
                                ) &&
                                (!category || i.category === category),
                            ).length
                          }{" "}
                          recorded items
                        </span>
                        <select
                          aria-label="Item category"
                          value={category}
                          onChange={(e) => setCategory(e.target.value)}
                        >
                          <option value="">All item categories</option>
                          {[...new Set(data.items.map((i) => i.category))].map(
                            (c) => (
                              <option key={c}>{c}</option>
                            ),
                          )}
                        </select>
                      </div>
                      <p className="caption">
                        All item kinds are accepted. Items without reliable
                        category data are grouped under Other item; unrecorded
                        key items cannot be listed from this log alone.
                      </p>
                      <div className="card-grid">
                        {data.items
                          .filter(
                            (i) =>
                              matches(
                                i.name + " " + (i.move_name ?? ""),
                                query,
                              ) &&
                              (!category || i.category === category),
                          )
                          .map((i) => (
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
                      <p className="callout">
                        <Info size={16} /> Locations are not recorded. Battle
                        IDs distinguish rematches and repeated names.
                      </p>
                      <div className="card-grid">
                        {data.trainers
                          .filter((t) => matches(t.name + " #" + t.id, query))
                          .map((t) => (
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
                      query={query}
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
                          <details key={i}>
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
                </>
              )}
            </div>
          </main>
        </div>
      </div>
    </SavedPokemonProvider>
  );
}
