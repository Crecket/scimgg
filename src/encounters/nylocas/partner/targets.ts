import type { ActorId } from '../../../core/actors/types';
import type { ParamSpecs, ParamsOf } from '../../../core/partners/params';
import type { Tile } from '../../../core/partners/view';
import { NYLOCAS_BURST_AGE, NYLOCAS_ROOM_FLOOR, type NylocasStyle } from '../../../npcs/nylocas/constants';
import { attackOf, type NylocasWeapon } from './gear';
import type { Forecast } from './ground';
import { distanceTo, inClump, type NylocasPartnerView, type SeenNylocas, styleOn } from './view';

/** Whom to attack next, and with what: the attack that takes the most worth off the room for the ticks it costs. */

export const TARGET_PARAMS = {
  aggressiveWorth: {
    default: 150,
    min: 50,
    max: 400,
    about: 'Worth of killing an aggressive one, a small one being 100.',
  },
  bigWorth: { default: 70, min: 10, max: 400, about: 'Worth of killing a big one, which leaves two small ones.' },
  helpWorth: { default: 50, min: 0, max: 100, about: "Share of its worth that one in another role's style has." },
  freshTicks: { default: 45, min: 1, max: 52, about: 'One with fewer ticks left before it bursts is worth less.' },
  expiringTicks: {
    default: 8,
    min: 0,
    max: 40,
    about: 'One that bursts this soon after the hit is worth next to nothing.',
  },
} as const satisfies ParamSpecs;
type TargetParams = ParamsOf<typeof TARGET_PARAMS>;

/** Ticks past the first one it could attack on that a target still coming into reach is looked at. */
const LOOK_AHEAD = 6;
/** Whoever is attacking something goes on with it unless another is this much better. */
const STAY = 1.15;
/** What one more in a clump that is not in the attack's style costs: this character can never hurt it again. */
const SHUT_OUT_COST = 0.1;

export interface Aim {
  readonly targetId: ActorId;
  readonly weapon: NylocasWeapon;
}

const floor: readonly Tile[] = [...NYLOCAS_ROOM_FLOOR].map((key): Tile => {
  const [x, y] = key.split(',').map(Number);
  return [x, y];
});
const fromFloor = new Map<string, number>();
/** Tiles between a place and the nearest floor a player can stand on: some of the lanes are out of reach. */
function distanceFromFloor(at: Tile, big: boolean): number {
  const key = `${at[0]},${at[1]},${big}`;
  let distance = fromFloor.get(key);
  if (distance === undefined) {
    distance = Math.min(...floor.map((tile) => distanceTo(at, big, tile)));
    fromFloor.set(key, distance);
  }
  return distance;
}

const killChance = (nylo: SeenNylocas, { kills }: NylocasWeapon): number =>
  nylo.big && nylo.health > 0.5 ? kills.big : kills.small;

export function chooseAim(
  view: NylocasPartnerView,
  forecast: Forecast,
  weapons: readonly NylocasWeapon[],
  styles: readonly NylocasStyle[],
  params: TargetParams,
): Aim | null {
  const { self, tick, nylocas } = view;
  const ready = Math.max(tick + 1, self.nextAttackTick);
  const open = nylocas.filter(({ clickable, shutOut }) => clickable && !shutOut.includes(self.id));

  const worth = (nylo: SeenNylocas, weapon: NylocasWeapon, launch: number): number => {
    const left = nylo.appearedOn + NYLOCAS_BURST_AGE - launch - 2;
    if (left <= 0) return 0;
    const kind = nylo.aggressive ? params.aggressiveWorth : nylo.big ? params.bigWorth : 100;
    const help = styles.includes(weapon.style) ? 1 : params.helpWorth / 100;
    const fresh = left <= params.expiringTicks ? 0.05 : Math.min(1, left / params.freshTicks);
    // One already as good as dead to a hit in the air is left alone until that has landed.
    const spared = nylo.incoming.reduce((chance) => chance * (nylo.big && nylo.health > 0.5 ? 0.5 : 0.2), 1);
    return (kind / 100) * help * fresh * spared * killChance(nylo, weapon);
  };

  let best: Aim | null = null;
  let most = 0;
  for (const weapon of weapons) {
    const { attackRange, attackSpeed } = attackOf(weapon, self);
    for (const nylo of open) {
      for (let launch = ready; launch <= ready + LOOK_AHEAD; launch++) {
        if (styleOn(nylo, launch) !== weapon.style) continue;
        const at = forecast.tileOn(nylo, launch);
        if (distanceFromFloor(at, nylo.big) > attackRange) continue;
        if (distanceTo(at, nylo.big, self.tile) > attackRange + 2 * (launch - tick)) continue;
        let value = worth(nylo, weapon, launch);
        if (weapon.clump) {
          for (const other of open) {
            if (other.id === nylo.id || !inClump(forecast.tileOn(other, launch), at)) continue;
            if (styleOn(other, launch) === weapon.style) value += worth(other, weapon, launch);
            else if (styles.includes(styleOn(other, launch))) value -= SHUT_OUT_COST;
          }
        }
        value /= attackSpeed + launch - ready;
        if (self.attackTarget === nylo.id && self.equipment.weapon === weapon.id) value *= STAY;
        if (value > most) {
          most = value;
          best = { targetId: nylo.id, weapon };
        }
        break;
      }
    }
  }
  return best;
}
