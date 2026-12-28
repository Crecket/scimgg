import { LOOK_AHEAD_TICKS, type MovementPlan, type TileOutcome, type Trail } from '../../../core/partners/movement';
import { sameTile, type Tile } from '../../../core/partners/view';
import type { Coordinate } from '../../../types/simulation';
import {
  awayFrom,
  bandTiles,
  bridgeTiles,
  centerOf,
  cornerTiles,
  islandOf,
  islandTiles,
  isOppositeTank,
  neighbours,
  nextClockwise,
  type OcellusQuadrant,
  octantToward,
  quadrantOf,
  tileKey,
} from '../arena';
import { OCELLUS_ID } from '../constants';
import { distance, type OcellusPartnerView } from './view';

const SWEEP_MAX = 28;
const CHAIN_MAX = 16;
const GROUND_MAX = 7;
/** Inferred: far enough to see his feet, near enough to step into a crack. */
const RANGED_AWAY = 3;

const at = ([x, y]: Tile): Coordinate => [x, y];

/** What the fight does to a tile, by the hazards it has drawn and the rule it aims the rest with. */
export function ocellusGround(view: OcellusPartnerView): MovementPlan {
  const { tick: now, self, state, stand, visuals } = view;
  const dangers = visuals.dangers
    // A styled hit is for the prayer, not the feet.
    .filter(({ attackType }) => attackType === 'typeless')
    .map((danger) => ({ ...danger, keys: new Set(danger.tiles.map(tileKey)) }));
  const ground = visuals.ground.map((patch) => ({ ...patch, keys: new Set(patch.tiles.map(tileKey)) }));

  const sweep = state.sweepTick !== undefined && state.sweepTick > now ? state.sweepTick : null;
  const tanks = state.stage === 3 && state.tankId === self.id;
  const around = tanks && stand !== null ? cornerTiles(at(stand)) : null;
  const corners = around && [around[view.corner], around[view.corner + 1]];

  const atLeast = (tick: number, held: Tile): TileOutcome | null => {
    // The tank's job at each sweep: at its corner as he aims, and along the side from it as he swings.
    const post = corners && sweep !== null ? [corners[0], corners[1]][tick - sweep] : undefined;
    let [hits, maxDamage, missed] = [0, 0, post && !sameTile(held, post) ? 1 : 0];
    const key = tileKey(at(held));
    for (const danger of dangers) {
      if (danger.tick !== tick) continue;
      const inside = danger.keys.has(key);
      if (danger.block) {
        // A few hitpoints, which its next attack brings back.
        if (!inside) missed += 1;
      } else if (inside) {
        hits += 1;
        maxDamage += danger.damage[1];
      }
    }
    for (const { keys, from, until } of ground) {
      if (tick < from || tick >= until || !keys.has(key)) continue;
      hits += 1;
      maxDamage += GROUND_MAX;
    }
    return hits + maxDamage + missed === 0 ? null : { hits, maxDamage, missed };
  };

  const chains = visuals.chains.filter((tick) => tick > now && tick <= now + LOOK_AHEAD_TICKS + 1);
  const heldAfter = (trail: Trail, tick: number): Tile => (tick < now ? view.heldBefore : trail.heldAfter(tick));
  const outcome = (tick: number, held: Tile, trail: Trail): TileOutcome | null => {
    const known = atLeast(tick, held);
    let [hits, maxDamage, attackSpeedup] = [known?.hits ?? 0, known?.maxDamage ?? 0, 0];
    if (sweep !== null && tick === sweep + 1 && stand !== null && state.quadrant) {
      const tank = tanks ? heldAfter(trail, sweep - 1) : view.party.find(({ id }) => id === state.tankId)?.tile;
      const center = centerOf(at(stand));
      if (tank && !sameTile(tank, center)) {
        const band = bandTiles([at(held)], at(stand), octantToward(center, at(tank)));
        if (band.length > 0) {
          hits += 1;
          maxDamage += SWEEP_MAX;
        }
      }
    }
    if (chains.includes(tick)) {
      const aimed = heldAfter(trail, tick - 2);
      if (sameTile(aimed, held)) {
        hits += 1;
        maxDamage += CHAIN_MAX;
      } else if (distance(aimed, held) === 1) attackSpeedup = Math.min(3, Math.max(0, self.attackSpeed - 2));
    }
    const missed = known?.missed ?? 0;
    if (hits + maxDamage + missed + attackSpeedup === 0) return state.stage === 4 ? NOTHING : null;
    return state.stage === 4 ? { hits, maxDamage, missed, attackSpeedup } : { hits, maxDamage, missed };
  };
  const aimedAfter = [...(sweep !== null && tanks ? [sweep - 1] : []), ...chains.map((tick) => tick - 2)].filter(
    (tick) => tick >= now,
  );
  return { outcome, atLeast, aimedAfter, distaste: distasteOf(view, tanks, sweep) };
}

