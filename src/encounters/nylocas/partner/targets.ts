import type { ActorId } from '../../../core/actors/types';
import { hasLineOfSightToNpc, isInAttackRange } from '../../../core/combat/distance';
import { getCollisionMap } from '../../../core/constants';
import type { ParamSpecs, ParamsOf } from '../../../core/partners/params';
import type { Tile } from '../../../core/partners/view';
import { NYLOCAS_BURST_AGE, NYLOCAS_ROOM_FLOOR, type NylocasStyle } from '../../../npcs/nylocas/constants';
import { NYLOCAS_WAVES, nylocasCap } from '../waves';
import { isDuo, isJob, turnsFor } from './duties';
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
  lateBigWorth: {
    default: 120,
    min: 10,
    max: 400,
    about: 'The same for a big one of the last waves: its splits have to come early.',
  },
  helpWorth: {
    default: 50,
    min: 0,
    max: 100,
    about: 'Share of its worth that one keeps for each teammate who goes before this one.',
  },
  nextWorth: {
    default: 20,
    min: 0,
    max: 100,
    about: 'Share it keeps on top of that when the teammate it belongs to is about to attack it.',
  },
  expiresWorth: {
    default: 30,
    min: 0,
    max: 100,
    about: 'Share a small one keeps once wave 28 is in and it will burst in time by itself.',
  },
  jobWorth: {
    default: 250,
    min: 100,
    max: 1000,
    about: 'Worth of what the guide has this one go for, in percent of what it would be otherwise.',
  },
  freshTicks: { default: 45, min: 1, max: 52, about: 'One with fewer ticks left before it bursts is worth less.' },
  expiringTicks: {
    default: 8,
    min: 0,
    max: 40,
    about: 'One that bursts this soon after the hit is worth next to nothing.',
  },
} as const satisfies ParamSpecs;
type TargetParams = ParamsOf<typeof TARGET_PARAMS>;

/**
 * An aggressive one still up at this age is everyone's whose style it takes, whoever it was for: in 40 fast trios half were
 * dead by 17 ticks. It no longer loses worth with age either.
 */
const LINGERS_FROM = 17;
/** Ticks past the first one it could attack on that a target still coming into reach is looked at. */
const LOOK_AHEAD = 6;
/** From here on the trio guide has every big one killed as it comes. */
const LATE_WAVE = 24;
/** This close to the cap the next wave is likely to wait. */
const FULL_SOON = 3;
/** With no more of its health left than this a big one is finished off like a small one: the 40 fast trios then mostly took a faster melee weapon than the Scythe. */
const HURT = 0.75;
/** What a big one that the plan leaves to nobody is worth. */
const LEFT_ALONE = 0.05;
/** Two players kill the early big ones of their plan soon: 82 of 99 duos hit wave 6's, half of them within 8 ticks. */
const DUO_BIG = 1.5;
const DUO_BIG_UNTIL = 16;
/** The same 40 trios opened on 62% of the big melee ones with a Scythe, and 88% of those took no second melee hit. */
const SCYTHE_ON_BIG = 1.06;
/** What the one taken along is worth when either is big: a big target leaves it a quarter of the maximum, and a big one is hardly hurt by half. */
const BESIDE_BIG = 0.35;
/**
 * The same Rangers opened with a Twisted bow on nearly all of waves 1 to 3, and on every big one of their own that they hit in
 * its first ticks.
 */
const OPENS = 2.2;
const OPENING_AGE = 3;
const OPENING_WAVE = 3;
/** Whoever is attacking something goes on with it unless another is this much better. */
const STAY = 1.15;
/**
 * How many ticks a hit on something else may keep it from its target. With 1 the Melee loses 10% of its ticks and hits melee
 * ones with 69% of its attacks, against 15% and 68% in the 40 fast trios. With 2 only half of them are.
 */
