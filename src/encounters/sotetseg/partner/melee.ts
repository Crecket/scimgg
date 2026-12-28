import { canUseAction } from '../../../core/itemActions';
import {
  COMBAT_PARAMS,
  combatController,
  type GearSet,
  type PartnerController,
} from '../../../core/partners/controller';
import { walkTo } from '../../../core/partners/inputs';
import type { MovementPlan } from '../../../core/partners/movement';
import type { ParamsOf } from '../../../core/partners/params';
import { partnerStrategy } from '../../../core/partners/partner';
import { supplySlot } from '../../../core/partners/supplies';
import type { PartnerSelf, Tile } from '../../../core/partners/view';
import type { PlayableAction, PlayerInput } from '../../../core/playerInput';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { EQUIPMENT_PRESETS } from '../../../data/playerPresets';
import { createEmptyCombatSupplies, type EncounterLoadout } from '../../../types/encounterLoadout';
import { PrayerType } from '../../../types/simulation';
import { SOTETSEG_BOUNDS, SOTETSEG_ID, SOTETSEG_SHADOW_EXIT } from '../constants';
import { isInShadowRealm, MAZE_LAST_Y, toArenaTile, toShadowTile } from '../maze';
import { sotetsegPartnerStand } from '../players';
import { isAtGatherRow, isRunnerAhead, mazeStep } from './mazeWalk';
import type { SotetsegPartnerView } from './view';

const ANGLERFISH = 13441;
/** 1 dose up to 4. */
const STAMINA: readonly number[] = [12631, 12629, 12627, 12625];
const COMBAT_POTION: readonly number[] = [23694, 23691, 23688, 23685];
/** Special attack weapons, brews, a ranging potion and what a thrall takes: it uses none, so food goes in their place. */
const LEFT_OUT: ReadonlySet<number> = new Set([21003, 13652, 11804, 23733, 6685, 25818, 27281]);
const TWISTED_BOW = 20997;
const BOW_ATTACK: GearSet['attack'] = { attackRange: 10, attackSpeed: 5, meleeReach: 'cardinal' };
const SCYTHE_ATTACK: GearSet['attack'] = { attackRange: 1, attackSpeed: 5, meleeReach: 'cardinal' };
/** The tick it sets off from the entrance, as recorded: it is in range and shoots on tick 5. */
const SETS_OFF = 1;
/**
 * The change from the bow to the Scythe set, by ticks after the shot, as in the recorded opening: what is on 2, 3 and 4
 * ticks after it.
 */
const SWAPS: readonly (readonly [after: number, worn: GearSet['worn']])[] = [
  [2, { weapon: 22325, cape: 24224 }],
  [3, { amulet: 29801, body: 30779, legs: 30781, hands: 22981 }],
  [4, { head: 28254 }],
];
const MELEE: GearSet = { worn: Object.assign({}, ...SWAPS.map(([, worn]) => worn)), attack: SCYTHE_ATTACK };
/** In front of his head, where a team shares the ball. */
const BALL_TILE: Tile = [15, 37];
/** How long a runner stands on the third row. It cannot see from the Shadow Realm whether the others are ready. */
const GATHER_TICKS = 4;

const { equipment, inventory, supplies } = EQUIPMENT_PRESETS.sotetseg.max_scythe;
const LOADOUT: EncounterLoadout = {
  equipment,
  inventory: inventory.map((item) => (item !== null && LEFT_OUT.has(item.id) ? { id: ANGLERFISH } : item)),
  supplies: supplies ?? createEmptyCombatSupplies(),
};

const isAttack = (input: PlayerInput): boolean => input.kind === 'action' && input.action.type === 'attackTarget';

/** Half of a trio's ball: with more than this left, sharing it with one other is survived. */
const BALL_HP = 75;

const distance = ([x, y]: Tile, [toX, toY]: Tile): number => Math.max(Math.abs(x - toX), Math.abs(y - toY));
const distanceToHim = ([, y]: Tile): number => SOTETSEG_BOUNDS.minY - y;
const doseSlot = ({ inventory: items }: PartnerSelf, doses: readonly number[]): number =>
  items.findIndex((item) => item !== null && doses.includes(item.id));

