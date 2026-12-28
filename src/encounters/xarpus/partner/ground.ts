import type { MovementPlan, TileOutcome } from '../../../core/partners/movement';
import { sameTile, type Tile } from '../../../core/partners/view';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { isInQuadrant, isUnderXarpus } from '../arena';
import { XARPUS_ACID_DAMAGE, XARPUS_CENTER, XARPUS_GUANO_DAMAGE } from '../constants';
import { splashDamage } from '../rules';
import type { XarpusQuadrant } from '../snapshot';
import { BACK_RING, closeTilesLeft } from './drops';
import { distance, isOneOf, ring, Walk } from './floor';
import type { XarpusPartnerView } from './view';

const POOL = XARPUS_ACID_DAMAGE[1];
const DROPPINGS = XARPUS_GUANO_DAMAGE.reduce((sum, [, most]) => sum + most, 0);
const QUADRANTS: readonly XarpusQuadrant[] = ['nw', 'ne', 'sw', 'se'];
const inQuadrant = ([x, y]: Tile, quadrant: XarpusQuadrant): boolean => isInQuadrant([x, y], quadrant);

/** How much worse a pool there is than on the tile agreed on, for whoever has to live with it. */
function poolIsInTheWay(tile: Tile, user: Tile | null): number {
  if (user !== null && distance(tile, user) <= 1) return 4;
  const away = ring(tile);
  return away === 3 ? 3 : away === 4 ? 2 : 1;
}

/**
 * What each tile does to a player who holds it as a tick begins, by the fight's own numbers, with the acid a partner
 * brings on itself: where it stands as he aims.
 */
export function xarpusGround(view: XarpusPartnerView, { distaste, wades, staysFor = null }: XarpusStand): MovementPlan {
  const { self, tick: now, pools, acid, spits, stare, turnsOn, droppingsFrom, post } = view;
  const user = view.party.find(({ id, alive }) => id === PLAYER_ACTOR_ID && alive)?.tile ?? null;
  /** The first tick each tile hurts whoever stands on it. */
  const burnsFrom = new Map<string, number>(
    pools.filter((tile) => !isOneOf(tile, wades)).map((tile) => [tile.join(), 0]),
  );
  for (const { tile, from } of acid) burnsFrom.set(tile.join(), Math.min(from, burnsFrom.get(tile.join()) ?? from));
  const burns = (tick: number, tile: Tile): boolean => (burnsFrom.get(tile.join()) ?? Number.POSITIVE_INFINITY) <= tick;

  const onTile = (tick: number, held: Tile): TileOutcome | null => {
    let hits = 0;
    let maxDamage = 0;
    const hit = (damage: number) => {
      hits += 1;
      maxDamage += damage;
    };
    const spit = spits.find(({ aimsOn }) => aimsOn === tick);
    const swung = spit?.onSwing === true && staysFor !== null;
    // Dragged in by the attack itself, it is on the pool for that one tick.
    const dragged =
      post !== null &&
      staysFor !== null &&
      burns(tick, post.middle) &&
      spits.some(({ aimsOn, onSwing }) => onSwing && aimsOn === tick + 1);
    // The pool there is what the swing costs, and so is what splashes on it there or as it waits.
    const paid = (swung && sameTile(held, staysFor)) || (dragged && sameTile(held, post.behind) && !burns(tick, held));
    if (burns(tick, held) && !paid) hit(POOL);
    for (const { tile, from, until } of acid) {
      const away = distance(tile, held);
      const damage = tick < from || tick > until ? null : splashDamage(away, isOneOf(tile, pools));
      if (damage !== null && !paid) hit(damage[1]);
    }
    if (droppingsFrom !== null && tick >= droppingsFrom && isUnderXarpus([held[0], held[1]])) {
      hits += XARPUS_GUANO_DAMAGE.length;
      maxDamage += DROPPINGS;
    }
    const takenOn = swung ? staysFor : (spit?.drop ?? null);
    let missed = 0;
    if (dragged && !sameTile(held, post.behind)) {
      missed = 1;
    } else if ((post !== null || spit?.at.includes(self.id)) && takenOn !== null && !sameTile(held, takenOn)) {
      // For a Melee his own corners are no step back.
      missed = post !== null && ring(held) < 3 ? 4 : poolIsInTheWay(held, user);
    } else if (user !== null && tick <= now + 2 && sameTile(held, user)) {
      // Two on one tile look like one, and a player who cannot see themselves cannot play.
      missed = 1;
    }
    return hits === 0 && missed === 0 ? null : { hits, maxDamage, missed };
  };
  // The search asks this of the same few tiles for every path it tries.
  const known = new Map<number, TileOutcome | null>();
  return {
    outcome: (tick, held) => {
      const key = ((tick - now) * 64 + held[0]) * 64 + held[1];
      let outcome = known.get(key);
      if (outcome === undefined) {
        outcome = onTile(tick, held);
        known.set(key, outcome);
      }
      return outcome;
    },
    // Judged as the next tick begins, by then with what lands on it.
    crossing: (tick, tile) => (burns(tick + 1, tile) ? { hits: 1, maxDamage: POOL } : null),
    mayAttack: turnsOn === null ? undefined : (tick, tile) => !strikesBack(tick, tile, stare, turnsOn),
    distaste,
  };
}

