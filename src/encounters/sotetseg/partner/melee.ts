import { canUseAction } from '../../../core/itemActions';
import {
  COMBAT_PARAMS,
  combatController,
  type GearSet,
  type PartnerController,
} from '../../../core/partners/controller';
import { walkTo } from '../../../core/partners/inputs';
import type { MovementPlan, TileOutcome } from '../../../core/partners/movement';
import type { OptionSpecs, OptionsOf, ParamSpecs, ParamsOf } from '../../../core/partners/params';
import { partnerStrategy } from '../../../core/partners/partner';
import { supplySlot } from '../../../core/partners/supplies';
import { type PartnerSelf, sameTile, type Tile } from '../../../core/partners/view';
import type { PlayableAction, PlayerInput } from '../../../core/playerInput';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { createEmptyCombatSupplies, type EncounterLoadout } from '../../../types/encounterLoadout';
import { type Coordinate, PrayerType } from '../../../types/simulation';
import {
  distanceToSotetseg,
  SOTETSEG_ATTACK_RANGE,
  SOTETSEG_ATTACK_SPEED,
  SOTETSEG_BOUNDS,
  SOTETSEG_ID,
  SOTETSEG_MELEE_MAX_HIT,
  SOTETSEG_PORTAL_KEY,
  sotetsegBallShare,
} from '../constants';
import { readSotetsegStart, SOTETSEG_START_KEY } from '../controls';
import { isInShadowRealm, MAZE_LAST_Y, toArenaTile, toShadowTile } from '../maze';
import { sotetsegPartnerStands } from '../players';
import { isAtGatherRow, isRunnerAhead, mazeStep } from './mazeWalk';
import type { SotetsegPartnerView } from './view';

const SHARK = 385;
/** 1 dose up to 4. */
const STAMINA: readonly number[] = [12631, 12629, 12627, 12625];
const GUTHIX_REST: readonly number[] = [4423, 4421, 4419, 4417];
/** Claws, Phoenix necklaces, brews and what a thrall takes: it uses none, so food goes in their place. */
const LEFT_OUT: ReadonlySet<number> = new Set([13652, 11090, 6685, 25818, 27281]);
const TWISTED_BOW = 20997;
const BOW_ATTACK: GearSet['attack'] = { attackRange: 10, attackSpeed: 5, meleeReach: 'cardinal' };
const SCYTHE = 22325;
const ELDER_MAUL = 21003;
const MAUL_ENERGY = 50;
const MAUL_ATTACK: GearSet['attack'] = { attackRange: 1, attackSpeed: 6, meleeReach: 'cardinal' };
const SCYTHE_ATTACK: GearSet['attack'] = { attackRange: 1, attackSpeed: 5, meleeReach: 'cardinal' };
/**
 * The change from the bow to the Scythe set, by ticks after the shot, as in the recorded opening: what is on 2, 3 and 4
 * ticks after it.
 */
const SWAPS: readonly (readonly [after: number, worn: GearSet['worn']])[] = [
  [2, { weapon: SCYTHE, cape: 24224 }],
  [3, { amulet: 29801, body: 30779, legs: 30781, hands: 22981 }],
  [4, { head: 28254 }],
];
const SWAPPED_AFTER = 4;
const MELEE: GearSet = { worn: Object.assign({}, ...SWAPS.map(([, worn]) => worn)), attack: SCYTHE_ATTACK };
/** In front of his head, where a team shares the ball. */
const BALL_TILE: Tile = [15, 37];
/** Food and potions each take 3 ticks to be ready again. */
const EATING_KEPT_FREE = 3;
/** Which of a team's spec orders it takes: 1 on the way in, 2 after the first maze, 3 after the second. */
const SPEC_OPTIONS = {
  specOnEntry: { label: 'Spec 1', about: 'Elder maul special on the way in.', default: true },
  specAfterFirstMaze: { label: 'Spec 2', about: 'Elder maul special after the first maze.', default: true },
  specAfterSecondMaze: { label: 'Spec 3', about: 'Elder maul special after the second maze.', default: false },
} as const satisfies OptionSpecs;
/** How long a runner stands on the third row. It cannot see from the Shadow Realm whether the others are ready. */
const GATHER_TICKS = 4;

