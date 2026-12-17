// Reading the party from DeSmuME without overwriting hand edits.
import {
  describePartyReading,
  partyFromReading,
  type PartyReading,
} from "./party-coverage";

export type PartyState = {
  party: string[];
  moves: Record<string, string[]>;
};

export type Interpreted =
  | ({ ok: true; note: string } & PartyState)
  | { ok: false; message: string };

/** A reading the party can be replaced with, or why it cannot. Failed, empty,
 * incomplete and unknown-species readings are unusable: the previous party is
 * kept. */
export function interpretReading(
  reading: PartyReading,
  pokemon: { id: number; name: string }[],
): Interpreted {
  if (reading.state !== "party")
    return { ok: false, message: describePartyReading(reading) };
  const { members } = reading;
  if (!members.length)
    return {
      ok: false,
      message: `${reading.game}: no Pokémon read yet. Keeping the previous party.`,
    };
  if (reading.count !== undefined && members.length < reading.count)
    return {
      ok: false,
      message: `${reading.game}: only ${members.length} of ${reading.count} party records could be read (the game may be writing them). Keeping the previous party.`,
    };
  const { party, moves } = partyFromReading(members, pokemon);
  const known = members.filter((m) =>
    partyFromReading([m], pokemon).party.length,
  ).length;
  if (known < members.length)
    return {
      ok: false,
      message: `${reading.game}: ${members.length - known} species not in this log. Keeping the previous party.`,
    };
  const repeated = members.length - party.length;
  return {
    ok: true,
    party,
    moves,
    note:
      describePartyReading(reading) +
      (repeated ? ` · ${repeated} repeated species shown once` : ""),
  };
}

export type PartyDiff = {
  added: string[];
  removed: string[];
  moves: { pokemon: string; slot: number; from: string; to: string }[];
};

/** What replacing `from` with `to` changes, for members kept in both. */
export function partyDiff(from: PartyState, to: PartyState): PartyDiff {
  const slots = (s: PartyState, name: string) =>
    Array.from({ length: 4 }, (_, i) => s.moves[name]?.[i] ?? "");
  return {
    added: to.party.filter((n) => !from.party.includes(n)),
    removed: from.party.filter((n) => !to.party.includes(n)),
    moves: to.party
      .filter((n) => from.party.includes(n))
      .flatMap((pokemon) => {
        const a = slots(from, pokemon);
        const b = slots(to, pokemon);
        return a.flatMap((m, slot) =>
          m.trim() === b[slot].trim()
            ? []
            : [{ pokemon, slot, from: m, to: b[slot] }],
        );
      }),
  };
}

export const diffIsEmpty = (d: PartyDiff) =>
  !d.added.length && !d.removed.length && !d.moves.length;

export type SyncEvent =
  | ({ kind: "read"; at: number; note: string } & PartyState)
  | { kind: "unusable"; message: string }
  | { kind: "error"; message: string };

/**
 * Polls the emulator one request at a time. A response is dropped if the party
 * was edited by hand or the sync was invalidated (paused, run switched,
 * unmounted) while it was pending.
 */
export class PartySync {
  private generation = 0;
  private pending = -1;
  constructor(
    private deps: {
      read: () => Promise<PartyReading>;
      pokemon: () => { id: number; name: string }[];
      /** Changes on every hand edit and every resume or restore. */
      revision: () => number;
      /** Applies a usable reading; the caller skips it while edits are kept. */
      apply: (state: PartyState) => void;
      report: (event: SyncEvent) => void;
      now?: () => number;
    },
  ) {}

  /** Drops responses still pending. */
  invalidate() {
    this.generation++;
    this.pending = -1;
  }

  async poll() {
    if (this.pending === this.generation) return; // one request at a time
    const token = this.generation;
    const revision = this.deps.revision();
    const fresh = () =>
      token === this.generation && revision === this.deps.revision();
    this.pending = token;
    let reading: PartyReading;
    try {
      reading = await this.deps.read();
    } catch (e) {
      if (fresh())
        this.deps.report({
          kind: "error",
          message: `Could not read DeSmuME: ${String(e)}. Keeping the previous party.`,
        });
      return;
    } finally {
      if (this.pending === token) this.pending = -1;
    }
    if (!fresh()) return;
    const result = interpretReading(reading, this.deps.pokemon());
    if (!result.ok) {
      this.deps.report({ kind: "unusable", message: result.message });
      return;
    }
    const { party, moves, note } = result;
    this.deps.report({
      kind: "read",
      party,
      moves,
      note,
      at: (this.deps.now ?? Date.now)(),
    });
    this.deps.apply({ party, moves });
  }
}
