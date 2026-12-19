import { useState, useLayoutEffect, useRef } from "react";
import { type Entity, type Pokemon, statNames } from "./model";
import type { Battle, Battler } from "./foe";
import { PokemonSprite } from "./PokemonSprite";
import { effectOf, multiplierText, type TypeChart } from "./type-effectiveness";
import {
  abilityName,
  attackStat,
  battleTypes,
  comparisonScales,
  condition,
  defenses,
  doubledStat,
  heldItem,
  knockoutChance,
  matchup,
  modifiedStats,
  prettyType,
  referenceRoll,
  slots,
  spreadTargets,
} from "./battle";

export type BattleData = {
  foe: Pokemon;
  level?: number;
  chart?: TypeChart;
  live?: { player: Pokemon; pair: Battle; ally?: Pokemon; opponent2?: Pokemon };
  team: { pokemon: Pokemon; moves: string[] }[];
};
type Open = (entity: Entity) => void;
type Side = {
  pokemon: Pokemon;
  mon?: Battler;
  partner?: Battler;
  types: string[];
  level?: number;
  moves: ReturnType<typeof slots>;
  source: string;
  reveal: boolean;
};

function FieldSlots({
  first,
  second,
  selected,
  onSelect,
  label,
}: {
  first: [Pokemon, Battler];
  second?: [Pokemon, Battler];
  selected: number;
  onSelect: (slot: number) => void;
  label: string;
}) {
  return (
    <div className="field-slots" role="group" aria-label={label}>
      {[first, second].map((entry, i) => {
        if (!entry) return null;
        const [pokemon, mon] = entry;
        return (
          <button
            key={i}
            aria-pressed={selected === i}
            onClick={() => onSelect(i)}
          >
            <span>
              {i + 1} · {prettyType(pokemon.name)}
            </span>
            <strong>{mon.hp ? mon.hp + "/" + mon.stats[0] : "Fainted"}</strong>
            <div className="hp-track">
              <i style={{ width: (100 * mon.hp) / mon.stats[0] + "%" }} />
            </div>
          </button>
        );
      })}
    </div>
  );
}