const { equipment, inventory, supplies } = EQUIPMENT_PRESETS.sotetseg.max_scythe;
const LOADOUT: EncounterLoadout = {
  equipment,
  inventory: inventory.map((item) => (item !== null && LEFT_OUT.has(item.id) ? { id: SHARK } : item)),
  supplies: supplies ?? createEmptyCombatSupplies(),
};

/** A divine super combat and a divine ranging potion at 99, drunk before the fight. */
const BOOSTS = { attack: 19, strength: 19, defence: 19, ranged: 13 } as const;

const isAttack = (input: PlayerInput): boolean => input.kind === 'action' && input.action.type === 'attackTarget';

/**
 * It eats up in the maze and nowhere else: orbs are prayed against, and once his melee could kill it steps back for his
 * attacks. These are for when something went wrong.
 */
const PARAMS = {
  ...COMBAT_PARAMS,
  eatAtHp: { ...COMBAT_PARAMS.eatAtHp, default: 10 },
  eatNowHp: { ...COMBAT_PARAMS.eatNowHp, default: 10 },
} as const satisfies ParamSpecs;
/** What a Shark heals. */
const FOOD_HEALS = 20;
/** How far above its level a Guthix rest takes it. */
const REST_OVERHEALS = 5;

const distance = ([x, y]: Tile, [toX, toY]: Tile): number => Math.max(Math.abs(x - toX), Math.abs(y - toY));
const distanceToHim = ([, y]: Tile): number => SOTETSEG_BOUNDS.minY - y;
const doseSlot = ({ inventory: items }: PartnerSelf, doses: readonly number[]): number =>
  items.findIndex((item) => item !== null && doses.includes(item.id));

/** Nothing of his reaches it: in or on the way to a maze, or still in the Shadow Realm after one, whatever he does by then. */
const isOutOfTheFight = ({ self, maze, isTeleporting }: SotetsegPartnerView): boolean =>
  maze !== null || isTeleporting || isInShadowRealm(self.tile);

/** Whatever lands on the next tick; with nothing due, his melee. */
function protect(view: SotetsegPartnerView): PrayerType | null {
  if (isOutOfTheFight(view)) return null;
  const { self, tick, shots } = view;
  // Out of his reach, only orbs can come.
  if (self.equipment.weapon === TWISTED_BOW) return PrayerType.ProtectMagic;
  const orb = shots.find(({ kind, targetId, lands }) => kind !== 'ball' && targetId === self.id && lands === tick + 1);
  if (orb === undefined) return PrayerType.ProtectMelee;
  return orb.kind === 'magic' ? PrayerType.ProtectMagic : PrayerType.ProtectRange;
}

/** The most his melee does through Protect from Melee. */
const PRAYED_MELEE = Math.ceil(SOTETSEG_MELEE_MAX_HIT / 2);

/** He may pick someone out of his reach, and then tries again on each tick after: one of the team is that far away. */
const mayBeLate = ({ self, party }: SotetsegPartnerView): boolean =>
  [self, ...party].some(
    ({ tile, alive }) => alive && !isInShadowRealm(tile) && distanceToSotetseg(tile) > SOTETSEG_ATTACK_RANGE,
  );

/**
 * His attack finds whoever is beside him as its tick begins in reach of his melee. Behind prayer that is taken, until
 * one could kill: then a step back leaves him only orbs, for as long as the attack may still come.
 */
function meleeOutcome(
  view: SotetsegPartnerView,
  isLatePossible: boolean,
  tick: number,
  held: Tile,
): TileOutcome | null {
  const { self, hisNextAttack } = view;
  if (self.hp > PRAYED_MELEE || hisNextAttack === null || tick < hisNextAttack) return null;
  if (!isLatePossible && (tick - hisNextAttack) % SOTETSEG_ATTACK_SPEED !== 0) return null;
  return distanceToSotetseg(held) <= 1 ? { hits: 1, maxDamage: PRAYED_MELEE } : null;
}