/** Whatever lands on the next tick; with nothing due, his melee. */
function protect({ self, tick, shots, maze }: SotetsegPartnerView): PrayerType | null {
  if (maze) return null;
  // Out of his reach, only orbs can come.
  if (self.equipment.weapon === TWISTED_BOW) return PrayerType.ProtectMagic;
  const orb = shots.find(({ kind, targetId, lands }) => kind !== 'ball' && targetId === self.id && lands === tick + 1);
  if (orb === undefined) return PrayerType.ProtectMelee;
  return orb.kind === 'magic' ? PrayerType.ProtectMagic : PrayerType.ProtectRange;
}

/** Its own corner of him, or beside the ball's target until that lands. */
function ground({ self, party, shots }: SotetsegPartnerView): MovementPlan {
  const ball = shots.find(({ kind }) => kind === 'ball');
  if (ball === undefined) {
    const user = party.find(({ id, alive }) => id === PLAYER_ACTOR_ID && alive)?.tile ?? null;
    const stand = sotetsegPartnerStand(self.id, party.length + 1, user);
    return { outcome: () => null, distaste: (tile) => distance(tile, stand), obstacleAt: () => SOTETSEG_BOUNDS };
  }
  const target = [self, ...party].find(({ id }) => id === ball.targetId);
  // A partner it is for comes to the front; anyone else is met where they stand.
  const meets = target === undefined || target.id === self.id || target.id.startsWith('partner:');
  const tile = meets ? BALL_TILE : target.tile;
  return {
    outcome: (tick, held) =>
      tick === ball.lands && distance(held, tile) > 1 ? { hits: 0, maxDamage: 0, missed: distance(held, tile) } : null,
    distaste: (held) => distance(held, tile),
    obstacleAt: () => SOTETSEG_BOUNDS,
  };
}

/**
 * Food for the ball: early enough to eat again, and then as it lands, when the hit is already worked out from the
 * hitpoints before. Only where the controller's own eating leaves the tick free.
 */
function ballFood({ self, tick, shots }: SotetsegPartnerView, params: ParamsOf<typeof COMBAT_PARAMS>): number | null {
  const ball = shots.find(({ kind }) => kind === 'ball');
  if (ball === undefined || self.hp > BALL_HP) return null;
  const isEating = self.hp <= params.eatNowHp || (self.hp <= params.eatAtHp && self.nextAttackTick <= tick + 1);
  const away = ball.lands - tick;
  return isEating || (away > 1 && away <= 4) ? null : supplySlot(self, 'heal', tick + 1);
}

/** Its legs and its boost: one dose at a time, and none on a tick a restore is drunk on. */
function prepare(view: SotetsegPartnerView, params: ParamsOf<typeof COMBAT_PARAMS>): PlayableAction[] {
  const { self, tick, maze } = view;
  const run: PlayableAction[] = !self.running && self.runEnergy > 0 ? [{ type: 'runToggle' }] : [];
  const restores = self.prayerPoints <= params.restoreAtPrayer && supplySlot(self, 'prayer', tick + 1) !== null;
  if (restores) return run;
  const food = ballFood(view, params);
  if (food !== null) return [...run, { type: 'itemAction', inventoryIndex: food }];
  if (!canUseAction(self.itemCooldowns, 'potion', tick + 1)) return run;
  const { strength } = self.stats;
  const slot =
    self.runEnergy <= 40 && self.timers.staminaTicks === 0
      ? doseSlot(self, STAMINA)
      : // A divine potion takes 10 hitpoints.
        !maze && strength.current <= strength.max && self.hp > params.eatAtHp + 10
        ? doseSlot(self, COMBAT_POTION)
        : -1;
  return slot === -1 ? run : [...run, { type: 'itemAction', inventoryIndex: slot }];
}

