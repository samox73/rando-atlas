import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { Shield, Star } from "lucide-react";
import type { Dataset, Pokemon } from "./model";
import type { PartyState, SyncEvent } from "./party-sync";
import { PokemonSprite } from "./PokemonSprite";
type Saved = {
  favorites: string[];
  party: string[];
  /** Four move slots per Pokémon, kept when it leaves the party. */
  moves: Record<string, string[]>;
  /** Whether emulator readings may replace the party. False once the party
   * or its moves are edited by hand, until sync is resumed. */
  live: boolean;
  /** The hand-edited party the last resume replaced, for Restore. */
  backup?: PartyState & { at: number };
};
/** The latest emulator reading, kept while the Party page is closed. */
export type SyncInfo = {
  lastRead?: Extract<SyncEvent, { kind: "read" }>;
  status?: string;
  failed?: boolean;
};
type State = Saved & {
  toggle: (kind: "favorites" | "party", name: string) => void;
  setMoves: (name: string, moves: string[]) => void;
  /** Applies a live reading; does nothing while hand edits are kept. */
  applyReading: (state: PartyState) => void;
  /** Replaces hand edits with a reading, keeping them for restore. */
  resume: (state: PartyState) => void;
  /** Brings back the hand-edited party the last resume replaced. */
  restore: () => void;
  /** Changes on every hand edit, resume and restore. */
  revision: () => number;
  sync: SyncInfo;
  setSync: Dispatch<SetStateAction<SyncInfo>>;
  pokemon: Pokemon[];
  notes: string[];
  open: (name: string) => void;
};
const pretty = (name: string) =>
  name.toLowerCase().replace(/(^|[ /-])\S/g, (c) => c.toUpperCase());
const Context = createContext<State | null>(null);
export const useSaved = () => useContext(Context)!;
const moveSlots = (list: unknown) =>
  Array.from({ length: 4 }, (_, i) =>
    Array.isArray(list) && typeof list[i] === "string" ? list[i] : "",
  );
export const savedRunKey = (data: Dataset | null) =>
  "atlas-saved-v1:" +
  JSON.stringify([data?.game ?? "", data?.seed ?? "", data?.settings ?? ""]);
