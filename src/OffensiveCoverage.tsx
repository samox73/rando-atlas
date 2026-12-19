import { useState, type ReactNode } from "react";
import { useSaved } from "./SavedPokemon";
import { matchup } from "./battle";
import { statNames, type Entity, type Pokemon } from "./model";
import {
  attackTypes,
  runTypeChart,
  type TypeChart,
} from "./type-effectiveness";

type Link = (kind: Entity["kind"], key: string, label?: string) => ReactNode;
const typeNames = [...attackTypes].sort();
const pretty = (t: string) => t[0] + t.slice(1).toLowerCase();

export function effectiveAttacks(
  party: Pokemon[],
  moves: Record<string, string[]>,
  types: string[],
  chart: TypeChart,
) {
  return party
    .flatMap((pokemon) => {
      const seen = new Set<string>();
      return (moves[pokemon.name] ?? []).flatMap((name) => {
        if (!name.trim()) return [];
        const { move, type, multiplier } = matchup(
          { name },
          pokemon.types,
          types,
          chart,
        );
        if (!move || !type || (multiplier !== 2 && multiplier !== 4)) return [];
        const key = move.id + type;
        if (seen.has(key)) return [];
        seen.add(key);
        return [
          {
            pokemon,
            move,
            type,
            multiplier,
            stat: move.category === "Physical" ? 1 : 3,
          },
        ];
      });
    })
    .sort((a, b) => b.multiplier - a.multiplier);
}

export function OffensiveCoverage({
  target,
  link,
}: {
  target?: Pokemon;
  link: Link;
}) {
  const saved = useSaved();
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const types = target?.types ?? [first, second].filter(Boolean);
  const party = saved.party.flatMap((name) =>
    saved.pokemon.filter((p) => p.name === name),
  );
  const rules = runTypeChart(saved.notes);
  const hits =
    types.length && !rules.unsupported.length
      ? effectiveAttacks(party, saved.moves, types, rules.chart)
      : [];
  const results = hits.length ? (
    <div className="offense-results">
      {hits.map(({ pokemon, move, type, multiplier, stat }) => (
        <div className="offense-hit" key={pokemon.name + move.id + type}>
          <strong className="offense-mult">{multiplier}×</strong>
          <span className={`type type-${type.toLowerCase()}`}>
            {pretty(type)}
          </span>
          <div className="offense-names">
            {link("move", move.name, move.name)}
            {link("pokemon", pokemon.name)}
          </div>
          {target ? (
            <div className="offense-stats">
              <span>
                {statNames[stat]} <b>{pokemon.stats[stat]}</b>
              </span>
              <span>vs</span>
              <span>
                {statNames[stat + 1]} <b>{target.stats[stat + 1]}</b>
              </span>
            </div>
          ) : (
            <span>{move.category}</span>
          )}
        </div>
      ))}
    </div>
  ) : (
    <p className="muted">
      {!party.length
        ? "Add Pokémon to Party to compare their moves."
        : rules.unsupported.length
          ? "Coverage unavailable for this run’s type-chart changes."
          : !party.some((p) => saved.moves[p.name]?.some((m) => m.trim()))
            ? "Enter or sync moves in Party to check coverage."
            : "No recorded party moves hit these types for 2× or 4×."}
    </p>
  );
  if (target)
    return (
      <details className="party-matchups" data-section="party-matchups">
        <summary>Super-effective party moves ({hits.length})</summary>
        {hits.length > 0 && (
          <div className="offense-heading">
            Base stats · Your attack vs {pretty(target.name)}’s defense
          </div>
        )}
        {results}
      </details>
    );
  return (
    <section className="offensive-coverage">
      <h3>Offensive coverage</h3>
      <div className="offense-selectors">
        <label>
          First type
          <select
            value={first}
            onChange={(e) => {
              setFirst(e.target.value);
              if (!e.target.value || e.target.value === second) setSecond("");
            }}
          >
            <option value="">Choose type</option>
            {typeNames.map((t) => (
              <option key={t} value={t}>
                {pretty(t)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Second type
          <select
            disabled={!first}
            value={second}
            onChange={(e) => setSecond(e.target.value)}
          >
            <option value="">None</option>
            {typeNames
              .filter((t) => t !== first)
              .map((t) => (
                <option key={t} value={t}>
                  {pretty(t)}
                </option>
              ))}
          </select>
        </label>
      </div>
      {first && results}
    </section>
  );
}
