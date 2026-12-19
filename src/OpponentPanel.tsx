import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ExternalLink, PanelRight, Pin, X } from "lucide-react";
import { type Entity, type Pokemon, statNames, total } from "./model";
import { PokemonSprite } from "./PokemonSprite";
import { BattleAssistant, type BattleData } from "./BattleAssistant";
import { foeName, type Battle } from "./foe";
import { useSaved } from "./SavedPokemon";
import {
  incomingEffectiveness,
  groupMatchups,
  multiplierText,
  effectOf,
  runTypeChart,
} from "./type-effectiveness";

export type Detection = { name: string; level?: number };
type Mode = "sidebar" | "panel" | "window" | "overview";
type Open = (entity: Entity) => void;
type Card = {
  status: string;
  current: boolean;
  pokemon?: Pokemon;
  level?: number;
  groups?: { multiplier: number; types: string[] }[];
  comparison?: BattleData;
};
const pretty = (s: string) =>
  s.toLowerCase().replace(/(^|[ /-])\w/g, (c) => c.toUpperCase());
// Separate Atlas instances may share the same origin and WebView2 profile.
const instance = location.hash.startsWith("#opponent-")
  ? location.hash.slice("#opponent-".length)
  : crypto.getRandomValues(new Uint32Array(2)).join("");
const channelName = "atlas-opponent-" + instance;
const native = (action: string, pinned?: boolean, wide?: boolean) =>
  invoke("watcher_window", { action, pinned, instance, wide });
function pref(key: string, fallback: string) {
  try {
    return localStorage.getItem("atlas-watcher-" + key) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem("atlas-watcher-" + key, value);
  } catch {
    /* session only */
  }
}

function Report({ card, open }: { card: Card; open: Open }) {
  const p = card.pokemon;
  if (!p)
    return (
      <p className="foe-wait" role="status">
        {card.status}
      </p>
    );
  const moves = p.moves
    .filter(
      (m) =>
        m.level !== null && (card.level === undefined || m.level <= card.level),
    )
    .slice(-4);
  return (
    <div className="foe-report">
      {!card.current && (
        <p className="caption">Last opponent · {card.status}</p>
      )}
      <div className="foe-identity">
        <PokemonSprite pokemon={p} large />
        <div>
          <span className="eyebrow">
            {card.level ? "Lv. " + card.level : "Level unknown"}
          </span>
          <h2>{pretty(p.name)}</h2>
          <div className="badges">
            {p.types.map((t) => (
              <span key={t} className={"type type-" + t.toLowerCase()}>
                {pretty(t)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <button
        className="foe-open"
        onClick={() => open({ kind: "pokemon", key: p.name })}
      >
        Open in Atlas <ExternalLink size={14} />
      </button>
      <h3>Incoming damage</h3>
      {card.groups ? (
        card.groups.map(({ multiplier, types }) => (
          <div
            className={`foe-match foe-effect eff-${effectOf(multiplier)}`}
            data-multiplier={multiplier}
            key={multiplier}
          >
            <span className="mult">{multiplierText(multiplier)}</span>
            <span className="badges">
              {types.map((t) => (
                <span key={t} className={"type type-" + t.toLowerCase()}>
                  {pretty(t)}
                </span>
              ))}
            </span>
          </div>
        ))
      ) : (
        <p>Chart unavailable for this run.</p>
      )}
      {card.groups && (
        <small>Other types deal 1×. Abilities and items excluded.</small>
      )}
      <h3>Base stats · {total(p)} total</h3>
      {p.stats.map((value, i) => (
        <div className="foe-stat" key={i}>
          <span>{statNames[i]}</span>
          <div>
            <i style={{ width: Math.min(100, value / 2.55) + "%" }} />
          </div>
          <b>{value}</b>
        </div>
      ))}
      <h3>Possible abilities</h3>
      {p.abilities.filter(Boolean).map((a, i) => (
        <button
          className="text-link"
          key={i}
          onClick={() => open({ kind: "ability", key: a })}
        >
          {pretty(a)}
        </button>
      ))}
      {moves.length > 0 && (
        <>
          <h3>
            {card.level ? "Recent level-up moves" : "Last moves in learnset"}
          </h3>
          {moves.map((m, i) => (
            <div className="foe-match" key={i}>
              <span>Lv. {m.level}</span>
              <button
                className="text-link"
                onClick={() => open({ kind: "move", key: m.name })}
              >
                {m.name}
              </button>
            </div>
          ))}
          <small>Learnset only. Actual moves may differ.</small>
        </>
      )}
    </div>
  );
}

type Message =
  | { kind: "ready" | "dock" }
  | { kind: "open"; entity: Entity }
  | { kind: "card"; card: Card };

// The companion subscribes to snapshots. It never imports a run or polls the emulator.
export function OpponentWindow() {
  const [card, setCard] = useState<Card>({
    status: "Connecting to Atlas…",
    current: false,
  });
  const [pin, setPin] = useState(pref("pin", "on") === "on");
  const [assistant, setAssistant] = useState(pref("assistant", "on") === "on");
  const [reveal, setReveal] = useState(() => pref("reveal", "off") === "on");
  const [rolls, setRolls] = useState(() => pref("rolls", "off") === "on");
  const [error, setError] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const bus = new BroadcastChannel(channelName);
    channel.current = bus;
    bus.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.kind === "card") setCard(data.card);
    };
    bus.postMessage({ kind: "ready" });
    return () => bus.close();
  }, []);
  const open: Open = (entity) => {
    channel.current?.postMessage({ kind: "open", entity });
    void native("atlas").catch((e) => setError(String(e)));
  };
  const compare = assistant && card.comparison;
  return (
    <aside className="foe-panel standalone">
      <div className="foe-tools">
        <strong>{compare ? "Battle Assistant" : "Opponent"}</strong>
        <button
          aria-pressed={assistant}
          onClick={() => {
            setAssistant(!assistant);
            save("assistant", assistant ? "off" : "on");
            void native("resize", undefined, !assistant).catch((e) =>
              setError(String(e)),
            );
          }}
        >
          {assistant ? "Compact" : "Battle"}
        </button>
        <button
          title="Always on top"
          aria-label="Always on top"
          aria-pressed={pin}
          onClick={() =>
            void native("pin", !pin)
              .then(() => {
                save("pin", pin ? "off" : "on");
                setPin(!pin);
                setError("");
              })
              .catch((e) => setError(String(e)))
          }
        >
          <Pin size={16} />
        </button>
        <button onClick={() => channel.current?.postMessage({ kind: "dock" })}>
          <PanelRight size={16} /> Dock
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {compare ? (
        <BattleAssistant
          data={compare}
          open={open}
          reveal={reveal}
          rolls={rolls}
          onRollsChange={(enabled) => {
            setRolls(enabled);
            save("rolls", enabled ? "on" : "off");
          }}
          onRevealChange={(enabled) => {
            setReveal(enabled);
            save("reveal", enabled ? "on" : "off");
          }}
        />
      ) : (
        <Report key={card.pokemon?.name} card={card} open={open} />
      )}
    </aside>
  );
}

