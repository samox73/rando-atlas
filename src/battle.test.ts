import { it, expect } from "vitest";
import { stablePair, type Battler, type Battle, type FoeReading } from "./foe";
import {
  battleTypes,
  attackStat,
  comparisonScales,
  condition,
  defenses,
  knockoutChance,
  modifiedStats,
  matchup,
  referenceRoll,
  slots,
  spreadTargets,
} from "./battle";
import { getMove } from "./reference";
import { runTypeChart } from "./type-effectiveness";

const { chart } = runTypeChart([]);
it("flags a possible KO at the highest roll and reserves critical for crit-only KOs", () => {
  const hit = { low: 17, high: 20, critical: 40 };
  expect(knockoutChance(hit, 17, 1)).toBe("normal");
  expect(knockoutChance(hit, 20, 1)).toBe("normal");
  expect(knockoutChance(hit, 21, 1)).toBe("critical");
  expect(knockoutChance(hit, 40, 1)).toBe("critical");
  expect(knockoutChance(hit, 41, 1)).toBeNull();
  expect(knockoutChance(hit, 10, 0)).toBeNull();
  expect(knockoutChance(hit, 0, 1)).toBeNull();
  expect(knockoutChance(null, 1, 1)).toBeNull();
});
it("only highlights attacks that use a combat stat", () => {
  expect(attackStat({ name: "Tackle" })).toBe(1);
  expect(attackStat({ name: "Hidden Power Ice" })).toBe(3);
  for (const name of ["Hypnosis", "Seismic Toss", "Counter", "Unknown"]) {
    expect(attackStat({ name })).toBeUndefined();
  }
});
it("shares the higher level reference across combat stats and scales HP separately", () => {
  const a = [65, 18, 22, 24, 26, 22];
  const b = [30, 22, 32, 34, 21, 13];
  const pair = {
    player: { ...player, level: 10, stats: a },
    opponent: { ...opponent, level: 15, stats: b },
  };
  expect(comparisonScales(a, b, pair)).toEqual({ hp: 70, combat: 50 });
  expect(comparisonScales(a, b)).toEqual({ hp: 150, combat: 150 });
  pair.player.stats = [200, 80, 22, 24, 26, 22];
  expect(comparisonScales([200, 40], b, pair)).toEqual({ hp: 200, combat: 80 });
  expect(comparisonScales([200, 160], b, pair)).toEqual({
    hp: 200,
    combat: 160,
  });
});
const player: Battler = {
  species: 94,
  form: 0,
  level: 50,
  hp: 110,
  stats: [120, 100, 100, 100, 100, 100],
  stages: [0, 0, 0, 0, 0, 0],
  types: [7, 3],
  moves: [237, 58, 0, 95],
  pp: [13, 11, 0, 7],
  ivs: [31, 31, 31, 31, 31, 31],
  ability: 26,
  status: 0,
  item: 0,
};
const opponent: Battler = {
  ...player,
  species: 149,
  types: [16, 2],
  ability: 39,
};
const pair: Battle = { player, opponent };
const reading: FoeReading = {
  state: "in-battle",
  game: "HeartGold",
  species: 149,
  form: 0,
  level: 50,
  battle: pair,
};
const tracker = { shown: "149/0/50", candidate: "149/0/50", battleSince: 0 };
it("keeps duplicate species in separate slots and confirms switches", () => {
  const field = {
    ...pair,
    ally: { ...player, hp: 3 },
    opponent2: { ...opponent, hp: 9 },
  };
  const next = { ...reading, battle: field };
  expect(stablePair(pair, next, tracker)?.ally).toBeUndefined();
  expect(stablePair(field, next, tracker)?.ally?.hp).toBe(3);
  expect(stablePair(field, next, tracker)?.opponent2?.hp).toBe(9);
  expect(stablePair(field, reading, tracker)).toEqual(pair);
});
it("counts living spread targets and reduces damage before adding two", () => {
  const surf = getMove("Surf")!,
    slide = getMove("Rock Slide")!;
  const fainted = { ...opponent, hp: 0 };
  expect(spreadTargets(surf, player, fainted)).toEqual({
    spread: true,
    both: false,
    ally: true,
  });
  expect(spreadTargets(slide, player, fainted).spread).toBe(false);
  expect(spreadTargets(slide, player, opponent).both).toBe(true);
  expect(spreadTargets(surf, fainted, fainted).spread).toBe(false);
  expect(spreadTargets(getMove("Ice Beam")!, player, opponent).spread).toBe(
    false,
  );
  const target = { ...opponent, types: [0, 0] };
  expect(referenceRoll(surf, player, target, chart)?.high).toBe(43);
  expect(referenceRoll(surf, player, target, chart, true)?.high).toBe(32);
});
it("updates both battlers without navigating and rejects half of a switch", () => {
  expect(stablePair(undefined, reading, tracker)).toBeUndefined();
  expect(stablePair(pair, reading, tracker)).toEqual(pair);
  expect(
    stablePair(
      pair,
      { ...reading, battle: { player: { ...player, hp: 0 }, opponent } },
      tracker,
    )?.player.hp,
  ).toBe(0);
  expect(
    stablePair(
      pair,
      { ...reading, battle: { player: { ...player, species: 1 }, opponent } },
      tracker,
    ),
  ).toBeUndefined();
  expect(
    stablePair(pair, { ...reading, battle: undefined }, tracker),
  ).toBeUndefined();
  expect(
    stablePair(pair, reading, { ...tracker, candidate: null }),
  ).toBeUndefined();
  expect(stablePair(pair, { state: "no-emulator" }, tracker)).toBeUndefined();
});
it("maps battle types, stats and HP independently of the species log", () => {
  expect(battleTypes(opponent)).toEqual(["DRAGON", "FLYING"]);
  expect(battleTypes({ ...player, types: [10, 10] })).toEqual(["FIRE"]);
  expect(modifiedStats({ ...player, stages: [0, -2, 1, -1, 2, 6] })).toEqual([
    120, 50, 150, 66, 200, 400,
  ]);
  expect(condition({ ...player, status: 64 })).toBe("Paralysis");
  expect(condition({ ...player, status: 16, hp: 0 })).toBe("Fainted");
});
it("shows both sides' weaknesses, double resistances and immunities", () => {
  const left = defenses(battleTypes(player), chart, player, opponent)!;
  const right = defenses(battleTypes(opponent), chart, opponent, player)!;
  expect(left.groups.find((g) => g.multiplier === 2)?.types).toContain(
    "PSYCHIC",
  );
  expect(left.blocked).toEqual(["GROUND"]);
  expect(left.groups.find((g) => g.multiplier === 0)?.types).toContain(
    "GROUND",
  );
  expect(right.groups.find((g) => g.multiplier === 4)?.types).toEqual(["ICE"]);
  expect(right.groups.find((g) => g.multiplier === 0.25)?.types).toContain(
    "GRASS",
  );
  expect(defenses(["UNKNOWN"], chart)).toBeNull();
  expect(defenses(["NORMAL"])).toBeNull();
});
it("respects logged rules and accounts for known ability immunities", () => {
  const move = { name: "Earthquake" };
  const a = battleTypes(opponent),
    b = battleTypes(player);
  expect(matchup(move, a, b, chart, opponent, player).multiplier).toBe(0);
  expect(
    matchup(move, a, b, chart, { ...opponent, ability: 104 }, player)
      .multiplier,
  ).toBe(2);
  expect(
    matchup(move, a, b, chart, opponent, { ...player, item: 278 }).multiplier,
  ).toBe(2);
  const updated = runTypeChart([
    "Replaced: Ghost not very effective vs Steel => Ghost neutral vs Steel",
  ]);
  expect(
    matchup({ name: "Shadow Ball" }, b, ["STEEL"], updated.chart),
  ).toMatchObject({ stab: true, multiplier: 1 });
});
it("keeps real move slots, PP and Hidden Power, with no guessed multiplier for status or unknown types", () => {
  const s = slots(player);
  expect(s[0]).toMatchObject({ name: "Hidden Power", hidden: "Dark", pp: 13 });
  expect(s[2]).toMatchObject({ name: "Hypnosis", pp: 7 });
  expect(matchup(s[0], ["DARK"], ["PSYCHIC"], chart)).toMatchObject({
    stab: true,
    multiplier: 2,
  });
  for (const name of [
    "Hypnosis",
    "Hidden Power",
    "Night Shade",
    "Weather Ball",
    "Unknown",
  ]) {
    expect(
      matchup({ name }, ["GHOST"], ["PSYCHIC"], chart).multiplier,
    ).toBeUndefined();
  }
});
it("updates Brine damage and KO warnings at half HP", () => {
  const attacker = {
    ...opponent,
    level: 12,
    types: [14, 14],
    stats: [66, 27, 16, 48, 17, 46],
    hp: 66,
  };
  const target = {
    ...player,
    level: 19,
    types: [4, 4],
    stats: [72, 20, 24, 26, 29, 24],
    ability: 38,
  };
  const brine = (hp: number, max = 72) =>
    referenceRoll(
      getMove("Brine")!,
      attacker,
      { ...target, hp, stats: [max, ...target.stats.slice(1)] },
      chart,
    );
  expect(brine(40)).toEqual({ power: 65, low: 22, high: 28, critical: 56 });
  expect(knockoutChance(brine(40), 40)).toBe("critical");
  expect(brine(37, 73)?.power).toBe(65);
  expect(brine(36)).toEqual({ power: 130, low: 44, high: 54, critical: 108 });
  expect(knockoutChance(brine(36), 36)).toBe("normal");
});
it.each(["Eruption", "Water Spout"])(
  "scales %s by the attacker's HP",
  (name) => {
    const power = (hp: number) =>
      referenceRoll(
        getMove(name)!,
        { ...player, hp, stats: [200, 100, 100, 100, 100, 100] },
        opponent,
        chart,
      )?.power;
    expect(power(200)).toBe(150);
    expect(power(101)).toBe(75);
    expect(power(1)).toBe(1);
    expect(power(0)).toBeUndefined();
  },
);
it("uses the correct battler's status for conditional physical moves", () => {
  const hit = (name: string, source: number, target: number) =>
    referenceRoll(
      getMove(name)!,
      { ...player, status: source },
      { ...opponent, status: target },
      chart,
    )!;
  for (const status of [8, 16, 64, 128])
    expect(hit("Facade", status, 0).power).toBe(140);
  expect(hit("Facade", 1, 16).power).toBe(70);
  expect(hit("Facade", 16, 0).high).toBe(hit("Facade", 0, 0).high);
  expect(hit("Wake-Up Slap", 0, 3).power).toBe(120);
  expect(hit("Wake-Up Slap", 3, 0).power).toBe(60);
  expect(hit("Smelling Salts", 0, 64).power).toBe(120);
  expect(hit("Smelling Salts", 64, 0).power).toBe(60);
});
it.each([37, 74])(
  "applies ability %i to physical Attack for stats, crits and KOs",
  (ability) => {
    const mon = {
      ...player,
      species: 5,
      types: [10, 10],
      ability,
      stages: [0, -1, 0, 0, 0, 0],
    };
    const target = { ...opponent, types: [0, 0], hp: 42 };
    const plain = { ...mon, ability: 0 };
    expect(modifiedStats(mon)[1]).toBe(132);
    expect(modifiedStats(mon, false)).toEqual(modifiedStats(plain));
    const slash = getMove("Slash")!;
    const damage = referenceRoll(slash, mon, target, chart);
    expect(damage).toMatchObject({ high: 42, critical: 126 });
    expect(knockoutChance(damage, target.hp)).toBe("normal");
    expect(
      knockoutChance(referenceRoll(slash, plain, target, chart), target.hp),
    ).toBe("critical");
    const special = getMove("Flamethrower")!;
    expect(referenceRoll(special, mon, target, chart)).toEqual(
      referenceRoll(special, plain, target, chart),
    );
    expect(referenceRoll(slash, target, mon, chart)).toEqual(
      referenceRoll(slash, target, plain, chart),
    );
  },
);
it("estimates ordinary hits and skips unsupported moves and immunities", () => {
  const ice = getMove("Ice Beam")!;
  expect(referenceRoll(ice, player, opponent, chart)).toEqual({
    power: 95,
    low: 144,
    high: 172,
    critical: 344,
  });
  expect(
    referenceRoll(getMove("Earthquake")!, opponent, player, chart),
  ).toBeNull();
  expect(referenceRoll(getMove("Flail")!, player, opponent, chart)).toBeNull();
  expect(referenceRoll(ice, player, { ...opponent, hp: 0 }, chart)).toBeNull();
});
