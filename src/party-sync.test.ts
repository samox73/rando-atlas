import { describe, expect, it } from "vitest";
import type { PartyReading } from "./party-coverage";
import {
  PartySync,
  diffIsEmpty,
  interpretReading,
  partyDiff,
  type PartyState,
  type SyncEvent,
} from "./party-sync";

const pokemon = [
  { id: 1, name: "BULBASAUR" },
  { id: 4, name: "CHARMANDER" },
  { id: 7, name: "SQUIRTLE" },
];
// Move numbers: 33 Tackle, 52 Ember, 55 Water Gun.
const mon = (species: number, moves = [33, 0, 0, 0]) => ({
  species,
  form: 0,
  level: 5,
  moves,
  ivs: [0, 0, 0, 0, 0, 0],
});
const party = (
  ...members: ReturnType<typeof mon>[]
): Extract<PartyReading, { state: "party" }> => ({
  state: "party",
  game: "HeartGold (US)",
  count: members.length,
  members,
});

describe("interpretReading", () => {
  it("accepts a complete party of known species", () => {
    const r = interpretReading(party(mon(1), mon(4, [52, 33, 0, 0])), pokemon);
    expect(r.ok && r.party).toEqual(["BULBASAUR", "CHARMANDER"]);
    expect(r.ok && r.moves.CHARMANDER).toEqual(["Ember", "Tackle", "", ""]);
  });

  it("rejects disconnected, empty, incomplete and unknown readings", () => {
    expect(interpretReading({ state: "no-emulator" }, pokemon).ok).toBe(false);
    expect(interpretReading(party(), pokemon).ok).toBe(false);
    const incomplete = { ...party(mon(1)), count: 2 };
    const r = interpretReading(incomplete, pokemon);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/only 1 of 2/);
    expect(interpretReading(party(mon(1), mon(250)), pokemon).ok).toBe(false);
  });
});

describe("partyDiff", () => {
  it("lists joins, departures and changed move slots", () => {
    const from: PartyState = {
      party: ["BULBASAUR", "SQUIRTLE"],
      moves: { BULBASAUR: ["Tackle", "Growl", "", ""] },
    };
    const to: PartyState = {
      party: ["BULBASAUR", "CHARMANDER"],
      moves: { BULBASAUR: ["Tackle", "Vine Whip", "", ""], CHARMANDER: [] },
    };
    const d = partyDiff(from, to);
    expect(d.added).toEqual(["CHARMANDER"]);
    expect(d.removed).toEqual(["SQUIRTLE"]);
    expect(d.moves).toEqual([
      { pokemon: "BULBASAUR", slot: 1, from: "Growl", to: "Vine Whip" },
    ]);
    expect(diffIsEmpty(partyDiff(from, from))).toBe(true);
  });
});

/** A party store like SavedPokemon's: hand edits bump the revision and pause. */
function harness(read: () => Promise<PartyReading>) {
  const store = {
    state: { party: [] as string[], moves: {} as Record<string, string[]> },
    live: true,
    revision: 0,
    events: [] as SyncEvent[],
    edit(next: PartyState) {
      store.revision++;
      store.live = false;
      store.state = next;
    },
  };
  const sync = new PartySync({
    read,
    pokemon: () => pokemon,
    revision: () => store.revision,
    apply: (s) => {
      if (store.live) store.state = s;
    },
    report: (e) => store.events.push(e),
    now: () => 1000,
  });
  return { store, sync };
}
const deferred = () => {
  let resolve!: (r: PartyReading) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<PartyReading>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};

describe("PartySync", () => {
  it("applies usable readings while live", async () => {
    const { store, sync } = harness(async () => party(mon(1)));
    await sync.poll();
    expect(store.state.party).toEqual(["BULBASAUR"]);
    expect(store.events[0]).toMatchObject({ kind: "read", at: 1000 });
  });

  it("drops a delayed reading after a hand edit, then keeps the edits", async () => {
    const pending = deferred();
    let reads = 0;
    const { store, sync } = harness(() => {
      reads++;
      return reads === 1 ? pending.promise : Promise.resolve(party(mon(1), mon(4)));
    });
    store.state = { party: ["BULBASAUR", "CHARMANDER"], moves: {} };
    const first = sync.poll();
    // Edit a move and remove a member while the read is pending.
    store.edit({
      party: ["BULBASAUR"],
      moves: { BULBASAUR: ["Tackle", "Vine Whip", "", ""] },
    });
    pending.resolve(party(mon(1), mon(4)));
    await first;
    expect(store.events).toEqual([]); // stale: ignored entirely
    // Several polling intervals later the edits are still there.
    for (let i = 0; i < 3; i++) await sync.poll();
    expect(store.state).toEqual({
      party: ["BULBASAUR"],
      moves: { BULBASAUR: ["Tackle", "Vine Whip", "", ""] },
    });
    // The readings are still reported, for the resume preview.
    expect(store.events.at(-1)).toMatchObject({
      kind: "read",
      party: ["BULBASAUR", "CHARMANDER"],
    });
  });

  it("runs one request at a time and ignores repeats", async () => {
    const pending = deferred();
    let reads = 0;
    const { sync } = harness(() => {
      reads++;
      return pending.promise;
    });
    const a = sync.poll();
    void sync.poll();
    void sync.poll();
    expect(reads).toBe(1);
    pending.resolve(party(mon(1)));
    await a;
    await sync.poll();
    expect(reads).toBe(2);
  });

  it("drops responses pending when invalidated (pause, run switch, unmount)", async () => {
    const pending = deferred();
    const { store, sync } = harness(() => pending.promise);
    const p = sync.poll();
    sync.invalidate();
    pending.resolve(party(mon(7)));
    await p;
    expect(store.state.party).toEqual([]);
    expect(store.events).toEqual([]);
  });

  it("keeps the previous party on failed, incomplete or disconnected reads", async () => {
    const readings: (PartyReading | Error)[] = [
      new Error("access denied"),
      { ...party(mon(1)), count: 3 },
      { state: "no-emulator" },
    ];
    const { store, sync } = harness(async () => {
      const r = readings.shift()!;
      if (r instanceof Error) throw r;
      return r;
    });
    store.state = { party: ["SQUIRTLE"], moves: { SQUIRTLE: ["Water Gun"] } };
    for (let i = 0; i < 3; i++) await sync.poll();
    expect(store.state.party).toEqual(["SQUIRTLE"]);
    expect(store.events.map((e) => e.kind)).toEqual([
      "error",
      "unusable",
      "unusable",
    ]);
  });
});
