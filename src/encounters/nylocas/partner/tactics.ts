import { canUseAction } from '../../../core/itemActions';
import { COMBAT_PARAMS, combatController, type PartnerController } from '../../../core/partners/controller';
import { walkTo } from '../../../core/partners/inputs';
import type { ParamSpecs, ParamsOf } from '../../../core/partners/params';
import { supplySlot } from '../../../core/partners/supplies';
import type { Tile } from '../../../core/partners/view';
import type { PlayableAction, PlayerInput } from '../../../core/playerInput';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import {
  NYLOCAS_STYLES,
  NYLOCAS_THROW_REACH,
  type NylocasLane,
  type NylocasStyle,
} from '../../../npcs/nylocas/constants';
import { PrayerType } from '../../../types/simulation';
import { instanceTimerAt } from '../../instanceTimer';
import { NYLOCAS_BARRIER, NYLOCAS_BARRIER_KEY, NYLOCAS_CORRIDOR } from '../constants';
import { NYLOCAS_WAVES } from '../waves';
import { aimAtBoss, type BossAim, bossGround, specialClicks, surgeClicks } from './boss';
import { isDuo } from './duties';
import { gearFor, weaponsOf } from './gear';
import { Forecast, nylocasGround } from './ground';
import { type Aim, chooseAim, TARGET_PARAMS, takesAlong } from './targets';
import { distanceTo, type NylocasPartnerView, type SeenNylocas, styleOn } from './view';

/** What every role does: goes in after the user, kills by worth, prays against what is on it, and looks after itself. */

export const NYLOCAS_PARAMS = { ...COMBAT_PARAMS, ...TARGET_PARAMS } as const satisfies ParamSpecs;
type NylocasParams = ParamsOf<typeof NYLOCAS_PARAMS>;

export interface NylocasRolePlan {
  /** The styles that are its own in a party of this many, or beside only a ranger (`isDuo`). It helps with the others. */
  readonly styles: (players: number, duo: boolean) => readonly NylocasStyle[];
  /** Its autocast reaches a clump. */
  readonly casts: boolean;
}

const BOOSTS = {
  melee: PrayerType.Piety,
  range: PrayerType.Rigour,
  magic: PrayerType.Augury,
} as const satisfies Record<NylocasStyle, PrayerType>;
const PROTECTION = {
  melee: PrayerType.ProtectMelee,
  range: PrayerType.ProtectRange,
  magic: PrayerType.ProtectMagic,
} as const satisfies Record<NylocasStyle, PrayerType>;

/** Just inside each lane. */
const POSTS: Readonly<Record<NylocasLane, Tile>> = { west: [27, 24], south: [31, 20], east: [36, 24] };
const MIDDLE: Tile = [31, 24];

export function nylocasFighter(
  { styles, casts }: NylocasRolePlan,
  params: NylocasParams,
): PartnerController<NylocasPartnerView> {
  // Worked out once for each view: every part of the plan asks for them.
  let seen: {
    readonly view: NylocasPartnerView;
    readonly forecast: Forecast;
    readonly aim: Aim | null;
    readonly bossAim: BossAim | null;
  } | null = null;
  const plan = (view: NylocasPartnerView) => {
    if (seen?.view !== view) {
      const forecast = new Forecast(view);
      const weapons = weaponsOf(view.self, casts);
      seen = {
        ...{ view, forecast },
        aim: view.cleared ? null : chooseAim(view, forecast, weapons, stylesIn(view), params),
        bossAim: view.cleared ? aimAtBoss(view, weapons) : null,
      };
    }
    return seen;
  };
  // The boss takes every style in turn.
  const stylesIn = ({ party, cleared, roles }: NylocasPartnerView) =>
    cleared ? NYLOCAS_STYLES : styles(party.length + 1, isDuo(Object.values(roles)));
  const aimOf = (view: NylocasPartnerView) => plan(view).bossAim ?? plan(view).aim;
  const fight = combatController<NylocasPartnerView>(
    {
      target: (view) => aimOf(view)?.targetId ?? null,
      gear: (view) => {
        const aim = aimOf(view);
        return aim ? gearFor(aim.weapon, view.self) : { worn: {}, attack: view.self };
      },
      protect,
      boost: (view) => BOOSTS[aimOf(view)!.weapon.style],
      prepare: (view) => {
        const clicks = prepare(view, stylesIn(view), params);
        if (!view.cleared) return clicks;
        // One potion a tick.
        const drinks = clicks.some(({ type }) => type === 'itemAction');
        return [...clicks, ...specialClicks(view, plan(view).bossAim), ...(drinks ? [] : surgeClicks(view))];
      },
      movement: (view) => {
        if (view.cleared) return bossGround(view);
        const { forecast, aim } = plan(view);
        const target = view.nylocas.find(({ id }) => id === aim?.targetId);
        const along = view.nylocas.find(({ id }) => id === aim?.along);
        const placed = (nylo: SeenNylocas, tick: number) => ({ at: forecast.tileOn(nylo, tick), big: nylo.big });
        return nylocasGround(view, {
          forecast,
          post: aim?.near ?? postFor(view, stylesIn(view)),
          mayAttack: (tick) => !target || styleOn(target, tick) === aim?.weapon.style,
          suits: (tile, tick) =>
            !target || !along || tick !== aim?.launch || takesAlong(tile, placed(target, tick), placed(along, tick)),
        });
      },
    },
    params,
  );
  return {
    decide(view) {
      if (!view.self.alive || !view.self.next.inputs) return [];
      return view.self.tile[1] >= NYLOCAS_CORRIDOR.minY ? enter(view) : fight.decide(view);
    },
  };
}