export function OpponentDisplay({
  pokemon,
  notes,
  foe,
  battle,
  status,
  running,
  open,
  follow,
}: {
  pokemon: Pokemon[];
  notes: string[];
  foe: Detection | null;
  battle?: Battle;
  status: string;
  running: boolean;
  open: Open;
  follow: (name: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("panel");
  const saved = useSaved();
  const [keep, setKeep] = useState(pref("keep", "off") === "on");
  const [onBattle, setOnBattle] = useState(pref("battle", "on") === "on");
  const [onSwitch, setOnSwitch] = useState(pref("switch", "on") === "on");
  const [hidden, setHidden] = useState<Detection | null>(null);
  const [last, setLast] = useState<Detection | null>(null);
  const [error, setError] = useState("");
  const [width, setWidth] = useState(
    Math.min(420, Math.max(288, Number(pref("width", "320")) || 320)),
  );
  const [wide, setWide] = useState(window.innerWidth >= 1260);
  const previous = useRef<Detection | null>(null);
  const show = foe ?? (keep && running ? last : null);
  const p = show && pokemon.find((p) => p.name === show.name);
  const rules = runTypeChart(notes);
  const attacks =
    p && !rules.unsupported.length
      ? incomingEffectiveness(p.types, rules.chart)
      : null;
  const groups = attacks
    ? groupMatchups(attacks).filter((g) => g.multiplier !== 1)
    : undefined;
  const card: Card = {
    status,
    current: !!foe,
    pokemon: p || undefined,
    level: show?.level,
    groups,
  };
  if (p && foe && running) {
    const lookup = (slot?: Battle["player"]) => {
      if (!slot) return;
      const name = foeName(pokemon, slot.species, slot.form);
      return pokemon.find((mon) => mon.name === name);
    };
    const player = lookup(battle?.player);
    card.comparison = {
      foe: p,
      level: foe.level,
      chart: rules.unsupported.length ? undefined : rules.chart,
      live:
        player && battle
          ? {
              player,
              pair: battle,
              ally: lookup(battle.ally),
              opponent2: lookup(battle.opponent2),
            }
          : undefined,
      team: saved.party.flatMap((name) => {
        const member = pokemon.find((mon) => mon.name === name);
        return member
          ? [{ pokemon: member, moves: saved.moves[name] ?? [] }]
          : [];
      }),
    };
  }
  const latest = useRef({ card, open, mode, running });
  latest.current = { card, open, mode, running };
  const bus = useRef<BroadcastChannel | null>(null);
  const send = () =>
    bus.current?.postMessage({ kind: "card", card: latest.current.card });
  const change = (next: Mode) => {
    setError("");
    setHidden(null);
    if (next === "window") {
      void native(
        "open",
        pref("pin", "on") === "on",
        pref("assistant", "on") === "on",
      )
        .then(() => {
          if (!latest.current.running || !bus.current) return native("close");
          setMode(next);
          send();
        })
        .catch((e) => setError(String(e)));
    } else {
      if (latest.current.mode === "window")
        void native("close").catch((e) => setError(String(e)));
      setMode(next);
    }
  };
  useEffect(() => {
    const resize = () => setWide(window.innerWidth >= 1260);
    window.addEventListener("resize", resize);
    const channel = new BroadcastChannel(channelName);
    bus.current = channel;
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.kind === "ready") send();
      if (data.kind === "open") latest.current.open(data.entity);
      if (data.kind === "dock") change("panel");
    };
    const cleanup = listen("opponent-closed", () =>
      setMode((old) => (old === "window" ? "sidebar" : old)),
    ).catch(() => undefined);
    return () => {
      window.removeEventListener("resize", resize);
      void cleanup.then((off) => off?.());
      channel.close();
      bus.current = null;
      if (latest.current.mode === "window")
        void native("close").catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (foe && previous.current !== foe) {
      setLast(foe);
      if (mode === "overview" && (previous.current ? onSwitch : onBattle))
        follow(foe.name);
    }
    previous.current = foe;
    if (!running) {
      setLast(null);
      setHidden(null);
      if (mode === "window") change("panel");
    }
  }, [foe, running]);
  useEffect(() => {
    if (mode === "window") send();
  }, [
    mode,
    status,
    foe,
    keep,
    running,
    last,
    p,
    battle,
    saved.party,
    saved.moves,
  ]);
  const docked = mode === "panel" && !!p && show !== hidden;
  useEffect(() => {
    if (!docked || !wide) return;
    document.body.style.setProperty("--foe-width", width + "px");
    return () => {
      document.body.style.removeProperty("--foe-width");
    };
  }, [docked, wide, width]);
  return (
    <>
      {running && (
        <div className="foe-shortcut">
          <div className="eyebrow">{foe ? "Current opponent" : "Watching"}</div>
          {foe && p ? (
            <button
              className="foe-name"
              onClick={() => {
                if (!wide) setHidden(show);
                open({ kind: "pokemon", key: p.name });
              }}
            >
              <PokemonSprite pokemon={p} />
              {pretty(p.name)} {foe.level && "· Lv. " + foe.level}
            </button>
          ) : (
            <small>{status}</small>
          )}
          {mode === "panel" && show && show === hidden && (
            <button className="foe-open" onClick={() => setHidden(null)}>
              Show opponent
            </button>
          )}
          <select
            aria-label="Opponent display"
            value={mode}
            onChange={(e) => change(e.target.value as Mode)}
          >
            <option value="panel">Docked panel</option>
            <option value="sidebar">Sidebar only</option>
            <option value="window">Separate window</option>
            <option value="overview">Auto-open overview</option>
          </select>
          {mode === "overview" && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={onBattle}
                  onChange={(e) => {
                    setOnBattle(e.target.checked);
                    save("battle", e.target.checked ? "on" : "off");
                  }}
                />{" "}
                Open on battle start
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={onSwitch}
                  onChange={(e) => {
                    setOnSwitch(e.target.checked);
                    save("switch", e.target.checked ? "on" : "off");
                  }}
                />{" "}
                Open on switch
              </label>
            </>
          )}
          {(mode === "panel" || mode === "window") && (
            <label>
              <input
                type="checkbox"
                checked={keep}
                onChange={(e) => {
                  setKeep(e.target.checked);
                  save("keep", e.target.checked ? "on" : "off");
                }}
              />{" "}
              Keep last opponent
            </label>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {docked &&
        createPortal(
          <aside
            aria-label="Opponent panel"
            className={"foe-panel docked" + (wide ? " split" : "")}
            style={{ width }}
          >
            <div className="foe-tools">
              <strong>{foe ? "Opponent" : "Last opponent"}</strong>
              <input
                aria-label="Panel width"
                type="range"
                min="288"
                max="420"
                step="4"
                value={width}
                onChange={(e) => {
                  setWidth(Number(e.target.value));
                  save("width", e.target.value);
                }}
              />
              <button
                aria-label="Pop out opponent"
                title="Pop out"
                onClick={() => change("window")}
              >
                <ExternalLink size={16} />
              </button>
              <button
                aria-label="Hide opponent panel"
                title="Hide until the next opponent"
                onClick={() => setHidden(show)}
              >
                <X size={16} />
              </button>
            </div>
            <Report
              key={p.name}
              card={card}
              open={(entity) => {
                if (!wide) setHidden(show);
                open(entity);
              }}
            />
          </aside>,
          document.body,
        )}
    </>
  );
}