export function SavedPokemonProvider({
  data,
  open,
  openParty,
  children,
}: {
  data: Dataset | null;
  open: (name: string) => void;
  /** Shows the Party page, where members can be removed. */
  openParty: () => void;
  children: ReactNode;
}) {
  const storageKey = savedRunKey(data);
  const [saved, setSaved] = useState<Saved>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      const clean = (v: unknown) =>
        Array.isArray(v)
          ? [...new Set(v.filter((n): n is string => typeof n === "string"))]
          : [];
      const moves = (v: unknown) =>
        Object.fromEntries(
          Object.entries(v && typeof v === "object" ? v : {}).map(
            ([name, list]) => [name, moveSlots(list)],
          ),
        );
      const party = clean(value?.party).slice(0, 6);
      const backup = value?.backup;
      return {
        favorites: clean(value?.favorites),
        party,
        moves: moves(value?.moves),
        // A party saved before sync status existed may hold hand edits.
        live: typeof value?.live === "boolean" ? value.live : !party.length,
        backup:
          backup && typeof backup.at === "number"
            ? {
                party: clean(backup.party).slice(0, 6),
                moves: moves(backup.moves),
                at: backup.at,
              }
            : undefined,
      };
    } catch {
      return { favorites: [], party: [], moves: {}, live: true };
    }
  });
  // Mutations read the latest state, not the render's, so an emulator reading
  // arriving between renders can never undo a hand edit (or the reverse).
  const latest = useRef(saved);
  const revision = useRef(0);
  const [sync, setSync] = useState<SyncInfo>({});
  const [error, setError] = useState("");
  /** A full party: the Pokémon that could not be added. */
  const [full, setFull] = useState("");
  const alertOrigin = useRef<HTMLElement | null>(null);
  const dismissFull = () => {
    setFull("");
    if (alertOrigin.current?.isConnected)
      alertOrigin.current.focus({ preventScroll: true });
    alertOrigin.current = null;
  };
  const [menu, setMenu] = useState<{
    name: string;
    x: number;
    y: number;
    origin: HTMLElement | null;
  } | null>(null);
  const menuRef = useRef(menu);
  menuRef.current = menu;
  useEffect(() => {
    const close = () => setMenu(null);
    // Capture phase, so the menu is dismissed before App sees the key: one
    // Escape closes only the menu (App ignores cancelled events).
    const key = (e: KeyboardEvent) => {
      const open = menuRef.current;
      if (e.key !== "Escape") return;
      if (!open) {
        if (full) {
          e.preventDefault();
          dismissFull();
        }
        return;
      }
      e.preventDefault();
      close();
      if (open.origin?.isConnected) open.origin.focus({ preventScroll: true });
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", close);
    window.addEventListener("wheel", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("wheel", close, true);
    };
  }, [full]);
  const save = (next: Saved) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setError("");
    } catch {
      setError(
        "Could not save your selection. Local storage is unavailable or full.",
      );
      return false;
    }
    latest.current = next;
    if (next.party.length < 6) setFull("");
    setSaved(next);
    return true;
  };
  /** A hand edit to the party or its moves: pauses emulator sync. */
  const edit = (next: Saved) => {
    revision.current++;
    save({ ...next, live: false });
  };
  const merged = (base: Saved, state: PartyState): Saved => ({
    ...base,
    party: [...new Set(state.party)].slice(0, 6),
    moves: {
      ...base.moves,
      ...Object.fromEntries(
        Object.entries(state.moves).map(([n, m]) => [n, moveSlots(m)]),
      ),
    },
  });
  const toggle = (kind: "favorites" | "party", name: string) => {
    const saved = latest.current;
    const list = saved[kind];
    if (kind === "party" && !list.includes(name) && list.length >= 6) {
      // Never drop a member to make room: explain and offer the way out.
      alertOrigin.current =
        menuRef.current?.origin ??
        (document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null);
      setFull(name);
      setMenu(null);
      return;
    }
    if (kind === "party") setFull("");
    const next = {
      ...saved,
      [kind]: list.includes(name)
        ? list.filter((n) => n !== name)
        : [...list, name],
    };
    if (kind === "party") edit(next);
    else save(next);
    setMenu(null);
  };
  const setMoves = (name: string, moves: string[]) => {
    const saved = latest.current;
    edit({ ...saved, moves: { ...saved.moves, [name]: moveSlots(moves) } });
  };
  const applyReading = (state: PartyState) => {
    const saved = latest.current;
    if (!saved.live) return;
    const next = merged(saved, state);
    if (JSON.stringify(next) !== JSON.stringify(saved)) save(next);
  };
  const resume = (state: PartyState) => {
    const saved = latest.current;
    revision.current++;
    save({
      ...merged(saved, state),
      live: true,
      backup: {
        party: saved.party,
        moves: saved.moves,
        at: Date.now(),
      },
    });
  };
  const restore = () => {
    const { backup, ...saved } = latest.current;
    if (!backup) return;
    revision.current++;
    save({ ...saved, party: backup.party, moves: backup.moves, live: false });
  };
  // Keep the 505 quick-action consumers idle while the parent handles search.
  // Mutations use latest.current, and navigation must use the current visit.
  const openRef = useRef(open);
  openRef.current = open;
  const context = useMemo<State>(
    () => ({
      ...saved,
      toggle,
      setMoves,
      applyReading,
      resume,
      restore,
      revision: () => revision.current,
      sync,
      setSync,
      pokemon: data?.pokemon ?? [],
      notes: data?.notes ?? [],
      open: (name) => openRef.current(name),
    }),
    [saved, sync, data],
  );
  return (
    <Context.Provider value={context}>
      <div
        style={{ display: "contents" }}
        onContextMenu={(e) => {
          const target = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-pokemon]",
          );
          const name = target?.dataset.pokemon;
          if (!name || !data?.pokemon.some((p) => p.name === name)) return;
          e.preventDefault();
          const control = target.matches("button, a, [tabindex]")
            ? target
            : target.querySelector<HTMLElement>(".pokemon-name");
          setMenu({
            name,
            origin: control
              ? control
              : document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null,
            x: Math.max(8, Math.min(e.clientX, window.innerWidth - 238)),
            y: Math.max(8, Math.min(e.clientY, window.innerHeight - 180)),
          });
        }}
      >
        {children}
        {menu && (
          <div
            className="pokemon-context-menu"
            role="menu"
            aria-label={`Actions for ${menu.name}`}
            style={{ left: menu.x, top: menu.y }}
          >
            <strong>{menu.name}</strong>
            <button
              role="menuitem"
              autoFocus
              onClick={() => toggle("favorites", menu.name)}
            >
              {saved.favorites.includes(menu.name)
                ? "Remove favorite"
                : "Favorite"}
            </button>
            <button role="menuitem" onClick={() => toggle("party", menu.name)}>
              {saved.party.includes(menu.name)
                ? "Remove from party"
                : saved.party.length >= 6
                  ? "Party full (6/6)"
                  : "Add to party"}
            </button>
            <button role="menuitem" onClick={() => open(menu.name)}>
              Open Pokémon
            </button>
          </div>
        )}
        {full && (
          <div className="saved-error party-full" role="alert">
            <p>
              Your party is full (6 of 6). {pretty(full)} was not added. Remove
              a member to make room.
            </p>
            <div>
              <button
                className="primary"
                autoFocus
                onClick={() => {
                  setFull("");
                  openParty();
                }}
              >
                Open Party
              </button>
              <button onClick={dismissFull}>Dismiss</button>
            </div>
          </div>
        )}
        {error && (
          <div className="saved-error" role="alert">
            {error}
            <button onClick={() => setError("")}>Dismiss</button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
export function SaveActions({ name }: { name: string }) {
  const s = useContext(Context)!;
  return (
    <div className="save-actions">
      <button
        aria-pressed={s.favorites.includes(name)}
        onClick={() => s.toggle("favorites", name)}
      >
        {s.favorites.includes(name) ? "★ Favorited" : "☆ Favorite"}
      </button>
      <button
        aria-pressed={s.party.includes(name)}
        onClick={() => s.toggle("party", name)}
      >
        {s.party.includes(name)
          ? "Remove from party"
          : s.party.length >= 6
            ? "Party full (6/6)"
            : "Add to party"}
      </button>
    </div>
  );
}
/** Favorite and Party toggles for a list row: always reachable by keyboard,
 * shown on hover and focus, and always visible once set. */
export function QuickSaveActions({ name }: { name: string }) {
  const s = useContext(Context)!;
  const favorite = s.favorites.includes(name);
  const member = s.party.includes(name);
  const full = !member && s.party.length >= 6;
  const label = pretty(name);
  return (
    <span className="quick-actions">
      <button
        aria-pressed={favorite}
        aria-label={`Favorite ${label}`}
        title={favorite ? "Remove favorite" : "Favorite"}
        onClick={() => s.toggle("favorites", name)}
      >
        <Star size={15} fill={favorite ? "currentColor" : "none"} />
      </button>
      <button
        aria-pressed={member}
        aria-label={`${label} in party`}
        title={
          member
            ? "Remove from party"
            : full
              ? "Party full (6/6): remove a member first"
              : `Add to party (${s.party.length}/6)`
        }
        data-full={full || undefined}
        onClick={() => s.toggle("party", name)}
      >
        <Shield size={15} fill={member ? "currentColor" : "none"} />
      </button>
    </span>
  );
}
export function SavedSidebar() {
  const s = useContext(Context)!;
  const favorites = s.favorites.flatMap((n) => {
    const p = s.pokemon.find((p) => p.name === n);
    return p ? [p] : [];
  });
  return (
    <div className="saved-sidebar">
      <details>
        <summary>Favorites ({s.favorites.length})</summary>
        <div className="favorite-shortcuts">
          {favorites.map((p) => (
            <button
              key={p.name}
              data-pokemon={p.name}
              onClick={() => s.open(p.name)}
            >
              <PokemonSprite pokemon={p} />
              {p.name}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
