import baseChart from "./data/gen4-typechart.json";

export const attackTypes = Object.keys(baseChart);
export type TypeChart = Record<string, Record<string, number>>;
const effects: Record<string, number> = {
  "not very effective": 0.5,
  "super effective": 2,
  neutral: 1,
  ineffective: 0,
  "no effect": 0,
};
export function runTypeChart(notes: string[]) {
  const chart: TypeChart = Object.fromEntries(
    Object.entries(baseChart).map(([type, row]) => [type, { ...row }]),
  );
  const applied: string[] = [];
  const unsupported: string[] = [];
  const replacement =
    /^Replaced:\s*(\w+) (not very effective|super effective|neutral|ineffective|no effect) vs (\w+)\s*=>\s*(\w+) (not very effective|super effective|neutral|ineffective|no effect) vs (\w+)\s*$/i;
  for (const note of notes) {
    if (!/^Replaced:.*\bvs\b/i.test(note)) continue;
    const match = note.match(replacement);
    if (!match) {
      unsupported.push(note);
      continue;
    }
    const [, fromAttack, fromEffect, fromDefend, toAttack, toEffect, toDefend] =
      match;
    const attack = toAttack.toUpperCase(),
      defend = toDefend.toUpperCase();
    const row = chart[attack];
    const next = effects[toEffect.toLowerCase()];
    if (
      attack !== fromAttack.toUpperCase() ||
      defend !== fromDefend.toUpperCase() ||
      !attackTypes.includes(attack) ||
      !attackTypes.includes(defend) ||
      (row[defend] !== effects[fromEffect.toLowerCase()] &&
        row[defend] !== next)
    ) {
      unsupported.push(note);
      continue;
    }
    row[defend] = next;
    if (!applied.includes(note)) applied.push(note);
  }
  return { chart, applied, unsupported };
}
export function incomingEffectiveness(types: string[], chart: TypeChart) {
  const defenders = [...new Set(types.map((t) => t.trim().toUpperCase()))];
  if (
    !defenders.length ||
    defenders.length > 2 ||
    defenders.some((t) => !attackTypes.includes(t))
  )
    return null;
  return attackTypes.map((type) => ({
    type,
    multiplier: defenders.reduce(
      (value, defender) => value * chart[type][defender],
      1,
    ),
  }));
}
const fractions: Record<number, string> = { 0.5: "½", 0.25: "¼" };
export const multiplierText = (value: number) =>
  `${fractions[value] ?? value}×`;

/** How a multiplier reads for the defending Pokémon. */
export type Effect = "weak" | "resist" | "immune" | "neutral";
export const effectOf = (m: number): Effect =>
  m === 0 ? "immune" : m > 1 ? "weak" : m < 1 ? "resist" : "neutral";

/** Incoming multipliers in reading order. Neutral (1×) is listed last. */
export const effectGroups = [
  { multiplier: 4, heading: "Double weakness", note: "takes 4× damage" },
  { multiplier: 2, heading: "Weakness", note: "takes 2× damage" },
  { multiplier: 0.5, heading: "Resistance", note: "takes ½ damage" },
  { multiplier: 0.25, heading: "Double resistance", note: "takes ¼ damage" },
  { multiplier: 0, heading: "Immunity", note: "takes no damage" },
  { multiplier: 1, heading: "Neutral", note: "takes normal damage" },
] as const;

/** Groups matchups by multiplier, omitting empty groups. Every type appears
 * exactly once; an unexpected multiplier gets its own group. */
export function groupMatchups(
  matchups: { type: string; multiplier: number }[],
) {
  const known = effectGroups.map((g) => ({
    ...g,
    types: matchups
      .filter((m) => m.multiplier === g.multiplier)
      .map((m) => m.type),
  }));
  const other = [
    ...new Set(
      matchups
        .map((m) => m.multiplier)
        .filter((v) => !effectGroups.some((g) => g.multiplier === v)),
    ),
  ]
    .sort((a, b) => b - a)
    .map((multiplier) => ({
      multiplier,
      heading: multiplier > 1 ? "Weakness" : "Resistance",
      note: `takes ${multiplierText(multiplier)} damage`,
      types: matchups
        .filter((m) => m.multiplier === multiplier)
        .map((m) => m.type),
    }));
  return [...known, ...other].filter((g) => g.types.length);
}

export function partyEffectiveness(
  party: { name: string; types: string[] }[],
  notes: string[],
) {
  if (!party.length) return [];
  const rules = runTypeChart(notes);
  if (rules.unsupported.length) return null;
  const members = party.map((p) => ({
    name: p.name,
    matchups: incomingEffectiveness(p.types, rules.chart),
  }));
  if (members.some((p) => p.matchups === null)) return null;
  return attackTypes.map((type, i) => {
    const multiplier = Math.min(
      ...members.map((p) => p.matchups![i].multiplier),
    );
    return {
      type,
      multiplier,
      pokemon: members
        .filter((p) => p.matchups![i].multiplier === multiplier)
        .map((p) => p.name),
    };
  });
}