/** Its own corner of him, or beside the ball's target until that lands. */
function ground(view: SotetsegPartnerView, stand: Coordinate): MovementPlan {
  const { self, party, shots, tickEats } = view;
  const isLatePossible = mayBeLate(view);
  const melee = (tick: number, held: Tile) => meleeOutcome(view, isLatePossible, tick, held);
  const ball = tickEats ? undefined : shots.find(({ kind }) => kind === 'ball');
  if (ball === undefined) {
    return { outcome: melee, distaste: (tile) => distance(tile, stand), obstacleAt: () => SOTETSEG_BOUNDS };
  }
  const target = [self, ...party].find(({ id }) => id === ball.targetId);
  // A partner it is for comes to the front; anyone else is met where they stand.
  const meets = target === undefined || target.id === self.id || target.id.startsWith('partner:');
  const tile = meets ? BALL_TILE : target.tile;
  return {
    outcome: (tick, held) =>
      tick === ball.lands && distance(held, tile) > 1
        ? { hits: 0, maxDamage: 0, missed: distance(held, tile) }
        : melee(tick, held),
    distaste: (held) => distance(held, tile),
    obstacleAt: () => SOTETSEG_BOUNDS,
  };
}

const eat = (inventoryIndex: number): PlayableAction => ({ type: 'itemAction', inventoryIndex });

/** What would leave it on more hitpoints now: food below its level, and a Guthix rest up to 5 above it. */
function meal({ self, tick }: SotetsegPartnerView): PlayableAction[] {
  const food = self.hp < self.maxHp ? supplySlot(self, 'heal', tick + 1) : null;
  const canDrink = self.hp < self.maxHp + REST_OVERHEALS && canUseAction(self.itemCooldowns, 'potion', tick + 1);
  const rest = canDrink ? doseSlot(self, GUTHIX_REST) : -1;
  return [...new Set([food ?? -1, rest])].filter((slot) => slot !== -1).map(eat);
}

/** One thing to eat as a shared ball lands, and only where its share would kill: the hit is worked out from the hitpoints before. */
function ballFood(view: SotetsegPartnerView): PlayableAction[] {
  const { self, party, tick, shots, tickEats } = view;
  const ball = shots.find(({ kind }) => kind === 'ball');
  if (ball === undefined || tickEats || ball.lands !== tick + 1) return [];
  const living = [self, ...party.filter(({ alive }) => alive)];
  const target = living.find(({ id }) => id === ball.targetId);
  if (target === undefined || distance(self.tile, target.tile) > 1) return [];
  const sharing = living.filter(({ tile }) => distance(tile, target.tile) <= 1).length;
  return self.hp <= sotetsegBallShare(living.length, sharing) ? meal(view).slice(0, 1) : [];
}

/** Hard food in the maze, which it can eat on the run. */
function mazeFood({ self, tick, maze }: SotetsegPartnerView, params: ParamsOf<typeof PARAMS>): number | null {
  if (!maze || self.hp <= params.eatNowHp || self.maxHp - self.hp < FOOD_HEALS) return null;
  const slot = canUseAction(self.itemCooldowns, 'food', tick + 1) ? doseSlot(self, [SHARK]) : -1;
  return slot === -1 ? null : slot;
}

/** Ticks until a ball it has to tick eat lands, or null without one. */
function tickEatIn({ self, tick, shots, tickEats }: SotetsegPartnerView): number | null {
  const ball = shots.find(({ kind, targetId }) => kind === 'ball' && targetId === self.id);
  return tickEats && ball !== undefined ? ball.lands - tick : null;
}

/** Its legs and its food: one dose at a time, and none on a tick a restore is drunk on. */
function prepare(view: SotetsegPartnerView, params: ParamsOf<typeof PARAMS>): PlayableAction[] {
  const { self, tick } = view;
  const run: PlayableAction[] = !self.running && self.runEnergy > 0 ? [{ type: 'runToggle' }] : [];
  // Nothing that would leave it unable to eat as the ball lands.
  const eatsIn = tickEatIn(view);
  if (eatsIn !== null && eatsIn <= EATING_KEPT_FREE) return run;
  const restores = self.prayerPoints <= params.restoreAtPrayer && supplySlot(self, 'prayer', tick + 1) !== null;
  if (restores) return run;
  const food = mazeFood(view, params);
  if (food !== null) return [...run, eat(food)];
  if (!canUseAction(self.itemCooldowns, 'potion', tick + 1)) return run;
  const slot = self.runEnergy <= 40 && self.timers.staminaTicks === 0 ? doseSlot(self, STAMINA) : -1;
  return slot === -1 ? run : [...run, eat(slot)];
}

