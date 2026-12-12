import {
  incomingEffectiveness,
  multiplierText,
  type runTypeChart,
} from "./type-effectiveness";

export function TypeEffectiveness({
  types,
  rules,
}: {
  types: string[];
  rules: ReturnType<typeof runTypeChart>;
}) {
  const matchups = incomingEffectiveness(types, rules.chart);
  return (
    <section
      className="type-effectiveness"
      aria-label="Incoming type effectiveness"
    >
      <h3>Incoming type effectiveness</h3>
      <p className="caption">
        Attacking move type → damage multiplier against this Pokémon.
      </p>
      {!matchups || rules.unsupported.length > 0 ? (
        <p className="muted">
          {!matchups
            ? "Type effectiveness is unavailable for these recorded types."
            : "This log contains type-chart changes that could not be interpreted. See the run journal for the recorded rules."}
        </p>
      ) : (
        <>
          <div className="effectiveness-grid">
            {matchups.map(({ type, multiplier }) => (
              <div
                key={type}
                className={`effectiveness-cell ${multiplier === 0 ? "immune" : multiplier > 1 ? "weak" : multiplier < 1 ? "resistant" : "neutral"}`}
                data-attack-type={type}
                aria-label={`${type[0] + type.slice(1).toLowerCase()} attacks: ${multiplierText(multiplier)} damage`}
              >
                <span className={`type type-${type.toLowerCase()}`}>
                  {type[0] + type.slice(1).toLowerCase()}
                </span>
                <strong>{multiplierText(multiplier)}</strong>
              </div>
            ))}
          </div>
          <p className="caption">
            Above 1×: weakness · Below 1×: resistance · 0×: immune
          </p>
        </>
      )}
      <p className="caption">
        Based on the logged Pokémon types. Abilities, held items and battle
        effects are not included.
      </p>
      {rules.applied.length > 0 ? (
        <details className="type-chart-notes">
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