function Identity({
  side,
  open,
  own,
}: {
  side: Side;
  open: Open;
  own: boolean;
}) {
  const { pokemon, types, mon, level } = side;
  const status = mon && condition(mon);
  const a = mon && abilityName(mon);
  const ratio = mon ? mon.hp / mon.stats[0] : 0;
  return (
    <section className="battle-side">
      <div className="battle-id">
        <PokemonSprite pokemon={pokemon} large />
        <div>
          <div className="battle-label">
            {own ? "Yours" : "Opponent"} {level && " · Lv. " + level}
          </div>
          <h2>
            <button
              onClick={() => open({ kind: "pokemon", key: pokemon.name })}
            >
              {prettyType(pokemon.name)}
            </button>
          </h2>
          <div className="badges">
            {types.map((t) => (
              <span key={t} className={"type type-" + t.toLowerCase()}>
                {prettyType(t)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {mon ? (
        <div className="battle-health">
          <div className="hp-track">
            <i
              style={{
                width: ratio * 100 + "%",
                background:
                  ratio <= 0.2
                    ? "var(--red)"
                    : ratio <= 0.5
                      ? "var(--yellow)"
                      : "var(--accent)",
              }}
            />
          </div>
          <b>
            {mon.hp} / {mon.stats[0]} HP
          </b>
          {status && <strong>{status}</strong>}
        </div>
      ) : (
        <small>HP unavailable</small>
      )}
      <div className="battle-ability">
        {side.reveal && mon ? (
          <>
            {a ? (
              <button onClick={() => open({ kind: "ability", key: a })}>
                {a}
              </button>
            ) : (
              "No ability"
            )}
            {doubledStat(mon) === 1 && <span className="up"> · 2× Attack</span>}
            {" · "}
            {heldItem(mon)}
          </>
        ) : (
          <>
            Possible ·{" "}
            {pokemon.abilities.filter(Boolean).map((ability, i) => (
              <button
                key={i}
                onClick={() => open({ kind: "ability", key: ability })}
              >
                {ability}
              </button>
            ))}
          </>
        )}
      </div>
    </section>
  );
}

function Matchups({
  side,
  chart,
  target,
}: {
  side: Side;
  chart?: TypeChart;
  target?: Side;
}) {
  const defense = defenses(
    side.types,
    chart,
    side.reveal ? side.mon : undefined,
    target?.reveal ? target.mon : undefined,
  );
  const groups = defense?.groups;
  return (
    <section className="battle-defense">
      <h3>Weaknesses</h3>
      {!groups ? (
        <small>Chart unavailable</small>
      ) : (
        <>
          {!groups.some((g) => g.multiplier > 1) && <small>None by type</small>}
          {groups.filter((g) => g.multiplier > 1).map(group)}
          <h3>Resistances & immunities</h3>
          {!groups.some((g) => g.multiplier < 1) && <small>None by type</small>}
          {groups.filter((g) => g.multiplier < 1).map(group)}
          {defense && defense.blocked.length > 0 && side.mon && (
            <small className="up">
              {abilityName(side.mon)} ·{" "}
              {defense.blocked.map(prettyType).join(", ")} immunity
            </small>
          )}
        </>
      )}
    </section>
  );
}
function group({ types, multiplier }: { types: string[]; multiplier: number }) {
  return (
    <div
      key={multiplier}
      className={"battle-group eff-" + effectOf(multiplier)}
      data-multiplier={multiplier}
    >
      <span className="mult">{multiplierText(multiplier)}</span>
      <div className="badges">
        {types.map((t) => (
          <span key={t} className={"type type-" + t.toLowerCase()}>
            {prettyType(t)}
          </span>
        ))}
      </div>
    </div>
  );
}

type MoveSelection = { own: boolean; index: number } | null;
function StatComparison({
  left,
  right,
  live,
  selection,
}: {
  left: Side;
  right: Side;
  live?: Battle;
  selection: MoveSelection;
}) {
  const values = (s: Side) =>
    live && s.mon ? modifiedStats(s.mon, s.reveal) : s.pokemon.stats;
  const a = values(left),
    b = values(right);
  const delta = a[5] - b[5];
  const scales = comparisonScales(a, b, live);
  const slot =
    selection && (selection.own ? left : right).moves[selection.index];
  const attack = slot ? attackStat(slot) : undefined;
  const defense = attack && attack + 1;
  const yours = selection?.own ? attack : defense;
  const theirs = selection?.own ? defense : attack;
  const bar = (side: Side, i: number, n: number, highlight: boolean) => {
    const raw = live && side.mon ? side.mon.stats[i] : n;
    const scale = i === 0 ? scales.hp : scales.combat;
    return (
      <div className={highlight ? "stat-highlight" : ""}>
        <i style={{ width: (Math.min(raw, n) / scale) * 100 + "%" }} />
        {raw !== n && (
          <i
            className={raw < n ? "gain" : "loss"}
            style={{ width: (Math.abs(n - raw) / scale) * 100 + "%" }}
          />
        )}
      </div>
    );
  };
  const value = (side: Side, i: number, n: number) => {
    const stage = live && side.mon?.stages[i];
    return (
      <b>
        {stage ? (
          <em className={stage > 0 ? "up" : "down"}>
            {stage > 0 ? "+" : ""}
            {stage}
          </em>
        ) : null}
        {n}
      </b>
    );
  };
  return (
    <section className="battle-stats" aria-label="Stat comparison">
      <div className="stat-caption">
        <h3>
          {live ? "Battle stats · stages applied" : "Randomized base stats"}
        </h3>
        {yours && theirs ? (
          <strong aria-live="polite">
            Your {statNames[yours]} {a[yours]} vs foe {statNames[theirs]}{" "}
            {b[theirs]}
          </strong>
        ) : (
          live && (
            <strong>
              {!left.mon?.hp || !right.mon?.hp
                ? "Fainted"
                : delta === 0
                  ? "Speed tied"
                  : (delta > 0 ? "Your" : "Foe") + " Speed +" + Math.abs(delta)}
            </strong>
          )
        )}
      </div>
      {statNames.map((name, i) => {
        const diff = a[i] - b[i];
        return (
          <div key={name} className="versus-stat">
            {value(left, i, a[i])}
            {bar(left, i, a[i], i === yours)}
            <span>
              {i === 0 && live ? "Max HP" : name}
              <strong
                title="Your stat minus the opponent’s"
                className={diff > 0 ? "up" : diff < 0 ? "down" : ""}
              >
                {diff > 0 ? "+" : ""}
                {diff}
              </strong>
            </span>
            {bar(right, i, b[i], i === theirs)}
            {value(right, i, b[i])}
          </div>
        );
      })}
    </section>
  );
}

function Moves({
  side,
  target,
  chart,
  open,
  own,
  rolls,
  onHover,
  onFocus,
}: {
  side: Side;
  target: Side;
  chart?: TypeChart;
  open: Open;
  own: boolean;
  rolls: boolean;
  onHover: (selection: MoveSelection) => void;
  onFocus: (selection: MoveSelection) => void;
}) {
  return (
    <section className="battle-moves">
      <h3>{side.source}</h3>
      {!side.moves.length && <small>No recorded moves</small>}
      {side.moves.map((slot, i) => {
        const result = matchup(
          slot,
          side.types,
          target.types,
          chart,
          side.reveal ? side.mon : undefined,
          target.reveal ? target.mon : undefined,
        );
        const { move, multiplier, blocked, stab, type } = result;
        const targets =
          move && side.mon && target.mon
            ? spreadTargets(move, side.partner, target.partner)
            : undefined;
        const partnerHit =
          targets?.ally && side.partner
            ? matchup(
                slot,
                side.types,
                battleTypes(side.partner),
                chart,
                side.reveal ? side.mon : undefined,
                side.reveal ? side.partner : undefined,
              )
            : undefined;
        const damage =
          rolls && move && side.mon && target.mon && chart
            ? referenceRoll(move, side.mon, target.mon, chart, targets?.spread)
            : null;
        const ko = knockoutChance(damage, target.mon?.hp ?? 0, slot.pp);
        const strong =
          multiplier !== undefined &&
          multiplier !== 1 &&
          (own ? multiplier > 1 : multiplier < 1);
        const weak = multiplier !== undefined && multiplier !== 1 && !strong;
        return (
          <div
            key={i}
            onMouseEnter={() => onHover({ own, index: i })}
            onMouseLeave={() => onHover(null)}
            onFocus={() => {
              onHover(null);
              onFocus({ own, index: i });
            }}
            onBlur={() => onFocus(null)}
            className={"battle-move" + (slot.pp === 0 ? " exhausted" : "")}
            data-ko={ko ? (own ? "outgoing-" : "incoming-") + ko : undefined}
          >
            <div>
              {move ? (
                <button onClick={() => open({ kind: "move", key: move.name })}>
                  {move.name}
                </button>
              ) : (
                slot.name
              )}
              {stab && <small title="Same-type attack bonus">STAB</small>}
              {ko && (
                <span className="ko-label">
                  {ko === "normal" ? "Possible KO" : "Crit-only KO"}
                </span>
              )}
              <b className={strong ? "up" : weak ? "down" : ""}>
                {multiplier !== undefined
                  ? multiplierText(multiplier)
                  : move?.category === "Status"
                    ? "Status"
                    : result.fixed
                      ? "Special rule"
                      : "?"}
              </b>
            </div>
            <small>
              {[
                type && prettyType(type),
                move?.category !== "Status" && move?.category,
                slot.pp != null && slot.pp + " PP",
                targets?.both && (own ? "Both foes" : "Both allies"),
                partnerHit &&
                  (own ? "Ally" : "Foe’s ally") +
                    (partnerHit.multiplier === undefined
                      ? " targeted"
                      : " " + multiplierText(partnerHit.multiplier)),
                damage &&
                  move &&
                  damage.power !== move.power &&
                  `${move.power} → ${damage.power} BP`,
                move?.priority &&
                  "Priority " + (move.priority > 0 ? "+" : "") + move.priority,
                blocked,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            {damage && (
              <small className="battle-roll">
                ~{damage.low}–{damage.high} HP · Crit up to ~{damage.critical}
              </small>
            )}
          </div>
        );
      })}
    </section>
  );
}

export function BattleAssistant({
  data,
  open,
  reveal,
  onRevealChange,
  rolls,
  onRollsChange,
}: {
  data: BattleData;
  open: Open;
  reveal: boolean;
  onRevealChange: (enabled: boolean) => void;
  rolls: boolean;
  onRollsChange: (enabled: boolean) => void;
}) {
  const { live, team, chart } = data;
  const [ownSlot, setOwnSlot] = useState(0);
  const [foeSlot, setFoeSlot] = useState(0);
  const field = live?.pair;
  const ally = live?.ally && field?.ally;
  const foe2 = live?.opponent2 && field?.opponent2;
  const doubles = !!(ally || foe2);
  const useAlly = !!ally && ownSlot === 1;
  const useFoe2 = !!foe2 && foeSlot === 1;
  const firstAlive = !!field?.player.hp,
    foeAlive = !!field?.opponent.hp;
  const allyAlive = !!ally?.hp,
    foe2Alive = !!foe2?.hp;
  useLayoutEffect(() => {
    if (firstAlive !== allyAlive) setOwnSlot(firstAlive ? 0 : 1);
  }, [firstAlive, allyAlive]);
  useLayoutEffect(() => {
    if (foeAlive !== foe2Alive) setFoeSlot(foeAlive ? 0 : 1);
  }, [foeAlive, foe2Alive]);
  const foe = (useFoe2 && live?.opponent2) || data.foe;
  const [preview, setPreview] = useState("");
  const [base, setBase] = useState(false);
  const [hovered, setHovered] = useState<MoveSelection>(null);
  const [focused, setFocused] = useState<MoveSelection>(null);
  const bench = team.find((t) => t.pokemon.name === preview);
  const own = bench?.pokemon ?? (useAlly ? live?.ally : live?.player);
  const player = bench ? undefined : useAlly ? ally : field?.player;
  const opponent = useFoe2 ? foe2 : field?.opponent;
  const foeLevel = opponent?.level ?? data.level;
  const right: Side = {
    pokemon: foe,
    mon: opponent,
    partner: useFoe2 ? field?.opponent : field?.opponent2,
    level: foeLevel,
    types: opponent ? battleTypes(opponent) : foe.types,
    reveal,
    moves:
      reveal && opponent
        ? slots(opponent)
        : foe.moves
            .filter(
              (m) =>
                m.level !== null &&
                (foeLevel === undefined || m.level <= foeLevel),
            )
            .slice(-4)
            .map((m) => ({ name: m.name })),
    source: reveal && opponent ? "Foe moves · live" : "Foe learnset · possible",
  };
  const left: Side | undefined = own
    ? {
        pokemon: own,
        mon: player,
        partner: useAlly ? field?.player : field?.ally,
        level: player?.level,
        types: player ? battleTypes(player) : own.types,
        reveal: true,
        moves: player
          ? slots(player)
          : (bench?.moves ?? []).filter(Boolean).map((name) => ({ name })),
        source: player ? "Your moves · live" : "Saved moves",
      }
    : undefined;
  const actual = !!player && !!opponent && !base;
  const pane = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    pane.current?.scrollTo(0, 0);
  }, [own?.name, foe.name, foeLevel, useAlly, useFoe2]);
  const canRoll = actual && reveal && !!chart && !!player.hp && !!opponent.hp;
  return (
    <div className="battle-view foe-report" ref={pane}>
      <div className="battle-controls">
        <select
          aria-label="Compare party member"
          value={bench ? preview : ""}
          onChange={(e) => setPreview(e.target.value)}
        >
          <option value="">
            {live ? "Follow active Pokémon" : "Choose party member"}
          </option>
          {team.map((t) => (
            <option key={t.pokemon.name} value={t.pokemon.name}>
              Preview · {prettyType(t.pokemon.name)}
            </option>
          ))}
        </select>
        {live && (
          <label>
            <input
              type="checkbox"
              checked={reveal}
              onChange={(e) => onRevealChange(e.target.checked)}
            />{" "}
            Reveal foe moves, item & ability
          </label>
        )}
        {player && (
          <label>
            <input
              type="checkbox"
              checked={base}
              onChange={(e) => setBase(e.target.checked)}
            />{" "}
            Base stats
          </label>
        )}
      </div>
      {doubles && live && field && (
        <div className="battle-grid battle-field">
          <FieldSlots
            label="Your side"
            first={[live.player, field.player]}
            second={ally && live.ally ? [live.ally, ally] : undefined}
            selected={bench ? -1 : Number(useAlly)}
            onSelect={(i) => {
              setPreview("");
              setOwnSlot(i);
            }}
          />
          <FieldSlots
            label="Opposing side"
            first={[data.foe, field.opponent]}
            second={foe2 && live.opponent2 ? [live.opponent2, foe2] : undefined}
            selected={Number(useFoe2)}
            onSelect={setFoeSlot}
          />
        </div>
      )}
      {bench && (
        <div className="battle-note">
          Previewing saved party data.{" "}
          <button onClick={() => setPreview("")}>Return to active</button>
        </div>
      )}
      <div className="battle-grid">
        {left ? (
          <Identity side={left} open={open} own />
        ) : (
          <p className="battle-wait">
            Active Pokémon unavailable.{" "}
            {team.length
              ? "Pick a saved member to compare."
              : "Add a Pokémon to Party for a manual comparison."}
          </p>
        )}
        <Identity side={right} open={open} own={false} />
      </div>
      <div className="battle-grid">
        {left ? <Matchups side={left} target={right} chart={chart} /> : <div />}
        <Matchups side={right} target={left} chart={chart} />
      </div>
      {left && (
        <StatComparison
          left={left}
          right={right}
          live={actual ? { player, opponent } : undefined}
          selection={hovered ?? focused}
        />
      )}
      {left && (
        <div className="battle-grid">
          <Moves
            side={left}
            target={right}
            chart={chart}
            open={open}
            own
            onHover={setHovered}
            onFocus={setFocused}
            rolls={canRoll && rolls}
          />
          <Moves
            side={right}
            target={left}
            chart={chart}
            open={open}
            own={false}
            onHover={setHovered}
            onFocus={setFocused}
            rolls={canRoll && rolls}
          />
        </div>
      )}
      {canRoll && (
        <label className="roll-option">
          <input
            type="checkbox"
            checked={rolls}
            onChange={(e) => onRollsChange(e.target.checked)}
          />{" "}
          Estimate damage per hit
        </label>
      )}
      {canRoll && rolls && (
        <small>
          Baseline Gen IV rolls for supported moves only. Includes stats,
          stages, STAB, type chart, burn, Huge Power and Pure Power. Ignores
          items, weather, screens and other damage modifiers. Actual damage may
          exceed these estimates.
        </small>
      )}
    </div>
  );
}