const FILL_SLACK = 1;
/** What one more in a clump that is not in the attack's style costs: this character can never hurt it again. */
const SHUT_OUT_COST = 0.2;

export interface Aim {
  /** Null while it only gets ready for one that has yet to come. */
  readonly targetId: ActorId | null;
  readonly weapon: NylocasWeapon;
  /** Another that the same swing takes along from the right tile. */
  readonly along?: ActorId;
  /** The tick it would attack on. */
  readonly launch: number;
  /** Where to be for what it wants most, which it may hit something else before. */
  readonly near: Tile;
}

/** An attack it could make, and when. */
interface Option {
  readonly aim: Omit<Aim, 'near' | 'launch'>;
  readonly nylo: SeenNylocas;
  /** Where its target is by then. */
  readonly at: Tile;
  readonly launch: number;
  readonly attackSpeed: number;
  /** Worth for each tick it takes, the wait included. */
  readonly value: number;
  /** Whether it could still be made after running for `ticks` from where it stands now. */
  readonly within: (ticks: number) => boolean;
}

interface Placed {
  readonly at: Tile;
  readonly big: boolean;
}
const covers = ({ at, big }: Placed, x: number, y: number): boolean => {
  const last = big ? 1 : 0;
  return x >= at[0] && x <= at[0] + last && y >= at[1] && y <= at[1] + last;
};
const meleeReaches = (tile: Tile, { at, big }: Placed): boolean =>
  distanceTo(at, big, tile) === 1 && isInAttackRange([tile[0], tile[1]], [at[0], at[1]], big ? 2 : 1, 1, true);

/** Whether a Scythe swung from `tile` at one takes the other along: it sweeps the tile ahead and the two beside that. */
export function takesAlong(tile: Tile, target: Placed, other: Placed): boolean {
  if (!meleeReaches(tile, target)) return false;
  const [x, y] = tile;
  const last = target.big ? 1 : 0;
  const dx = Math.min(Math.max(x, target.at[0]), target.at[0] + last) - x;
  const dy = Math.min(Math.max(y, target.at[1]), target.at[1] + last) - y;
  return [-1, 0, 1].some((side) => covers(other, x + dx + side * dy, y + dy + side * dx));
}

const floor: readonly Tile[] = [...NYLOCAS_ROOM_FLOOR].map((key): Tile => {
  const [x, y] = key.split(',').map(Number);
  return [x, y];
});
interface Stand {
  readonly tile: Tile;
  /** Tiles from it to the nearest tile of the target. */
  readonly distance: number;
  /** Whether melee reaches: the wall across a lane's mouth stops nothing else. */
  readonly melee: boolean;
}
const stands = new Map<string, readonly Stand[]>();
let standsOn: unknown;
/** The floor with a clear line to a place. The lanes are walled, so for most of one that is only what lies straight ahead of it. */
function standsFor(at: Tile, big: boolean): readonly Stand[] {
  const walls = getCollisionMap();
  if (walls !== standsOn) stands.clear();
  standsOn = walls;
  const key = `${at[0]},${at[1]},${big}`;
  let clear = stands.get(key);
  if (clear === undefined) {
    clear = floor
      .filter(([x, y]) => hasLineOfSightToNpc(x, y, at[0], at[1], big ? 2 : 1))
      .map((tile) => ({ tile, distance: distanceTo(at, big, tile), melee: meleeReaches(tile, { at, big }) }));
    stands.set(key, clear);
  }
  return clear;
}

/** Whether a player on `from` can be in reach of it with a clear line after running for `ticks`. */
const reachable = (at: Tile, big: boolean, attackRange: number, from: Tile, ticks: number): boolean =>
  standsFor(at, big).some(
    ({ tile, distance, melee }) =>
      (attackRange === 1 ? melee : distance <= attackRange) &&
      Math.max(Math.abs(tile[0] - from[0]), Math.abs(tile[1] - from[1])) <= 2 * ticks,
  );

