import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { RefreshCw, X } from "lucide-react";
import type { Dataset, Entity, Pokemon } from "./model";
import { PokemonSprite } from "./PokemonSprite";
import { useSaved } from "./SavedPokemon";
import { OffensiveCoverage } from "./OffensiveCoverage";
import { getMove } from "./reference";
import {
  partyMoveCoverage,
  damagingMoveType,
  type PartyReading,
} from "./party-coverage";
import {
  PartySync,
  partyDiff,
  diffIsEmpty,
  type PartyDiff,
} from "./party-sync";
import {
  partyEffectiveness,
  multiplierText,
  effectOf,
} from "./type-effectiveness";

const typeName = (t: string) => t[0] + t.slice(1).toLowerCase();
const Type = ({ type }: { type: string }) => (
  <span className={`type type-${type.toLowerCase()}`}>{typeName(type)}</span>
);

/** Moves this Pokémon can learn in the run: level-up/egg moves and compatible TMs/HMs. */
function learnable(data: Dataset, p: Pokemon) {
  const names = new Set(p.moves.map((m) => m.name));
  for (const i of data.items)
    if (i.move_name && p.machines.includes(i.name)) names.add(i.move_name);
  return [...names].sort();
}

function MoveSlot({
  value,
  list,
  onChange,
}: {
  value: string;
  list: string;
  onChange: (v: string) => void;
}) {
  const name = value.trim();
  const type = name ? damagingMoveType(name) : null;
  const move = name ? getMove(name) : undefined;
  const hint = !name
    ? null
    : type
      ? null
      : /^hidden\s*power$/i.test(name)
        ? "Add type, e.g. Hidden Power Fire"
        : move
          ? "Status move"
          : /^hidden\s*power\s/i.test(name)
            ? "Unknown Hidden Power type"
            : "Unknown move";
  return (
    <div className="move-slot">
      <input
        list={list}
        value={value}
        placeholder="—"
        aria-label="Move"
        onChange={(e) => onChange(e.target.value)}
      />
      {type ? <Type type={type} /> : hint && <small>{hint}</small>}
    </div>
  );
}

const AUTO_SYNC_KEY = "atlas-party-autosync";
const SYNC_EVERY_MS = 3000;
const clock = (at: number) =>
  new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

/** What resuming sync would change, member by member. */
function DiffPreview({ diff }: { diff: PartyDiff }) {
  if (diffIsEmpty(diff))
    return (
      <p className="caption">
        No differences: DeSmuME shows the same party and moves.
      </p>
    );
  return (
    <ul className="party-diff" aria-label="Changes if you resume sync">
      {diff.added.map((n) => (
        <li key={"+" + n} className="added">
          + {n} joins the party
        </li>
      ))}
      {diff.removed.map((n) => (
        <li key={"-" + n} className="removed">
          − {n} leaves the party (its moves are kept)
        </li>
      ))}
      {diff.moves.map((m) => (
        <li key={m.pokemon + m.slot}>
          {m.pokemon}, move {m.slot + 1}: {m.from || "—"} → {m.to || "—"}
        </li>
      ))}
    </ul>
  );
}

/** Reads the party and its moves from a running DeSmuME (desktop app only).
 * Hand edits pause automatic writes until sync is resumed. */
