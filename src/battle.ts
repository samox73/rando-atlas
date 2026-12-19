import type { Battle, Battler } from "./foe";
import { getMove, moves, abilities, type ReferenceMove } from "./reference";
import { hiddenPowerType } from "./party-coverage";
import {
  incomingEffectiveness,
  groupMatchups,
  type TypeChart,
} from "./type-effectiveness";
import items from "./data/hgss-item-names.json";

export const prettyType = (s: string) => s[0] + s.slice(1).toLowerCase();
// Gen IV type numbers include the unused ??? slot at 9.
const types = [
  "NORMAL",
  "FIGHTING",
  "FLYING",
  "POISON",
  "GROUND",
  "ROCK",
  "BUG",
  "GHOST",
  "STEEL",
  "UNKNOWN",
  "FIRE",
  "WATER",
  "GRASS",
  "ELECTRIC",
  "PSYCHIC",
  "ICE",
  "DRAGON",
  "DARK",
];
export const battleTypes = (mon: Battler) => [
  ...new Set(mon.types.map((i) => types[i] ?? "UNKNOWN")),
];
export const abilityName = (mon: Battler) =>
  abilities.find((a) => a.number === mon.ability)?.name;
export const heldItem = (mon: Battler) =>
  !mon.item ? "No item" : items[mon.item] || "Item #" + mon.item;
export const condition = (m: Battler) =>
  m.hp === 0
    ? "Fainted"
    : m.status & 7
      ? "Sleep"
      : m.status & 128
        ? "Toxic"
        : m.status & 8
          ? "Poison"
          : m.status & 16
            ? "Burn"
            : m.status & 32
              ? "Frozen"
              : m.status & 64
                ? "Paralysis"
                : "";
export function stageValue(value: number, stage: number) {
  return Math.max(
    1,
    Math.floor((value * (2 + Math.max(0, stage))) / (2 + Math.max(0, -stage))),
  );
}
export function doubledStat(mon: Battler) {
  const ability = abilityName(mon);
  if (ability === "Huge Power" || ability === "Pure Power") return 1;
  return undefined;
}

function effectiveStat(
  mon: Battler,
  index: number,
  stage: number,
  boost?: number,
) {
  const value = stageValue(mon.stats[index], stage);
  return index === boost ? value * 2 : value;
}

export function modifiedStats(mon: Battler, reveal = true) {
  const boost = reveal ? doubledStat(mon) : undefined;
  return mon.stats.map((_, i) => effectiveStat(mon, i, mon.stages[i], boost));
}
export function comparisonScales(a: number[], b: number[], live?: Battle) {
  // Use a base-150 reference at the higher level, without nature, IVs or EVs.
  // Include pre-stage values so the lost portion of a lowered stat still fits.
  const level = live && Math.max(live.player.level, live.opponent.level);
  return {
    hp: Math.max(level ? 4 * level + 10 : 150, a[0], b[0]),
    combat: Math.max(
      level ? 3 * level + 5 : 150,
      ...a.slice(1),
      ...b.slice(1),
      ...(live?.player.stats.slice(1) ?? []),
      ...(live?.opponent.stats.slice(1) ?? []),
    ),
  };
}
export function defenses(
  types: string[],
  chart?: TypeChart,
  defender?: Battler,
  attacker?: Battler,
) {
  const incoming = chart && incomingEffectiveness(types, chart);
  if (!incoming) return null;
  const blocked: string[] = [];
  const groups = groupMatchups(
    incoming.map((m) => {
      if (m.multiplier && immunity(m.type, m.multiplier, defender, attacker)) {
        blocked.push(m.type);
        return { ...m, multiplier: 0 };
      }
      return m;
    }),
  ).filter((g) => g.multiplier !== 1);
  return { groups, blocked };
}

type Slot = { name: string; pp?: number; hidden?: string };
export function slots(mon: Battler): Slot[] {
  return mon.moves.flatMap((id, i) => {
    const move = moves.find((m) => m.number === id);
    return move
      ? [
          {
            name: move.name,
            pp: mon.pp[i],
            hidden: id === 237 ? hiddenPowerType(mon.ivs) : undefined,
          },
        ]
      : [];
  });
}
const immune: Record<string, string[]> = {
  Levitate: ["GROUND"],
  "Flash Fire": ["FIRE"],
  "Water Absorb": ["WATER"],
  "Dry Skin": ["WATER"],
  "Volt Absorb": ["ELECTRIC"],
  "Motor Drive": ["ELECTRIC"],
};
function immunity(
  type: string,
  multiplier: number,
  defender?: Battler,
  attacker?: Battler,
) {
  const ability = defender && abilityName(defender);
  if (!ability || (attacker && abilityName(attacker) === "Mold Breaker"))
    return "";
  if (ability === "Levitate" && defender?.item === 278) return "";
  return immune[ability]?.includes(type) ||
    (ability === "Wonder Guard" && multiplier <= 1)
    ? ability
    : "";
}
const variableType = new Set([
  "weatherball",
  "naturalgift",
  "judgment",
  "struggle",
]);
const fixed = new Set([
  "sonicboom",
  "dragonrage",
  "seismictoss",
  "nightshade",
  "psywave",
  "superfang",
  "endeavor",
  "counter",
  "mirrorcoat",
  "metalburst",
  "bide",
  "fissure",
  "guillotine",
  "horndrill",
  "sheercold",
]);
function resolveMove(slot: Slot) {
  const typed = /^hidden power (\w+)$/i.exec(slot.name.trim());
  const move = getMove(typed ? "Hidden Power" : slot.name);
  return {
    move,
    hidden: slot.hidden ?? typed?.[1],
    fixed: !!move && fixed.has(move.id),
  };
}

