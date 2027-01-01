import type { MovementPlan } from '../../../core/partners/movement';
import type { PartnerNpc, Tile } from '../../../core/partners/view';
import {
  NYLOCAS_BURST_AGE,
  NYLOCAS_BURST_DAMAGE,
  NYLOCAS_BURST_REACH,
  NYLOCAS_ROOM_FLOOR,
} from '../../../npcs/nylocas/constants';
import { nextTileInLane, nextTileToPillar, nylocasLaneAt, type Standing } from '../../../npcs/nylocas/route';
import { distanceTo, type NylocasPartnerView, type SeenNylocas } from './view';

/** Its next tile, as far as its way shows: along the lane, to its pillar, on after a player, or on as it went. */
function nextTile(
  nylo: SeenNylocas,
  at: Tile,
  before: Tile | null,
  players: readonly Tile[],
  fallen: NylocasPartnerView['fallen'],
  others: readonly (Standing & { readonly id: string })[],
): Tile {
  const lane = nylocasLaneAt([at[0], at[1]]);
  if (lane && nylo.planned) return nextTileInLane([at[0], at[1]], lane);
  if (nylo.planned?.pillar && !fallen.includes(nylo.planned.pillar)) {
    const size = nylo.big ? 2 : 1;
    // Where it could stop on either of two tiles, the first.
    const next = nextTileToPillar({
      ...{ position: [at[0], at[1]], size, pillar: nylo.planned.pillar },
      ...{ others: others.filter(({ id }) => id !== nylo.id), random: () => 1 },
    });
    return next ?? at;
  }
  if (nylo.planned) {
    const near = players.reduce<Tile | null>(
      (best, tile) => (best === null || distanceTo(at, nylo.big, tile) < distanceTo(at, nylo.big, best) ? tile : best),
      null,
    );
    if (near === null || distanceTo(at, nylo.big, near) <= 1) return at;
    return [at[0] + Math.sign(near[0] - at[0]), at[1] + Math.sign(near[1] - at[1])];
  }
  if (before === null) return at;
  const next: Tile = [2 * at[0] - before[0], 2 * at[1] - before[1]];
  return NYLOCAS_ROOM_FLOOR.has(`${next[0]},${next[1]}`) ? next : at;
}

/** Where each Nylocas will be after a tick, worked out once for a view. */
export class Forecast {
  private readonly ways = new Map<string, Tile[]>();
  private readonly players: readonly Tile[];
  private readonly others: readonly (Standing & { readonly id: string })[];

  constructor(private readonly view: NylocasPartnerView) {
    this.players = [view.self, ...view.party].filter(({ alive }) => alive).map(({ tile }) => tile);
    this.others = view.nylocas
      .filter(({ foreseen }) => !foreseen)
      .map(({ id, tile, big }) => ({ id, position: [tile[0], tile[1]], size: big ? 2 : 1 }));
  }

  tileOn(nylo: SeenNylocas, tick: number): Tile {
    let way = this.ways.get(nylo.id);
    if (way === undefined) {
      way = [nylo.tile];
      this.ways.set(nylo.id, way);
    }
    const ahead = Math.max(0, tick - Math.max(this.view.tick, nylo.appearedOn));
    while (way.length <= ahead) {
      const at = way[way.length - 1];
      way.push(
        nextTile(
          nylo,
          at,
          way.length > 1 ? way[way.length - 2] : nylo.before,
          this.players,
          this.view.fallen,
          this.others,
        ),
      );
    }
    return way[ahead];
  }
}

export interface NylocasGroundPlan {
  readonly forecast: Forecast;
  /** Where the role waits for what comes next. */
  readonly post: Tile;
  readonly mayAttack: (tick: number) => boolean;
  /** Whether an attack on `tick` from this tile does all it could. */
  readonly suits: (tile: Tile, tick: number) => boolean;
}

/** More than any walk across the room. */
const WRONG_SIDE = 40;

/** The room to a player: the bursts, and where a role would rather be. */
export function nylocasGround(
  view: NylocasPartnerView,
  { forecast, post, mayAttack, suits }: NylocasGroundPlan,
): MovementPlan {
  return {
    outcome: (tick, held) => {
      let hits = 0;
      let maxDamage = 0;
      for (const nylo of view.nylocas) {
        if (!nylo.clickable || nylo.appearedOn + NYLOCAS_BURST_AGE !== tick) continue;
        if (distanceTo(forecast.tileOn(nylo, tick - 1), nylo.big, held) > NYLOCAS_BURST_REACH) continue;
        hits += 1;
        maxDamage += NYLOCAS_BURST_DAMAGE[nylo.big ? 'big' : 'small'][1];
      }
      return hits === 0 ? null : { hits, maxDamage };
    },
    npcAt: ({ id, tile }: PartnerNpc, tick) => {
      const nylo = view.nylocas.find((seen) => seen.id === id);
      return nylo ? forecast.tileOn(nylo, tick) : tile;
    },
    mayAttack,
    distaste: (tile, tick) =>
      Math.max(Math.abs(tile[0] - post[0]), Math.abs(tile[1] - post[1])) + (suits(tile, tick) ? 0 : WRONG_SIDE),
  };
}