const killChance = (nylo: SeenNylocas, { kills }: NylocasWeapon): number =>
  nylo.big && nylo.health > HURT ? kills.big : kills.small;

export function chooseAim(
  view: NylocasPartnerView,
  forecast: Forecast,
  weapons: readonly NylocasWeapon[],
  styles: readonly NylocasStyle[],
  params: TargetParams,
): Aim | null {
  const { self, tick, nylocas } = view;
  const ready = Math.max(tick + 1, self.nextAttackTick);
  const open = nylocas.filter(
    ({ clickable, foreseen, shutOut }) => clickable && !foreseen && !shutOut.includes(self.id),
  );
  const duo = isDuo(Object.values(view.roles));
  const turns = turnsFor(view, open);
  const jobs = new Set([...open, ...view.coming].filter((nylo) => isJob(view, nylo)).map(({ id }) => id));
  const lingers = (nylo: SeenNylocas, weapon: NylocasWeapon): boolean =>
    nylo.aggressive &&
    styles.includes(weapon.style) &&
    tick - nylo.appearedOn >= Math.max(LINGERS_FROM, nylo.planned?.duty.from ?? 0);
  const share = ({ id, big, planned }: SeenNylocas): number => {
    if (jobs.has(id)) return params.jobWorth / 100;
    // Its splits would only fill the room.
    if (big && planned?.duty.parts.length === 0) return LEFT_ALONE;
    const { after, next } = turns.get(id)!;
    return (params.helpWorth / 100) ** after * (next ? params.nextWorth / 100 : 1);
  };

  // While a wave is still to come and the room is about to hold it back, any small one gone is a place free.
  const standing = nylocas.filter(({ foreseen, appearedOn }) => !foreseen && tick - appearedOn < NYLOCAS_BURST_AGE - 4);
  const crowded = view.wave < NYLOCAS_WAVES.length && standing.length >= nylocasCap(view.wave) - FULL_SOON;

  const worth = (nylo: SeenNylocas, weapon: NylocasWeapon, launch: number): number => {
    const left = nylo.appearedOn + NYLOCAS_BURST_AGE - launch - 2;
    if (left <= 0) return 0;
    const late = nylo.planned !== null && nylo.planned.wave >= LATE_WAVE;
    const big = late ? params.lateBigWorth : params.bigWorth;
    const kind = Math.max(nylo.aggressive ? params.aggressiveWorth : 0, nylo.big ? big : 100);
    // One that will turn its own style is better waited for.
    const waits = !styles.includes(weapon.style) && nylo.planned?.styles.some((style) => styles.includes(style));
    const lingering = lingers(nylo, weapon);
    const help = (lingering ? params.jobWorth / 100 : share(nylo)) * (waits ? 0.5 : 1);
    const spare = nylo.expires && !crowded && !lingering ? params.expiresWorth / 100 : 1;
    const fresh =
      left <= params.expiringTicks
        ? 0.05
        : lingering || (crowded && !nylo.big)
          ? 1
          : Math.min(1, left / params.freshTicks);
    // One already as good as dead to a hit in the air is left alone until that has landed.
    // An unhurt big one that the guide gives to two takes both.
    const spared = nylo.incoming.reduce(
      (chance) => chance * (nylo.big && nylo.health > 0.5 ? (jobs.has(nylo.id) ? 0.8 : 0.5) : 0.2),
      1,
    );
    return (kind / 100) * help * spare * fresh * spared * killChance(nylo, weapon);
  };

  const options: Option[] = [];
  for (const weapon of weapons) {
    const { attackRange, attackSpeed } = attackOf(weapon, self);
    for (const nylo of [...open, ...view.coming.filter(({ id }) => jobs.has(id))]) {
      const first = Math.max(ready, nylo.appearedOn + Math.max(1, nylo.planned?.duty.from ?? 0));
      for (let launch = first; launch <= ready + LOOK_AHEAD; launch++) {
        if (styleOn(nylo, launch) !== weapon.style) continue;
        const at = forecast.tileOn(nylo, launch);
        if (!reachable(at, nylo.big, attackRange, self.tile, launch - tick)) continue;
        let value = worth(nylo, weapon, launch);
        if (weapon.clump) {
          let reached = 1;
          for (const other of open) {
            if (other.id === nylo.id || !inClump(forecast.tileOn(other, launch), at)) continue;
            const style = styleOn(other, launch);
            if (style === weapon.style) {
              value += worth(other, weapon, launch);
              reached += 1;
            } else value -= SHUT_OUT_COST;
          }
          // A barrage is for two or more: 95% of those in the 40 fast trios.
          if (weapon.casts && reached < 2 && weapons.some(({ style, casts }) => style === weapon.style && !casts))
            continue;
        }
        let along: ActorId | undefined;
        if (weapon.sweeps) {
          let most = 0;
          for (const other of open) {
            if (other.id === nylo.id || styleOn(other, launch) !== weapon.style) continue;
            const beside = { at: forecast.tileOn(other, launch), big: other.big };
            if (!standsFor(at, nylo.big).some(({ tile }) => takesAlong(tile, { at, big: nylo.big }, beside))) continue;
            // In full for two small ones, though the second hit has half the maximum: they are always worth the swing.
            const second = worth(other, weapon, launch) * (nylo.big || other.big ? BESIDE_BIG : 1);
            if (second > most) {
              most = second;
              along = other.id;
            }
          }
          value += most;
        }
        if (weapon.sweeps && nylo.big && nylo.health > HURT) value *= SCYTHE_ON_BIG;
        if (
          weapon.opens &&
          jobs.has(nylo.id) &&
          launch <= nylo.appearedOn + OPENING_AGE &&
          (nylo.big || nylo.planned!.wave <= OPENING_WAVE)
        )
          value *= OPENS;
        if (duo && nylo.big && jobs.has(nylo.id) && nylo.planned!.wave <= DUO_BIG_UNTIL) value *= DUO_BIG;
        value /= attackSpeed + launch - ready;
        if (self.attackTarget === nylo.id && self.equipment.weapon === weapon.id) value *= STAY;
        if (value > 0) {
          options.push({
            aim: { targetId: nylo.clickable ? nylo.id : null, weapon, ...(along !== undefined && { along }) },
            ...{ nylo, at, launch, attackSpeed, value },
            within: (ticks) => reachable(at, nylo.big, attackRange, self.tile, ticks),
          });
        }
        break;
      }
    }
  }
  const best = mostWorth(options);
  if (best === null) return null;
  // Until its target is there it hits whatever else it can, in any style. What a teammate is about to attack it leaves
  // alone, but for an unhurt big one, which mostly takes a second hit.
  const fill = mostWorth(
    options.filter(
      ({ nylo, launch, attackSpeed }) =>
        nylo.clickable &&
        // Two it is about to sweep are left for that.
        (best.aim.along === undefined || (nylo.id !== best.nylo.id && nylo.id !== best.aim.along)) &&
        (jobs.has(nylo.id) || !turns.get(nylo.id)!.next || (nylo.big && nylo.health > HURT)) &&
        // One that bursts by itself is not worth a delay.
        launch + attackSpeed <= best.launch + (nylo.expires && !crowded ? 0 : FILL_SLACK) &&
        best.within(best.launch + FILL_SLACK - launch),
    ),
  );
  // Whoever can shoot it from here stays. Going back to a post in between is running for nothing.
  const stays = best.aim.weapon.style !== 'melee' && best.within(0);
  const chosen = fill ?? best;
  return { ...chosen.aim, launch: chosen.launch, near: stays ? self.tile : best.at };
}

const mostWorth = (options: readonly Option[]): Option | null =>
  options.reduce<Option | null>((most, option) => (most === null || option.value > most.value ? option : most), null);
