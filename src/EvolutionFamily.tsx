import reference from "./data/gen4-evolutions.json";
import { normalize, type Dataset, type Pokemon } from "./model";
import { PokemonSprite } from "./PokemonSprite";
import type { EntityLink } from "./ReferenceDetail";
const key = (s: string) => normalize(s).replace(/[^a-z0-9]/g, "");
export function evolutionFamily(data: Dataset, selected: Pokemon) {
  const species = new Map(data.pokemon.map((p) => [key(p.name), p]));
  let edges = reference
    .filter((e) => species.has(key(e.from)) && species.has(key(e.to)))
    .map((e) => ({ ...e, source: "Gen IV reference" }));
  for (const p of data.pokemon) {
    const targets = p.evolves_to.filter((n) => species.has(key(n)));
    if (
      targets.some(
        (n) =>
          !edges.some(
            (e) => key(e.from) === key(p.name) && key(e.to) === key(n),
          ),
      )
    ) {
      edges = edges.filter((e) => key(e.from) !== key(p.name));
      for (const to of targets)
        edges.push({
          from: p.name,
          to,
          condition: "Condition not recorded",
          source: "Run log",
        });
    }
  }
  for (const line of data.evolutions) {
    const m = line.match(
      /^(.+?)\s+(?:->|now evolves into)\s+(.+?)\s+(by |at |using )(.+)$/,
    );
    if (!m) continue;
    const from = m[1].trim(),
      to = m[2].trim();
    const condition = (m[3] + m[4]).replace(/ \(Overwritten.*$/, "");
    const edge = edges.find(
      (e) => key(e.from) === key(from) && key(e.to) === key(to),
    );
    if (edge) {
      edge.condition = condition;
      edge.source = "Run log";
    } else if (species.has(key(from)) && species.has(key(to)))
      edges.push({ from, to, condition, source: "Run log" });
  }
  const happiness = data.evolutions
    .join("\n")
    .match(/Friendship evolutions now take (\d+) happiness/);
  if (happiness)
    for (const edge of edges)
      if (/friendship|high happiness/i.test(edge.condition))
        edge.condition += ` (${happiness[1]} happiness)`;
  const family = new Set([key(selected.name)]);
  let size = 0;
  while (size !== family.size) {
    size = family.size;
    for (const e of edges)
      if (family.has(key(e.from)) || family.has(key(e.to))) {
        family.add(key(e.from));
        family.add(key(e.to));
      }
  }
  const related = edges.filter((e) => family.has(key(e.from)));
  // Root-first traversal keeps each complete branch together, with cycle protection.
  const ordered: typeof edges = [];
  const seen = new Set<(typeof edges)[number]>();
  function visit(name: string) {
    for (const e of related)
      if (key(e.from) === name && !seen.has(e)) {
        seen.add(e);
        ordered.push(e);
        visit(key(e.to));
      }
  }
  for (const name of family)
    if (!related.some((e) => key(e.to) === name)) visit(name);
  for (const name of family) visit(name);
  return { edges: ordered, species };
}
export function EvolutionFamily({
  data,
  pokemon,
  link,
}: {
  data: Dataset;
  pokemon: Pokemon;
  link: EntityLink;
}) {
  const { edges, species } = evolutionFamily(data, pokemon);
  const node = (name: string) => {
    const p = species.get(key(name))!;
    return (
      <div
        className={"evolution-node" + (p.id === pokemon.id ? " current" : "")}
      >
        <PokemonSprite pokemon={p} />
        {link("pokemon", p.name)}
        {p.id === pokemon.id && <small>Viewing</small>}
      </div>
    );
  };
  return (
    <section className="evolution-family">
      <h3>Evolution family</h3>
      {edges.length ? (
        edges.map((e, i) => (
          <div className="evolution-step" key={i}>
            {node(e.from)}
            <div className="evolution-condition">
              <span aria-hidden="true">→</span>
              <p>{e.condition}</p>
              <small>{e.source}</small>
            </div>
            {node(e.to)}
          </div>
        ))
      ) : (
        <>
          {node(pokemon.name)}
          <p className="muted">No evolution in the available data.</p>
        </>
      )}
      <p className="caption">
        Full Gen IV family with logged evolution changes applied. Reference
        conditions are labeled where the log does not supply them.
      </p>
    </section>
  );
}
