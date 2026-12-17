import { useMemo, type ReactNode } from "react";
import type { Dataset, Entity } from "./model";
import { PokemonSprite } from "./PokemonSprite";
import {
  abilities,
  moves,
  getAbility,
  getMove,
  sameMove,
  sameAbility,
  moveLearners,
  powerText,
  accuracyText,
  targetText,
} from "./reference";

export type EntityLink = (
  kind: Entity["kind"],
  key: string,
  label?: string,
) => ReactNode;
function EffectText({
  text,
  data,
  link,
}: {
  text: string;
  data: Dataset;
  link: EntityLink;
}) {
  const tokens = useMemo(() => {
    const names = new Map<string, Entity>();
    for (const p of data.pokemon) {
      const name = p.name
        .toLowerCase()
        .replace(/(^|[ -])\S/g, (c) => c.toUpperCase());
      names.set(name, { kind: "pokemon", key: p.name });
    }
    for (const i of data.items)
      names.set(i.name, { kind: "item", key: i.name });
    for (const a of abilities)
      names.set(a.name, { kind: "ability", key: a.name });
    for (const m of moves) names.set(m.name, { kind: "move", key: m.name });
    const pattern = [...names.keys()]
      .sort((a, b) => b.length - a.length)
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|");
    const regex = new RegExp(`\\b(${pattern})\\b`, "g");
    const parts: { text: string; entity?: Entity }[] = [];
    let start = 0;
    for (const match of text.matchAll(regex)) {
      if (match.index! > start)
        parts.push({ text: text.slice(start, match.index) });
      parts.push({ text: match[0], entity: names.get(match[0]) });
      start = match.index! + match[0].length;
    }
    parts.push({ text: text.slice(start) });
    return parts;
  }, [text, data]);
  return (
    <p className="reference-effect">
      {tokens.map((part, i) => (
        <span key={i}>
          {part.entity
            ? link(part.entity.kind, part.entity.key, part.text)
            : part.text}
        </span>
      ))}
    </p>
  );
}