/**
 * Whether an attack on `tick` from `tile` could be answered. He turns before anyone attacks and never keeps his
 * quadrant, so from the turn on only the one he leaves is sure to be safe, its edges being the next ones' too.
 */
function strikesBack(tick: number, tile: Tile, stare: XarpusQuadrant | null, turnsOn: number): boolean {
  if (tick < turnsOn) return stare !== null && inQuadrant(tile, stare);
  return QUADRANTS.some((quadrant) => quadrant !== stare && inQuadrant(tile, quadrant));
}

/** Where a role would be. */
export interface XarpusStand {
  readonly distaste: MovementPlan['distaste'];
  /** Pools it will cross, there being no other way to where it fights. */
  readonly wades: readonly Tile[];
  /** The tile it swings from as he aims, pool or not, or null to step back and swing late. */
  readonly staysFor?: Tile | null;
}

/** A pool it wades into is worth an attack and no more: enough to send it off again at once. */
const ON_A_POOL = 3;
/** From a tile or two beyond the pools to him. */
const WADES_AHEAD = 2;
/** Of two tiles as good, the one on its own side, which also keeps two Melees from choosing the same. */
const TO_ITS_SIDE = 0.2;
/** No way in is longer; the distaste of a tile that has none. */
const FAR = 20;

/** Beside him, by the shortest clear way, or over a pool when they shut it out and it can take the hits. */
export function standsClose(view: XarpusPartnerView, hpAfterWading: number): XarpusStand {
  const { self, tick, pools, acid, stare, turnsOn, spits, post } = view;
  const user = view.party.find(({ id, alive }) => id === PLAYER_ACTOR_ID && alive) ?? null;
  const swingsOn = Math.max(tick + 1, self.nextAttackTick);
  const taken = [...pools, ...acid.map(({ tile }) => tile)];
  const clear = closeTilesLeft(taken, user);
  // Its own middle is for the swings he aims on, and near its line is where it is back from there in time.
  const next = spits.find(({ drop, onSwing }) => drop !== null && !onSwing)?.drop ?? null;
  const spare = post === null || turnsOn !== null ? clear : clear.filter((tile) => !sameTile(tile, post.middle));
  const near = next === null ? [] : spare.filter((tile) => distance(tile, next) <= WADES_AHEAD);
  const left = [near, spare, clear].find((tiles) => tiles.length > 0) ?? [];
  // With every tile beside him covered, a swing from a pool still does him far more harm than it does.
  const from = left.length > 0 ? left : closeTilesLeft([], user);
  // Once he stares, those it could swing from when its next swing is ready.
  const safe = turnsOn === null ? from : from.filter((tile) => !strikesBack(swingsOn, tile, stare, turnsOn));
  const goals = safe.length > 0 ? safe : from;
  const way = new Walk(goals, taken);
  // In time for the swing, and no sooner.
  const inTime = swingsOn - tick <= WADES_AHEAD && (turnsOn === null || safe.length > 0);
  // There already, it stays for a swing that is next.
  const underfoot = swingsOn === tick + 1 && isOneOf(self.tile, goals) && isOneOf(self.tile, pools) ? [self.tile] : [];
  const inTheWay = inTime ? [...underfoot, ...way.poolsOnTheWay(self.tile)] : [];
  // There and back.
  const wades = self.hp - 2 * inTheWay.length * POOL >= hpAfterWading ? inTheWay : [];
  return {
    distaste: preferring(
      view,
      (tile) =>
        Math.min(way.from(tile), FAR) +
        (isOneOf(tile, wades) ? ON_A_POOL : 0) +
        (post === null ? 0 : distance(tile, post.middle) * TO_ITS_SIDE),
    ),
    wades,
    // The pool, and a splash as it waits.
    staysFor: post !== null && self.hp - 2 * POOL >= hpAfterWading ? post.middle : null,
  };
}

/** In the back rows. */
export function standsBack(view: XarpusPartnerView): XarpusStand {
  const [centerX, centerY] = XARPUS_CENTER;
  return {
    distaste: preferring(view, (tile) =>
      view.stage === 3
        ? // He turns every eight ticks: beside the lines between his quadrants the next one is a step away.
          Math.min(Math.abs(tile[0] - centerX), Math.abs(tile[1] - centerY)) / 2 +
          Math.max(0, BACK_RING - 1 - ring(tile))
        : Math.max(0, BACK_RING - ring(tile)),
    ),
    wades: [],
  };
}

/** `worse`, and with a little room to the others, the user most of all. */
function preferring({ party }: XarpusPartnerView, worse: (tile: Tile) => number): MovementPlan['distaste'] {
  const others = party.filter(({ alive }) => alive);
  const known = new Map<number, number>();
  return (tile) => {
    const key = tile[0] * 64 + tile[1];
    let sum = known.get(key);
    if (sum === undefined) {
      sum = worse(tile);
      for (const { id, tile: at } of others) {
        const near = distance(at, tile);
        if (near <= 1) sum += (id === PLAYER_ACTOR_ID ? 2 : 1) * (2 - near);
      }
      known.set(key, sum);
    }
    return sum;
  };
}