export function attackStat(slot: Slot) {
  const { move, fixed } = resolveMove(slot);
  if (!move || fixed || move.category === "Status") return undefined;
  return move.category === "Physical" ? 1 : 3;
}

export function matchup(
  slot: Slot,
  from: string[],
  to: string[],
  chart?: TypeChart,
  attacker?: Battler,
  defender?: Battler,
) {
  const { move, hidden, fixed: constant } = resolveMove(slot);
  const type =
    move?.id === "hiddenpower"
      ? hidden?.toUpperCase()
      : move?.type.toUpperCase();
  const base = {
    move,
    type,
    stab: false,
    multiplier: undefined as number | undefined,
    blocked: "",
    fixed: constant,
  };
  if (!move || move.category === "Status" || !type || variableType.has(move.id))
    return base;
  const value =
    chart &&
    incomingEffectiveness(to, chart)?.find((m) => m.type === type)?.multiplier;
  if (value === undefined) return base;
  const abilityBlock = immunity(type, value, defender, attacker);
  const blocked =
    abilityBlock === "Wonder Guard" && move.id === "firefang"
      ? ""
      : abilityBlock;
  return {
    ...base,
    stab: !constant && from.includes(type),
    blocked,
    multiplier: blocked || !value ? 0 : constant ? undefined : value,
  };
}

export function knockoutChance(
  damage: { high: number; critical: number } | null,
  hp: number,
  pp?: number,
) {
  if (!damage || hp <= 0 || pp === 0) return null;
  if (damage.high >= hp) return "normal";
  return damage.critical >= hp ? "critical" : null;
}

function effectivePower(move: ReferenceMove, from: Battler, to: Battler) {
  const power = move.power;
  switch (move.id) {
    case "brine":
      return to.hp * 2 <= to.stats[0] ? power * 2 : power;
    case "waterspout":
    case "eruption":
      return Math.max(1, Math.floor((power * from.hp) / from.stats[0]));
    case "facade":
      // In Gen IV the physical burn penalty still applies after doubling.
      return ["Burn", "Poison", "Toxic", "Paralysis"].includes(condition(from))
        ? power * 2
        : power;
    case "wakeupslap":
      return condition(to) === "Sleep" ? power * 2 : power;
    case "smellingsalts":
      return condition(to) === "Paralysis" ? power * 2 : power;
    default:
      return power;
  }
}

// The selected target is already counted. A living partner can add another
// target to Surf or Earthquake even if the second opposing slot is empty.
export function spreadTargets(
  move: ReferenceMove,
  partner?: Battler,
  otherFoe?: Battler,
) {
  const ally = move.target === "allAdjacent" && !!partner?.hp;
  const both =
    (move.target === "allAdjacent" || move.target === "allAdjacentFoes") &&
    !!otherFoe?.hp;
  return { ally, both, spread: ally || both };
}

// Estimate one hit at current HP and status, independent of turn order.
export function referenceRoll(
  move: ReferenceMove,
  from: Battler,
  to: Battler,
  chart: TypeChart,
  spread = false,
) {
  if (
    !move.power ||
    move.category === "Status" ||
    variableType.has(move.id) ||
    fixed.has(move.id) ||
    [
      "explosion",
      "selfdestruct",
      "assurance",
      "avalanche",
      "revenge",
      "payback",
      "pursuit",
      "triplekick",
      "rollout",
      "iceball",
      "furycutter",
      "stomp",
      "doublehit",
    ].includes(move.id)
  )
    return null;
  const attackTypes = battleTypes(from),
    defendTypes = battleTypes(to);
  const hit = matchup(
    { name: move.name },
    attackTypes,
    defendTypes,
    chart,
    from,
    to,
  );
  if (!hit.type || !hit.multiplier || !from.hp || !to.hp) return null;
  const physical = move.category === "Physical",
    a = physical ? 1 : 3,
    d = physical ? 2 : 4;
  const row = chart[hit.type];
  const power = effectivePower(move, from, to);
  const boost = doubledStat(from);
  const roll = (crit: boolean, percent: number) => {
    const atk = effectiveStat(
      from,
      a,
      crit ? Math.max(0, from.stages[a]) : from.stages[a],
      boost,
    );
    const def = stageValue(
      to.stats[d],
      crit ? Math.min(0, to.stages[d]) : to.stages[d],
    );
    let amount = Math.floor(
      ((Math.floor((2 * from.level) / 5) + 2) * power * atk) / 50 / def,
    );
    if (physical && from.status & 16) amount = Math.floor(amount / 2);
    if (spread) amount = Math.floor((amount * 3) / 4);
    amount = Math.floor(((amount + 2) * (crit ? 2 : 1) * percent) / 100);
    if (hit.stab) amount = Math.floor(amount * 1.5);
    for (const t of defendTypes) amount = Math.floor(amount * row[t]);
    return Math.max(1, amount);
  };
  return {
    power,
    low: roll(false, 85),
    high: roll(false, 100),
    critical: roll(true, 100),
  };
}