/**
 * Waits at the barrier, which takes it in along with the user: the room is the user's to start. One left outside goes in
 * after them. In their place it goes in on time.
 */
function enter({ self, party, objects, tick }: NylocasPartnerView): readonly PlayerInput[] {
  const own = self.id === PLAYER_ACTOR_ID;
  if (!own && !party.some(({ tile }) => tile[1] < NYLOCAS_CORRIDOR.minY)) return [];
  const spots = NYLOCAS_BARRIER.approachTiles ?? [];
  const spot = spots.find(([x]) => x === self.tile[0]) ?? spots.at(-1)!;
  if (self.tile[1] !== spot[1] || self.tile[0] !== spot[0]) return walkTo([spot[0], spot[1]], self);
  return (!own || instanceTimerAt(tick) === 0) && objects.includes(NYLOCAS_BARRIER_KEY)
    ? [{ kind: 'action', action: { type: 'locInteraction', key: NYLOCAS_BARRIER_KEY } }]
    : [];
}

/** Where the next one of its own styles comes in. */
function postFor({ wave }: NylocasPartnerView, styles: readonly NylocasStyle[]): Tile {
  for (const spawns of NYLOCAS_WAVES.slice(wave)) {
    const own = spawns.find((spawn) => styles.includes(spawn.styles[0]));
    if (own) return POSTS[own.lane];
  }
  return MIDDLE;
}

/** How close an aggressive one has to be for its next attack to be worth praying against. */
const THREAT_REACH = 3;

/** The style of whichever aggressive one is likeliest to hit it next, or none: prayer is short in a long room. */
function protect({ nylocas, self, tick, cleared, boss }: NylocasPartnerView): PrayerType | null {
  // He comes in his melee form.
  if (cleared) return PROTECTION[boss?.style ?? 'melee'];
  let worst = 0;
  let prayer: PrayerType | null = null;
  for (const nylo of nylocas) {
    const away = distanceTo(nylo.tile, nylo.big, self.tile);
    if (!nylo.aggressive || !nylo.clickable || away > THREAT_REACH) continue;
    // It picks anew every tick, so whom it attacked last says nothing. One that reaches after a step comes first.
    const style = styleOn(nylo, tick + 1);
    const threat = (away <= (style === 'melee' ? 1 : NYLOCAS_THROW_REACH) + 1 ? 2 : 1) * (nylo.big ? 1.5 : 1);
    if (threat <= worst) continue;
    worst = threat;
    prayer = PROTECTION[style];
  }
  return prayer;
}

/** What raises each style's skill, by its doses with the fewest first. */
const POTIONS = {
  range: { skill: 'ranged', doses: [23742, 23739, 23736, 23733] }, // Divine ranging potion
  melee: { skill: 'strength', doses: [23694, 23691, 23688, 23685] }, // Divine super combat potion
  magic: { skill: 'magic', doses: [27641] }, // Saturated heart
} as const satisfies Record<NylocasStyle, { skill: string; doses: readonly number[] }>;

/** Its legs and the boosts of its own styles: one a tick, and none on a tick it drinks a restore. */
function prepare(
  { self, tick }: NylocasPartnerView,
  styles: readonly NylocasStyle[],
  params: NylocasParams,
): PlayableAction[] {
  const run: PlayableAction[] = !self.running && self.runEnergy > 0 ? [{ type: 'runToggle' }] : [];
  const restores = self.prayerPoints <= params.restoreAtPrayer && supplySlot(self, 'prayer', tick + 1) !== null;
  // A divine potion takes 10 hitpoints.
  if (restores || self.hp <= params.eatAtHp + 10) return run;
  for (const style of styles) {
    const { skill, doses } = POTIONS[style];
    const { current, max } = self.stats[skill];
    if (current > max) continue;
    if (
      style === 'magic'
        ? self.timers.saturatedHeartCooldownTicks > 0
        : !canUseAction(self.itemCooldowns, 'potion', tick + 1)
    )
      continue;
    const slot = self.inventory.findIndex((item) => item !== null && (doses as readonly number[]).includes(item.id));
    if (slot !== -1) return [...run, { type: 'itemAction', inventoryIndex: slot }];
  }
  return run;
}