/** The next click in the maze, in the realm it is in. */
function mazeTarget(tile: Tile, known: readonly Tile[], go: boolean): Tile {
  if (!isInShadowRealm(tile)) return mazeStep(tile, known, go);
  return toShadowTile(mazeStep(toArenaTile(tile), known, go));
}

function sotetsegFighter(
  params: ParamsOf<typeof PARAMS>,
  options: OptionsOf<typeof SPEC_OPTIONS>,
): PartnerController<SotetsegPartnerView> {
  const specsIn = [options.specOnEntry, options.specAfterFirstMaze, options.specAfterSecondMaze];
  /** The phases it has used its special attack in. */
  const specced = new Set<number>();
  const owesSpec = ({ self, phase }: SotetsegPartnerView): boolean =>
    specsIn[phase - 1] && !specced.has(phase) && self.special.energy >= MAUL_ENERGY;
  /** The corner each partner fights from, kept until the user takes it. */
  let stands: ReadonlyMap<string, Coordinate> = new Map();
  /** Where the user was a tick ago. */
  let userWas: Tile | null = null;
  /** Every tick, so that all partners keep the same account of it. */
  const shareOutCorners = ({ self, party, shots, maze }: SotetsegPartnerView): void => {
    const living = [self, ...party].filter(({ alive }) => alive);
    const user = living.find(({ id }) => id === PLAYER_ACTOR_ID) ?? null;
    const isStill = user !== null && userWas !== null && sameTile(user.tile, userWas);
    userWas = user?.tile ?? null;
    // Around a ball or in a maze nobody is on their corner.
    if (stands.size > 0 && (maze !== null || shots.some(({ kind }) => kind === 'ball'))) return;
    const partners = living.filter(({ id }) => id !== PLAYER_ACTOR_ID).sort((a, b) => a.id.localeCompare(b.id));
    stands = sotetsegPartnerStands(partners, user && { tile: user.tile, isStill }, stands);
  };
  /** The tick its opening shot left on; without one, long enough ago that melee is on. */
  let shotOn: number | null = null;
  const gear = (view: SotetsegPartnerView): GearSet => {
    const { tick } = view;
    if (shotOn === null) return { worn: {}, attack: BOW_ATTACK };
    // What is clicked now is on by the next tick.
    const after = tick + 1 - shotOn;
    const worn = SWAPS.filter(([from]) => after >= from).map(([, pieces]) => pieces);
    const set: GearSet['worn'] = Object.assign({}, ...worn);
    return owesSpec(view) && set.weapon !== undefined
      ? { worn: { ...set, weapon: ELDER_MAUL }, attack: MAUL_ATTACK }
      : { worn: set, attack: SCYTHE_ATTACK };
  };
  const special = (view: SotetsegPartnerView): PlayableAction[] => {
    const { self } = view;
    const wanted = !isOutOfTheFight(view) && self.equipment.weapon === ELDER_MAUL && owesSpec(view);
    return wanted && !self.special.active ? [{ type: 'specialAttackToggle' }] : [];
  };
  const fighter = combatController<SotetsegPartnerView>(
    {
      target: (view) =>
        isOutOfTheFight(view)
          ? null
          : (view.npcs.find(({ id, clickable }) => id === SOTETSEG_ID && clickable)?.id ?? null),
      protect,
      boost: ({ self }) => (self.equipment.weapon === TWISTED_BOW ? PrayerType.Rigour : PrayerType.Piety),
      gear,
      prepare: (view) => [...prepare(view, params), ...special(view)],
      movement: (view) => ground(view, stands.get(view.self.id) ?? [...view.self.tile]),
    },
    params,
  );
  /** The tick it reached the third row of the maze that began on `maze`. */
  let gathered: { readonly maze: number; readonly on: number } | null = null;

  /** The path as a follower saw it a tick ago: it takes a moment to react to a tile that lights up. */
  let lastSeen: { readonly maze: number; readonly known: readonly Tile[] } | null = null;
  const reactsTo = ({ self, maze }: SotetsegPartnerView): readonly Tile[] => {
    if (!maze || maze.runnerId === self.id) return maze?.known ?? [];
    const known = lastSeen?.maze === maze.startedOn ? lastSeen.known : [];
    lastSeen = { maze: maze.startedOn, known: maze.known };
    return known;
  };

  const maySetOff = ({ self, tick, maze }: SotetsegPartnerView, known: readonly Tile[]): boolean => {
    if (!maze) return false;
    if (maze.runnerId !== self.id) return isRunnerAhead(known);
    if (!isAtGatherRow(toArenaTile(self.tile))) return false;
    if (gathered?.maze !== maze.startedOn) gathered = { maze: maze.startedOn, on: tick };
    return tick - gathered.on >= GATHER_TICKS;
  };

  return {
    decide(view) {
      const { self, maze, tick } = view;
      shareOutCorners(view);
      if (shotOn === null && view.startsMelee) shotOn = tick - SWAPPED_AFTER;
      if (shotOn === null && self.nextAttackTick > tick) shotOn = tick;
      if (view.spentSpecial) specced.add(view.phase);
      const isBelow = isInShadowRealm(self.tile);
      if (!maze && !isBelow) {
        const eatsIn = tickEatIn(view);
        const planned = fighter.decide(view);
        // The ball leaves it on what it eats as it lands.
        const eaten = eatsIn === 1 ? meal(view) : ballFood(view);
        // Nothing else then: a potion before the food would stop it for the tick.
        const inputs: readonly PlayerInput[] =
          eaten.length === 0 && (eatsIn === null || eatsIn > EATING_KEPT_FREE)
            ? planned
            : [
                ...eaten.map((action): PlayerInput => ({ kind: 'action', action })),
                ...planned.filter((input) => input.kind !== 'action' || input.action.type !== 'itemAction'),
              ];
        // It shoots on the run, as recorded: straight on, until its corner is worth turning for.
        if (shotOn === tick && self.next.move && distanceToHim(self.tile) > 2)
          return [...inputs.filter(({ kind }) => kind !== 'walk'), ...walkTo([self.tile[0], self.tile[1] + 2], self)];
        // Until it has shot, it only runs at him: the bow fires by itself once he is in range.
        if (shotOn !== null || !self.alive || !self.next.inputs) return inputs;
        const ready = inputs.filter((input) => input.kind !== 'walk' && !isAttack(input));
        const isClickable = view.npcs.some(({ id, clickable }) => id === SOTETSEG_ID && clickable);
        if (!isClickable || self.attackTarget === SOTETSEG_ID) return ready;
        return [...ready, { kind: 'action', action: { type: 'attackTarget', targetId: SOTETSEG_ID } }];
      }
      if (!self.alive || !self.next.inputs) return [];
      const clicks = fighter.decide(view).filter(({ kind }) => kind !== 'walk');
      // With the maze over, nothing down there is in the way any more.
      if (isBelow && (!maze || toArenaTile(self.tile)[1] > MAZE_LAST_Y)) {
        const isHeading = !view.objects.includes(SOTETSEG_PORTAL_KEY);
        return isHeading
          ? clicks
          : [...clicks, { kind: 'action', action: { type: 'locInteraction', key: SOTETSEG_PORTAL_KEY } }];
      }
      const known = reactsTo(view);
      const go = maySetOff(view, known);
      return self.next.move ? [...clicks, ...walkTo(mazeTarget(self.tile, known, go), self)] : clicks;
    },
  };
}

export const sotetsegMelee = partnerStrategy<SotetsegPartnerView, typeof PARAMS, typeof SPEC_OPTIONS>({
  id: 'sotetseg-melee',
  label: 'Melee',
  about: 'Opens as the Start setting says, steps back from his melee when low, shares the ball and runs the maze.',
  loadout: LOADOUT,
  boosts: BOOSTS,
  opensIn: (mechanics) => (readSotetsegStart(mechanics[SOTETSEG_START_KEY]) === 'range' ? {} : MELEE.worn),
  params: PARAMS,
  options: SPEC_OPTIONS,
  switchesTo: () => [MELEE, { worn: { weapon: ELDER_MAUL }, attack: MAUL_ATTACK }],
  create: sotetsegFighter,
});
