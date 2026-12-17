import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { RefreshCw, X } from "lucide-react";
import type { Dataset, Entity, Pokemon } from "./model";
import { PokemonSprite } from "./PokemonSprite";
import { useSaved } from "./SavedPokemon";
import { getMove } from "./reference";
import {
  partyMoveCoverage,
  damagingMoveType,
  partyFromReading,
  describePartyReading,
  type PartyReading,
} from "./party-coverage";
import { partyEffectiveness, multiplierText } from "./type-effectiveness";

const typeName = (t: string) => t[0] + t.slice(1).toLowerCase();
const Type = ({ type }: { type: string }) => (
  <span className={`type type-${type.toLowerCase()}`}>{typeName(type)}</span>
);
const effectClass = (m: number) =>
  m === 0 ? "immune" : m > 1 ? "weak" : m < 1 ? "resistant" : "neutral";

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

/** Reads the party and its moves from a running DeSmuME (desktop app only). */
function EmulatorSync({ pokemon }: { pokemon: Pokemon[] }) {
  const s = useSaved();
  const [auto, setAuto] = useState(
    () => localStorage.getItem(AUTO_SYNC_KEY) !== "off",
  );
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef({ setParty: s.setParty, pokemon });
  latest.current = { setParty: s.setParty, pokemon };
  const sync = async () => {
    try {
      const reading = await invoke<PartyReading>("read_party");
      if (reading.state === "party" && reading.members.length) {
        const { party, moves } = partyFromReading(
          reading.members,
          latest.current.pokemon,
        );
        latest.current.setParty(party, moves);
        const skipped = reading.members.length - party.length;
        setStatus(
          describePartyReading(reading) +
            (skipped
              ? ` · ${skipped} repeated or unknown species skipped`
              : ""),
        );
      } else setStatus(describePartyReading(reading));
    } catch (e) {
      setStatus(String(e));
    }
  };
  useEffect(() => {
    if (!auto) return;
    void sync();
    const timer = setInterval(() => void sync(), SYNC_EVERY_MS);
    return () => clearInterval(timer);
  }, [auto]);
  return (
    <div className="party-sync">
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await sync();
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
            setAuto(e.target.checked);
            localStorage.setItem(
              AUTO_SYNC_KEY,
              e.target.checked ? "on" : "off",
            );
          }}
        />
        Keep in sync
      </label>
      {status && <small>{status}</small>}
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
                        className={`effectiveness-cell ${effectClass(d.multiplier)}`}
                        title={d.pokemon.join(", ")}
                      >
                        <strong>{multiplierText(d.multiplier)}</strong>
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
          Best defense is the lowest damage multiplier among your members, so a
          red cell is a type nobody resists or takes neutrally. Wonder Guard
          (e.g. Shedinja) only takes super-effective hits: check you have a move
          of a type that is super effective against it. Types only; abilities,
          items and battle effects are excluded.
        </p>
      </section>
    </div>
  );
}
