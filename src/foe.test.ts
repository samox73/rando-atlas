import { expect, it } from "vitest";
import {
  foeName,
  idleTracker,
  settleMs,
  trackFoe,
  type FoeReading,
} from "./foe";

const pokemon = [
  { id: 1, name: "BULBASAUR" },
  { id: 29, name: "NIDORAN♀" },
  { id: 32, name: "NIDORAN♂" },
  { id: 386, name: "DEOXYS" },
  { id: 494, name: "DEOXYS-A" },
  { id: 479, name: "ROTOM" },
  { id: 503, name: "ROTOM-Fr" },
];

it("maps National Dex species and forms to the log's names", () => {
  expect(foeName(pokemon, 29, 0)).toBe("NIDORAN♀");
  expect(foeName(pokemon, 32, 0)).toBe("NIDORAN♂");
  expect(foeName(pokemon, 386, 1)).toBe("DEOXYS-A");
  expect(foeName(pokemon, 479, 3)).toBe("ROTOM-Fr");
  // A form missing from the log falls back to the base species.
  expect(foeName(pokemon, 386, 3)).toBe("DEOXYS");
  expect(foeName(pokemon, 1, 7)).toBe("BULBASAUR");
  expect(foeName(pokemon, 0, 0)).toBeNull();
  expect(foeName(pokemon, 494, 0)).toBeNull();
  expect(foeName(pokemon, 25, 0)).toBeNull();
});

const battle = (species: number, level = 10): FoeReading => ({
  state: "in-battle",
  game: "HeartGold (US)",
  species,
  form: 0,
  level,
});
const idle: FoeReading = { state: "not-in-battle", game: "HeartGold (US)" };

function run(readings: [number, FoeReading][]) {
  let tracker = idleTracker;
  const opened: number[] = [];
  for (const [now, reading] of readings) {
    const step = trackFoe(tracker, reading, now);
    tracker = step.tracker;
    if (step.open) opened.push(step.open.species);
  }
  return opened;
}

it("opens a foe once the battle has settled and two polls agree", () => {
  expect(
    run([
      [0, battle(76)], // stale data from the previous battle
      [500, battle(1)],
      [settleMs, battle(1)],
      [settleMs + 500, battle(1)],
      [settleMs + 1000, battle(1)],
    ]),
  ).toEqual([1]);
});

it("opens a switched-in foe and resets between battles", () => {
  expect(
    run([
      [0, battle(1)],
      [1000, battle(1)],
      [1500, battle(1)],
      [2000, battle(29)],
      [2500, battle(29)],
      [3000, idle],
      [3500, battle(1)],
      [4500, battle(1)],
      [5000, battle(1)],
    ]),
  ).toEqual([1, 29, 1]);
});

it("ignores implausible readings", () => {
  expect(
    run([
      [0, battle(0)],
      [1000, battle(0)],
      [1500, battle(0)],
      [2000, battle(600)],
      [2500, battle(600)],
      [3000, battle(1, 0)],
      [3500, battle(1, 0)],
    ]),
  ).toEqual([]);
});

it("recognizes a same-species switch only after two readings at the new level", () => {
  expect(
    run([
      [0, battle(1)],
      [1000, battle(1)],
      [1500, battle(1)],
      [2000, battle(1, 25)],
      [2500, battle(1)],
      [3000, battle(1, 30)],
      [3500, battle(1, 30)],
    ]),
  ).toEqual([1, 1]);
});
