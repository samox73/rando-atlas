import { useMemo, useState } from "react";
import type { Dataset } from "./model";
import { matches } from "./model";
import {
  abilities,
  moves,
  getMove,
  moveId,
  referenceId,
  powerText,
  accuracyText,
} from "./reference";
import type { EntityLink } from "./ReferenceDetail";

export function ReferenceBrowser({
  kind,
  query,
  data,
  link,
}: {
  kind: "move" | "ability";
  query: string;
  data: Dataset;
  link: EntityLink;
}) {
  const [type, setType] = useState("");
  const [category, setCategory] = useState("");
  const [inRun, setInRun] = useState(false);
  const recorded = useMemo(
    () =>
      kind === "move"
        ? new Set([
            ...data.pokemon.flatMap((p) => p.moves.map((m) => moveId(m.name))),
            ...data.items.flatMap((i) =>
              i.move_name ? [moveId(i.move_name)] : [],
            ),
            ...data.trainers.flatMap((t) =>
              t.team.flatMap((p) => p.moves.map(moveId)),
            ),
            ...data.tutors.map((t) => moveId(t.replacement)),
          ])
        : new Set([
            ...data.pokemon.flatMap((p) => p.abilities.map(referenceId)),
            ...data.trainers.flatMap((t) =>
              t.team.map((p) => referenceId(p.ability)),
            ),
          ]),
    [data, kind],
  );
  const filteredMoves = moves.filter(
    (m) =>
      (matches(m.name + " " + m.summary, query) ||
        getMove(query)?.id === m.id) &&
      (!type || m.type === type) &&
      (!category || m.category === category) &&
      (!inRun || recorded.has(m.id)),
  );
  const filteredAbilities = abilities.filter(
    (a) =>
      matches(a.name + " " + a.summary, query) &&
      (!inRun || recorded.has(a.id)),
  );
  return (
    <div className="reference-browser">
      <p className="callout">
        Gen IV reference · Stats and battle effects are bundled offline. Open an
        entry to explore its connections in your randomized run.
      </p>
      <div className="reference-filters">
        <span>
          {kind === "move" ? filteredMoves.length : filteredAbilities.length}{" "}
          {kind === "move" ? "moves" : "abilities"}
        </span>
        {kind === "move" && (
          <>
            <select
              aria-label="Move type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All types</option>
              {[...new Set(moves.map((m) => m.type))].sort().map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <select
              aria-label="Move category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All categories</option>
              {["Physical", "Special", "Status"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </>
        )}
        <label>
          <input
            type="checkbox"
            checked={inRun}
            onChange={(e) => setInRun(e.target.checked)}
          />
          Recorded in this run
        </label>
      </div>
      {kind === "move" ? (
        <div className="reference-table-wrap">
          <table className="reference-table">
            <thead>
              <tr>
                <th>Move</th>
                <th>Type</th>
                <th>Category</th>
                <th>Power</th>
                <th>Accuracy</th>
                <th>PP</th>
                <th>Priority</th>
                <th>Effect</th>
              </tr>
            </thead>
            <tbody>
              {filteredMoves.map((m) => (
                <tr key={m.id}>
                  <td>{link("move", m.name, m.name)}</td>
                  <td>
                    <span className={`type type-${m.type.toLowerCase()}`}>
                      {m.type}
                    </span>
                  </td>
                  <td>{m.category}</td>
                  <td>{powerText(m)}</td>
                  <td>{accuracyText(m)}</td>
                  <td>{m.pp}</td>
                  <td>
                    {m.priority > 0 ? "+" : ""}
                    {m.priority}
                  </td>
                  <td>{m.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filteredMoves.length && (
            <p className="empty">No moves match these filters.</p>
          )}
        </div>
      ) : (
        <div className="card-grid">
          {filteredAbilities.map((a) => (
            <article className="entity-card reference-ability-card" key={a.id}>
              <span className="eyebrow">ABILITY · GEN IV</span>
              <h3>{link("ability", a.name, a.name)}</h3>
              <p>{a.summary}</p>
            </article>
          ))}
          {!filteredAbilities.length && (
            <p className="empty">No abilities match these filters.</p>
          )}
        </div>
      )}
    </div>
  );
}