const NOTHING: TileOutcome = { hits: 0, maxDamage: 0, attackSpeedup: 0 };

function distasteOf(view: OcellusPartnerView, tanks: boolean, sweep: number | null): MovementPlan['distaste'] {
  const { stand, state, self, visuals, corner } = view;
  const user = view.party.find(({ alive }) => alive);
  const goal = visuals.goals.find(({ playerId }) => playerId === undefined || playerId === self.id);
  const quadrant = quadrantOf(at(self.tile));
  if (goal && (state.stage !== 2 || quadrantOf(goal.tile) === quadrant)) return (tile) => distance(tile, goal.tile);

  const doomed = visuals.dangers.find(({ source }) => source === 'Quadrant destroyed');
  if (doomed) {
    const from = islandOf(doomed.tiles[0])!;
    const left = neighbours(from).filter((other) => visuals.open.includes(other));
    const users = user ? islandOf(at(user.tile)) : null;
    const to =
      users !== null && left.includes(users)
        ? users
        : left.includes(nextClockwise(from))
          ? nextClockwise(from)
          : left[0];
    if (to) return wayTo(from, to);
  }
  if (stand === null) return () => 0;
  if (state.stage === 3) {
    if (!view.npcs.some(({ id, clickable }) => id === OCELLUS_ID && clickable)) {
      // He turns up where the party is, so it stays together.
      const [own, users] = [islandOf(at(self.tile)), user ? islandOf(at(user.tile)) : null];
      if (own !== null && users !== null && neighbours(own).includes(users)) return wayTo(own, users);
      return user ? (tile) => Math.max(0, distance(tile, user.tile) - 2) : () => 0;
    }
    const tiles = cornerTiles(at(stand));
    if (tanks) {
      return (tile, tick) => {
        // Along the side on the sweep's own tick, past its middle, and around the corner after it.
        const steps = sweep === null || tick < sweep ? 0 : tick === sweep ? 1 : 2;
        return distance(tile, tiles[(corner + steps) % tiles.length]) * 2 + Number(awayFrom(at(tile), at(stand)) === 0);
      };
    }
    const tank = view.party.find(({ id }) => id === state.tankId);
    const behind = tank ? tiles.filter((tile) => isOppositeTank(tile, at(tank.tile), at(stand))) : [];
    // A tank on the middle of a side is opposite the middle of the other, which no corner tile is.
    const [centerX, centerY] = centerOf(at(stand));
    const across: Coordinate = tank ? [2 * centerX - tank.tile[0], 2 * centerY - tank.tile[1]] : [centerX, centerY - 2];
    const wanted = behind.length > 0 ? behind : [across];
    return (tile) => Math.min(...wanted.map((other) => distance(tile, other)));
  }
  const near = state.stage === 4 && state.guard !== 'melee' ? 1 : RANGED_AWAY;
  return (tile) => Math.abs(awayFrom(at(tile), at(stand)) - near);
}

/** Steps to `to` over the rocks. */
function wayTo(from: OcellusQuadrant, to: OcellusQuadrant): MovementPlan['distaste'] {
  const key = `${from}-${to}`;
  let steps = WAYS.get(key);
  if (!steps) {
    const floor = new Map(
      [...islandTiles(from), ...islandTiles(to), ...bridgeTiles(from, to)].map((t) => [tileKey(t), t]),
    );
    // A few tiles in, clear of the edge.
    let edge = islandTiles(to).filter((tile) => !bridgeTiles(from, to).some((other) => distance(other, tile) <= 1));
    steps = new Map(edge.map((tile) => [tileKey(tile), 0]));
    for (let step = 1; edge.length > 0; step++) {
      const next: Coordinate[] = [];
      for (const [x, y] of edge) {
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const tile = floor.get(`${x + dx},${y + dy}`);
          if (!tile || steps.has(tileKey(tile))) continue;
          steps.set(tileKey(tile), step);
          next.push(tile);
        }
      }
      edge = next;
    }
    WAYS.set(key, steps);
  }
  const known = steps;
  return (tile) => known.get(tileKey(at(tile))) ?? 99;
}
const WAYS = new Map<string, Map<string, number>>();
