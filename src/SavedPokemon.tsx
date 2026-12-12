import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Dataset, Pokemon } from "./model";
import { PokemonSprite } from "./PokemonSprite";
import { partyEffectiveness, multiplierText } from "./type-effectiveness";
type Saved = { favorites: string[]; party: string[] };
type State = Saved & {
  toggle: (kind: keyof Saved, name: string) => void;
  pokemon: Pokemon[];
  notes: string[];
  open: (name: string) => void;
};
const Context = createContext<State | null>(null);
export const savedRunKey = (data: Dataset | null) =>
  "atlas-saved-v1:" +
  JSON.stringify([data?.game ?? "", data?.seed ?? "", data?.settings ?? ""]);
export function SavedPokemonProvider({
  data,
  open,
  children,
}: {
  data: Dataset | null;
  open: (name: string) => void;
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
      return {
        favorites: clean(value?.favorites),
        party: clean(value?.party).slice(0, 6),
      };
    } catch {
      return { favorites: [], party: [] };
    }
  });
  const [error, setError] = useState("");
  const [menu, setMenu] = useState<{
    name: string;
    x: number;
    y: number;
  } | null>(null);
  useEffect(() => {
    const close = () => setMenu(null);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    window.addEventListener("wheel", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", close);
      window.removeEventListener("wheel", close, true);
    };
  }, []);
  const toggle = (kind: keyof Saved, name: string) => {
    const list = saved[kind];
    if (kind === "party" && !list.includes(name) && list.length >= 6) {
      setError("Your party is full. Remove a Pokémon first.");
      return;
    }
    const next = {
      ...saved,
      [kind]: list.includes(name)
        ? list.filter((n) => n !== name)
        : [...list, name],
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setError("");
    } catch {
      setError(
        "Could not save your selection. Local storage is unavailable or full.",
      );
    }
    setMenu(null);
  };
  return (
    <Context.Provider
      value={{
        ...saved,
        toggle,
        pokemon: data?.pokemon ?? [],
        notes: data?.notes ?? [],
        open,
      }}
    >
      <div
        style={{ display: "contents" }}
        onContextMenu={(e) => {
          const target = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-pokemon]",
          );
          const name = target?.dataset.pokemon;
          if (!name || !data?.pokemon.some((p) => p.name === name)) return;
          e.preventDefault();
          setMenu({
            name,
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
            <button
              role="menuitem"
              disabled={
                !saved.party.includes(menu.name) && saved.party.length >= 6
              }
              onClick={() => toggle("party", menu.name)}
            >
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
        disabled={!s.party.includes(name) && s.party.length >= 6}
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
export function SavedSidebar() {
  const s = useContext(Context)!;
  const members = (names: string[]) =>
    names.flatMap((n) => {
      const p = s.pokemon.find((p) => p.name === n);
      return p ? [p] : [];
    });
  const party = members(s.party);
  const weaknesses =
    party.length === s.party.length ? partyEffectiveness(party, s.notes) : null;
  return (
    <div className="saved-sidebar">
      <h4>
        Party <small>{s.party.length}/6</small>
      </h4>
      <div className="party-shortcuts">
        {members(s.party).map((p) => (
          <button
            key={p.name}
            data-pokemon={p.name}
            title={p.name}
            aria-label={`Open ${p.name}`}
            onClick={() => s.open(p.name)}
          >
            <PokemonSprite pokemon={p} />
          </button>
        ))}
      </div>
      {!s.party.length && (
        <p className="caption">Right-click a Pokémon to add it.</p>
      )}
      <details className="party-weaknesses">
        <summary>Weaknesses</summary>
        {!s.party.length ? (
          <p className="caption">
            Add Pokémon to your party to see its weaknesses.
          </p>
        ) : weaknesses === null ? (
          <p className="caption">
            Type matchups are unavailable for one or more party members or
            logged type-chart changes.
          </p>
        ) : (
          <>
            <p className="caption">
              Highest damage multiplier across your party for each attacking
              type.
            </p>
            <div className="party-weakness-grid">
              {weaknesses.map(({ type, multiplier, pokemon }) => (
                <div
                  key={type}
                  data-party-attack-type={type}
                  className={`effectiveness-cell ${multiplier === 0 ? "immune" : multiplier > 1 ? "weak" : multiplier < 1 ? "resistant" : "neutral"}`}
                  title={`${multiplierText(multiplier)}: ${pokemon.join(", ")}`}
                >
                  <span className={`type type-${type.toLowerCase()}`}>
                    {type[0] + type.slice(1).toLowerCase()}
                  </span>
                  <strong>{multiplierText(multiplier)}</strong>
                </div>
              ))}
            </div>
            <p className="caption">
              Types only; abilities, items and battle effects are excluded.
            </p>
          </>
        )}
      </details>
      <details>
        <summary>Favorites ({s.favorites.length})</summary>
        <div className="favorite-shortcuts">
          {members(s.favorites).map((p) => (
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
