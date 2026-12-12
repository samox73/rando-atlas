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
export const multiplierText = (value: number) => `${value}×`;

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
    const multiplier = Math.max(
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