function EmulatorSync({ pokemon }: { pokemon: Pokemon[] }) {
  const s = useSaved();
  const [auto, setAuto] = useState(
    () => localStorage.getItem(AUTO_SYNC_KEY) !== "off",
  );
  const [busy, setBusy] = useState(false);
  // A cached timestamp is useful, but a preview must come from this session.
  const [validAt, setValidAt] = useState<number | null>(null);
  useEffect(() => {
    if (validAt === null) return;
    const timeout = setTimeout(() => setValidAt(null), SYNC_EVERY_MS * 2);
    return () => clearTimeout(timeout);
  }, [validAt]);
  const latest = useRef({ s, pokemon });
  latest.current = { s, pokemon };
  const [sync] = useState(
    () =>
      new PartySync({
        read: () => invoke<PartyReading>("read_party"),
        pokemon: () => latest.current.pokemon,
        revision: () => latest.current.s.revision(),
        apply: (state) => latest.current.s.applyReading(state),
        report: (event) => {
          setValidAt(event.kind === "read" ? event.at : null);
          latest.current.s.setSync((info) =>
            event.kind === "read"
              ? { lastRead: event, status: event.note, failed: false }
              : { ...info, status: event.message, failed: true },
          );
        },
      }),
  );
  // Responses pending when the sync is switched off or the page closes (also
  // on a run switch, which remounts the page) are dropped.
  useEffect(() => {
    if (!auto) return;
    void sync.poll();
    const timer = setInterval(() => void sync.poll(), SYNC_EVERY_MS);
    return () => {
      clearInterval(timer);
      sync.invalidate();
    };
  }, [auto]);
  useEffect(() => () => sync.invalidate(), []);
  const read = s.sync.lastRead;
  const current = { party: s.party, moves: s.moves };
  const fresh = read && read.at === validAt && !s.sync.failed ? read : null;
  const diff = fresh && partyDiff(current, fresh);
  const state = !s.live
    ? "paused"
    : !auto
      ? "manual"
      : s.sync.failed
        ? "disconnected"
        : fresh
          ? "live"
          : "connecting";
  const labels = {
    paused: "Paused · edited by hand",
    manual: "Manual",
    disconnected: "Disconnected",
    live: "Live from DeSmuME",
    connecting: "Connecting…",
  };
  return (
    <div className="party-sync">
      <div className="party-sync-controls">
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setValidAt(null);
            await sync.poll();
            setBusy(false);
          }}
        >
          <RefreshCw size={14} />
          Read from DeSmuME
        </button>
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              setValidAt(null);
              setAuto(e.target.checked);
              localStorage.setItem(
                AUTO_SYNC_KEY,
                e.target.checked ? "on" : "off",
              );
            }}
          />
          Keep in sync
        </label>
        <span className={"sync-state " + state} data-sync-state={state}>
          {labels[state]}
        </span>
      </div>
      <small role="status" className={s.sync.failed ? "sync-failed" : ""}>
        {s.sync.status ?? (auto ? "Reading…" : "Not reading.")}
        {" · "}
        {read
          ? `Last successful read ${clock(read.at)}`
          : "No successful read yet"}
      </small>
      {!s.live && (
        <div
          className="party-sync-paused"
          role="region"
          aria-label="Sync paused"
        >
          <p>
            You edited this party, so readings from DeSmuME are not applied and
            your edits are kept. To resume, check the differences below and
            choose <strong>{auto ? "Resume sync" : "Apply once"}</strong>. Your
            edited party is saved first, so you can restore it.
          </p>
          {diff ? (
            <DiffPreview diff={diff} />
          ) : (
            <p className="caption">
              Read from DeSmuME to see what resuming would change.
            </p>
          )}
          <button
            className="primary"
            disabled={!fresh}
            onClick={() => {
              if (fresh && Date.now() - fresh.at < SYNC_EVERY_MS * 2)
                s.resume(fresh);
            }}
          >
            {auto ? "Resume sync" : "Apply once"} · use DeSmuME's party
          </button>
        </div>
      )}
      {s.live && s.backup && (
        <div className="party-sync-restore">
          <small>
            Sync replaced your edited party (
            {s.backup.party.join(", ") || "empty"}) at {clock(s.backup.at)}.
          </small>
          <button onClick={s.restore}>Restore edited party</button>
        </div>
      )}
    </div>
  );
}

