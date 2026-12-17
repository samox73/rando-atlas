import {
  effectOf,
  groupMatchups,
  incomingEffectiveness,
  multiplierText,
  type runTypeChart,
} from "./type-effectiveness";

const typeName = (t: string) => t[0] + t.slice(1).toLowerCase();

function TypeList({ types }: { types: string[] }) {
  return (
    <ul className="effect-types">
      {types.map((type) => (
        <li key={type} data-attack-type={type}>
          <span className={`type type-${type.toLowerCase()}`}>
            {typeName(type)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TypeEffectiveness({
  types,
  rules,
}: {
  types: string[];
  rules: ReturnType<typeof runTypeChart>;
}) {
  const matchups = incomingEffectiveness(types, rules.chart);
  const groups = matchups ? groupMatchups(matchups) : [];
  return (
    <section
      className="type-effectiveness"
      aria-label="Incoming type effectiveness"
    >
      <h3>Incoming type effectiveness</h3>
      <p className="caption">
        Damage this Pokémon takes from each attacking move type.
      </p>
      {!matchups || rules.unsupported.length > 0 ? (
        <p className="muted">
          {!matchups
            ? "Type effectiveness is unavailable for these recorded types."
            : "This log contains type-chart changes that could not be interpreted. See the run journal for the recorded rules."}
        </p>
      ) : (
        <div className="effect-groups">
          {groups.map((g) => {
            const label = `${g.heading}: ${multiplierText(g.multiplier)}, ${g.note}`;
            const head = (
              <>
                <span className="mult">{multiplierText(g.multiplier)}</span>
                <strong>{g.heading}</strong>
                <small>
                  {g.note} · {g.types.length}{" "}
                  {g.types.length === 1 ? "type" : "types"}
                </small>
              </>
            );
            const effect = effectOf(g.multiplier);
            return effect === "neutral" ? (
              <details
                key={g.multiplier}
                data-section="neutral-matchups"
                className={`effect-group eff-${effect}`}
                data-multiplier={g.multiplier}
              >
                <summary aria-label={`${label}, ${g.types.length} types`}>
                  {head}
                </summary>
                <TypeList types={g.types} />
              </details>
            ) : (
              <div
                key={g.multiplier}
                role="group"
                aria-label={label}
                className={`effect-group eff-${effect}`}
                data-multiplier={g.multiplier}
              >
                <div className="effect-head">{head}</div>
                <TypeList types={g.types} />
              </div>
            );
          })}
        </div>
      )}
      <p className="caption">
        Based on the logged Pokémon types. Abilities, held items and battle
        effects are not included.
      </p>
      {rules.applied.length > 0 ? (
        <details className="type-chart-notes" data-section="type-chart-notes">
          <summary>
            Gen IV chart · {rules.applied.length} logged updates applied
          </summary>
          {rules.applied.map((note) => (
            <p className="caption" key={note}>
              {note.replace(/^Replaced:\s*/, "")}
            </p>
          ))}
        </details>
      ) : (
        <p className="caption">Gen IV type chart.</p>
      )}
    </section>
  );
}