export function ReferenceDetail({
  entity,
  data,
  link,
}: {
  entity: Entity;
  data: Dataset;
  link: EntityLink;
}) {
  const move = entity.kind === "move" ? getMove(entity.key) : undefined;
  const ability =
    entity.kind === "ability" ? getAbility(entity.key) : undefined;
  const entry = move ?? ability;
  if (!entry)
    return (
      <>
        <h2>{entity.key}</h2>
        <p className="muted">
          No Gen IV reference entry is available for this name.
        </p>
      </>
    );
  const learners = move ? moveLearners(data, entry.name) : [];
  const holders = ability
    ? data.pokemon.filter((p) =>
        p.abilities.some((a) => sameAbility(a, entry.name)),
      )
    : [];
  const machines = move
    ? data.items.filter((i) => i.move_name && sameMove(i.move_name, entry.name))
    : [];
  const tutors = move
    ? data.tutors.filter((t) => sameMove(t.replacement, entry.name))
    : [];
  const trainers = data.trainers.filter((t) =>
    t.team.some((p) =>
      move
        ? p.moves.some((m) => sameMove(m, entry.name))
        : sameAbility(p.ability, entry.name),
    ),
  );
  return (
    <>
      <span className="eyebrow">
        GEN IV · {move ? "MOVE" : "ABILITY"} REFERENCE
      </span>
      <h2>{entry.name}</h2>
      {move && (
        <>
          <div className="badges">
            <span className={`type type-${move.type.toLowerCase()}`}>
              {move.type}
            </span>
            <span className="reference-category">{move.category}</span>
          </div>
          <dl className="reference-stats">
            <div>
              <dt>Power</dt>
              <dd>{powerText(move)}</dd>
            </div>
            <div>
              <dt>Accuracy</dt>
              <dd>{accuracyText(move)}</dd>
            </div>
            <div>
              <dt>PP / max</dt>
              <dd>
                {move.pp} /{" "}
                {move.id === "struggle" ? "—" : Math.floor(move.pp * 1.6)}
              </dd>
            </div>
            <div>
              <dt>Priority</dt>
              <dd>
                {move.priority > 0 ? "+" : ""}
                {move.priority}
              </dd>
            </div>
            <div>
              <dt>Target</dt>
              <dd>{targetText[move.target] ?? move.target}</dd>
            </div>
            <div>
              <dt>Contact</dt>
              <dd>{move.contact ? "Yes" : "No"}</dd>
            </div>
          </dl>
          <p className="caption">
            Base power and accuracy before battle modifiers. “No check” skips
            the accuracy check; other failure conditions still apply.
          </p>
        </>
      )}
      <section>
        <h3>Battle effect</h3>
        <EffectText text={entry.effect} data={data} link={link} />
      </section>
      {ability && (
        <section>
          <h3>In-game description · HGSS</h3>
          <p className="reference-effect">{ability.gameDescription}</p>
          <p className="caption">
            Original HeartGold/SoulSilver description via PokéAPI.
          </p>
        </section>
      )}
      <p className="callout">
        Gen IV reference mechanics from Pokémon Showdown, bundled offline. These
        are standard game values, not extracted from your ROM. Links and
        appearances below use your imported run.
      </p>
      {move && (
        <>
          <section>
            <h3>
              Machines in this run{" "}
              <span className="count">{machines.length}</span>
            </h3>
            <div className="chips">
              {machines.map((i) => (
                <span key={i.name}>{link("item", i.name, i.name)}</span>
              ))}
            </div>
            {!machines.length && (
              <p className="muted">No TM or HM assignment recorded.</p>
            )}
            {!!tutors.length && (
              <p className="muted">
                Assigned to {tutors.length} tutor slot(s), replacing{" "}
                {tutors.map((t, i) => (
                  <span key={i}>
                    {i > 0 && ", "}
                    {link("move", t.original, t.original)}
                  </span>
                ))}
                . Tutor compatibility is not recorded.
              </p>
            )}
          </section>
          <section>
            <h3>
              Pokémon that learn it{" "}
              <span className="count">{learners.length}</span>
            </h3>
            <p className="caption">
              Randomized level-up / egg moves and TM/HM compatibility from this
              log.
            </p>
            <div className="reference-pokemon-list">
              {learners.map(({ pokemon: p, learned, machines: compatible }) => (
                <div className="reference-pokemon" key={p.id}>
                  <div className="reference-pokemon-name">
                    <PokemonSprite pokemon={p} />
                    {link("pokemon", p.name)}
                  </div>
                  <div className="chips">
                    {learned.map((m, i) => (
                      <span key={i}>
                        {m.level === null ? m.method || "Egg" : `Lv ${m.level}`}
                      </span>
                    ))}
                    {compatible.map((i) => (
                      <span key={i.name}>{link("item", i.name, i.name)}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {!learners.length && (
              <p className="muted">
                No learners recorded. This does not include unrecorded tutor
                compatibility.
              </p>
            )}
          </section>
        </>
      )}
      {ability && (
        <section>
          <h3>
            Pokémon with this ability{" "}
            <span className="count">{holders.length}</span>
          </h3>
          <div className="reference-pokemon-list">
            {holders.map((p) => (
              <div className="reference-pokemon" key={p.id}>
                <div className="reference-pokemon-name">
                  <PokemonSprite pokemon={p} />
                  {link("pokemon", p.name)}
                </div>
                <div className="chips">
                  {p.abilities.map((a, i) => (
                    <span key={i}>{link("ability", a, a)}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {!holders.length && (
            <p className="muted">
              No Pokémon have this ability in the imported base-stat table.
            </p>
          )}
        </section>
      )}
      <section>
        <details className="reference-appearances" data-section="appearances">
          <summary>
            Trainer appearances <span className="count">{trainers.length}</span>
          </summary>
          <div className="chips">
            {trainers.map((t) => (
              <span key={t.id}>
                {link("trainer", String(t.id), `${t.name} #${t.id}`)}
              </span>
            ))}
          </div>
          {!trainers.length && (
            <p className="muted">No trainer appearances recorded.</p>
          )}
        </details>
      </section>
    </>
  );
}