export function PartyPage({
  data,
  link,
}: {
  data: Dataset;
  link: (kind: Entity["kind"], key: string, label?: string) => ReactNode;
}) {
  const s = useSaved();
  const party = s.party.flatMap((n) => {
    const p = data.pokemon.find((p) => p.name === n);
    return p ? [p] : [];
  });
  const slots = (name: string) => s.moves[name] ?? ["", "", "", ""];
  const defense =
    party.length === s.party.length ? partyEffectiveness(party, s.notes) : null;
  const attacks = partyMoveCoverage(
    party.map((p) => ({ name: p.name, moves: slots(p.name) })),
  );
  const options = new Map(party.map((p) => [p.name, learnable(data, p)]));
  const sync = isTauri() && <EmulatorSync pokemon={data.pokemon} />;
  if (!s.party.length)
    return (
      <div className="journal">
        {sync}
        <section>
          <h3>No party yet</h3>
          <p className="muted">
            Right-click any Pokémon (in the table, a trainer team or a detail
            page) and choose <strong>Add to party</strong>. Up to six. In the
            desktop app, the party can also be read from a running DeSmuME.
          </p>
        </section>
      </div>
    );
  return (
    <div className="party-page">
      {sync}
      <section className="party-members">
        <h3>
          Members <small>{s.party.length}/6</small>
        </h3>
        <div className="party-member-grid">
          {party.map((p) => (
            <div className="party-member" key={p.name}>
              <div className="party-member-head">
                <button
                  className="party-sprite"
                  data-pokemon={p.name}
                  aria-label={`Open ${p.name}`}
                  onClick={() => s.open(p.name)}
                >
                  <PokemonSprite pokemon={p} />
                </button>
                <div>
                  {link("pokemon", p.name)}
                  <div className="badges">
                    {p.types.map((t) => (
                      <Type key={t} type={t.toUpperCase()} />
                    ))}
                  </div>
                </div>
                <button
                  className="party-remove"
                  aria-label={`Remove ${p.name} from party`}
                  title="Remove from party"
                  onClick={() => s.toggle("party", p.name)}
                >
                  <X size={15} />
                </button>
              </div>
              <datalist id={`moves-${p.id}`}>
                {options.get(p.name)?.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              {slots(p.name).map((m, i) => (
                <MoveSlot
                  key={i}
                  value={m}
                  list={`moves-${p.id}`}
                  onChange={(v) => {
                    const next = [...slots(p.name)];
                    next[i] = v;
                    s.setMoves(p.name, next);
                  }}
                />
              ))}
            </div>
          ))}
        </div>
        <p className="caption">
          Enter each member's current moves, or read them from DeSmuME.
          Suggestions are its level-up, egg and TM/HM moves; any Gen IV move is
          accepted.
        </p>
      </section>
      <OffensiveCoverage link={link} />
      <section className="party-coverage">
        <h3>Type coverage</h3>
        {defense === null ? (
          <p className="callout">
            Defensive matchups are unavailable for one or more party members or
            logged type-chart changes.
          </p>
        ) : null}
        <table>
          <thead>
            <tr>
              <th>Type</th>
              <th title="How well your best member takes hits of this type">
                Best defense
              </th>
              <th>Damaging moves</th>
              <th>Who</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(attacks).map(([type, moves], i) => {
              const d = defense?.[i];
              return (
                <tr key={type} data-party-attack-type={type}>
                  <td>
                    <Type type={type} />
                  </td>
                  <td>
                    {d && (
                      <span
                        className={`party-defense eff-${effectOf(d.multiplier)}`}
                        data-multiplier={d.multiplier}
                        title={d.pokemon.join(", ")}
                      >
                        <span className="mult">
                          {multiplierText(d.multiplier)}
                        </span>
                        <small>{d.pokemon.join(", ")}</small>
                      </span>
                    )}
                  </td>
                  <td className={moves.length ? "" : "coverage-gap"}>
                    <strong>{moves.length}</strong>
                  </td>
                  <td className="coverage-moves">
                    {moves.map((m) => `${m.move} (${m.pokemon})`).join(" · ")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="caption">
          Best defense is the lowest damage multiplier among your members: red
          (above 1×) is a type nobody resists or takes neutrally, green (below
          1×) is resisted and solid green (0×) is an immunity. Wonder Guard
          (e.g. Shedinja) only takes super-effective hits: check you have a move
          of a type that is super effective against it. Types only; abilities,
          items and battle effects are excluded.
        </p>
      </section>
    </div>
  );
}