/** The next click in the maze, in the realm it is in; past the last row of the Shadow Realm's, the way out. */
function mazeTarget(tile: Tile, known: readonly Tile[], go: boolean): Tile {
  if (!isInShadowRealm(tile)) return mazeStep(tile, known, go);
  const over = toArenaTile(tile);
  return over[1] > MAZE_LAST_Y ? SOTETSEG_SHADOW_EXIT : toShadowTile(mazeStep(over, known, go));
}

function sotetsegFighter(params: ParamsOf<typeof COMBAT_PARAMS>): PartnerController<SotetsegPartnerView> {
  /** The tick its opening shot left on. */
  let shotOn: number | null = null;
  const gear = ({ tick }: SotetsegPartnerView): GearSet => {
    if (shotOn === null) return { worn: {}, attack: BOW_ATTACK };
    // What is clicked now is on by the next tick.
    const after = tick + 1 - shotOn;
    const worn = SWAPS.filter(([from]) => after >= from).map(([, pieces]) => pieces);
    return { worn: Object.assign({}, ...worn), attack: SCYTHE_ATTACK };
  };
  const fighter = combatController<SotetsegPartnerView>(
    {
      target: ({ npcs }) => npcs.find(({ id, clickable }) => id === SOTETSEG_ID && clickable)?.id ?? null,
      protect,
      boost: ({ self }) => (self.equipment.weapon === TWISTED_BOW ? PrayerType.Rigour : PrayerType.Piety),
      gear,
      prepare: (view) => prepare(view, params),
      movement: ground,
    },
    params,
  );
  /** The tick it reached the third row of the maze that began on `maze`. */
  let gathered: { readonly maze: number; readonly on: number } | null = null;

  const maySetOff = ({ self, tick, maze }: SotetsegPartnerView): boolean => {
    if (!maze) return false;
    if (maze.runnerId !== self.id) return isRunnerAhead(maze.known);
    if (!isAtGatherRow(toArenaTile(self.tile))) return false;
    if (gathered?.maze !== maze.startedOn) gathered = { maze: maze.startedOn, on: tick };
    return tick - gathered.on >= GATHER_TICKS;
  };

  return {
    decide(view) {
      const { self, maze, tick } = view;
      if (shotOn === null && self.nextAttackTick > tick) shotOn = tick;
      if (!maze) {
        const inputs = fighter.decide(view);
        // It shoots on the run, as recorded: straight on, until its corner is worth turning for.
        if (shotOn === tick && self.next.move && distanceToHim(self.tile) > 2)
          return [...inputs.filter(({ kind }) => kind !== 'walk'), ...walkTo([self.tile[0], self.tile[1] + 2], self)];
        // Until it has shot, it only runs at him: the bow fires by itself once he is in range.
        if (shotOn !== null || !self.alive || !self.next.inputs) return inputs;
        const ready = inputs.filter((input) => input.kind !== 'walk' && !isAttack(input));
        const isClickable = view.npcs.some(({ id, clickable }) => id === SOTETSEG_ID && clickable);
        if (tick < SETS_OFF || !isClickable || self.attackTarget === SOTETSEG_ID) return ready;
        return [...ready, { kind: 'action', action: { type: 'attackTarget', targetId: SOTETSEG_ID } }];
      }
      if (!self.alive || !self.next.inputs) return [];
      const clicks = fighter.decide(view).filter(({ kind }) => kind !== 'walk');
      const go = maySetOff(view);
      return self.next.move ? [...clicks, ...walkTo(mazeTarget(self.tile, maze.known, go), self)] : clicks;
    },
  };
}

export const sotetsegMelee = partnerStrategy<SotetsegPartnerView, typeof COMBAT_PARAMS, Record<never, never>>({
  id: 'sotetseg-melee',
  label: 'Melee',
  about: 'Opens with a Twisted bow, then attacks up close, shares the ball and runs the maze.',
  loadout: LOADOUT,
  params: COMBAT_PARAMS,
  switchesTo: () => [MELEE],
  create: sotetsegFighter,
});
