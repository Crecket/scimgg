import { getEquipmentCombatBaseId } from '../../../data/equipmentCombatFamilies';
import { getWeaponCategory } from '../../../types/attackStyles';
import type { EquipmentStats } from '../../../types/equipmentStats';
import type { Coordinate, TickNumber } from '../../../types/simulation';
import type { NpcActor } from '../../actors/NpcActor';
import type { PlayerActor } from '../../actors/PlayerActor';
import { hasLineOfSightToNpc } from '../distance';

/**
 * Dinh's bulwark and its ornament (/w/Dinh's_bulwark, rev 15445034): Pummel's Strength bonus, Block's
 * damage reduction and Shield Bash. What the wiki leaves open, and the policy chosen for it, is in
 * docs/research/dinhs-bulwark.md.
 */
const DINHS_BULWARK_ID = 21015;

/** Both of the wiki's delays: before Block reduces damage, and before an attack after leaving Block. */
export const BULWARK_STANCE_DELAY_TICKS = 8;

/** Observed: the area hits 9 enemies, on top of the hit on the clicked one, so 10 hits in a crowd. */
const SHIELD_BASH_AREA_TARGETS = 9;
/** "a 11×11 area around the player". */
const SHIELD_BASH_RADIUS = 5;

type StyledWeapon = Readonly<{
  equipment: Readonly<Pick<PlayerActor['equipment'], 'weapon'>>;
  selectedAttackStyleIndex: number;
}>;

export function isDinhsBulwark(weaponId: number | undefined): boolean {
  return weaponId !== undefined && getEquipmentCombatBaseId(weaponId) === DINHS_BULWARK_ID;
}

/** Whether the bulwark is worn on Block, with which "players lose the ability to attack". */
export function isBulwarkBlocking(player: StyledWeapon): boolean {
  if (!isDinhsBulwark(player.equipment.weapon)) return false;
  return getWeaponCategory(player.equipment.weapon).styles[player.selectedAttackStyleIndex]?.attackType === 'None';
}

/** Block worn into the fight is already up: its delay is only for switching to it. Call before the first tick's inputs. */
export function wearBulwarkBlockIntoFight(player: PlayerActor, tick: TickNumber): void {
  if (isBulwarkBlocking(player)) player.bulwarkBlockSinceTick = tick - BULWARK_STANCE_DELAY_TICKS;
}

/**
 * Starts Block's clock on the first tick it is up. Leaving Block, by changing style or by equipping another
 * weapon, drops the clock and locks the player's attacks for 8 ticks.
 */
export function updateBulwarkBlock(player: PlayerActor, tick: TickNumber): void {
  if (isBulwarkBlocking(player)) {
    player.bulwarkBlockSinceTick ??= tick;
  } else if (player.bulwarkBlockSinceTick !== undefined) {
    player.bulwarkBlockSinceTick = undefined;
    player.bulwarkAttackLockedUntilTick = tick + BULWARK_STANCE_DELAY_TICKS;
  }
}

/**
 * How an attack in hand is refused: no combat spell with the bulwark and no attack on Block, each with the
 * message, and none with any weapon within 8 ticks of leaving Block, without one.
 */
export function bulwarkAttackRefusal(player: PlayerActor, tick: TickNumber): 'message' | 'silent' | undefined {
  if (isBulwarkBlocking(player) || (isDinhsBulwark(player.equipment.weapon) && player.manualCastSpell)) {
    return 'message';
  }
  return tick < (player.bulwarkAttackLockedUntilTick ?? 0) ? 'silent' : undefined;
}

/** "incoming damage is reduced by 20%", from 8 ticks after switching to Block. Rounded down, as the game always does. */
export function applyBulwarkBlock(damage: number, player: PlayerActor, tick: TickNumber): number {
  const since = player.bulwarkBlockSinceTick;
  if (since === undefined || tick < since + BULWARK_STANCE_DELAY_TICKS || !isBulwarkBlocking(player)) return damage;
  return Math.floor((damage * 4) / 5);
}

/**
 * Pummel's extra Strength bonus: "max(0, (Stab + Slash + Crush + Ranged Defence - 800) / 12 - 38)" over
 * everything worn. Floored: "OSRS always rounds down" (Mod Goblin, docs/research/dinhs-bulwark.md).
 */
export function bulwarkStrengthBonus(
  stats: Readonly<Pick<EquipmentStats, 'defenceStab' | 'defenceSlash' | 'defenceCrush' | 'defenceRanged'>>,
): number {
  const defence = stats.defenceStab + stats.defenceSlash + stats.defenceCrush + stats.defenceRanged;
  return Math.max(0, Math.floor((defence - 800) / 12) - 38);
}

/** The game's 8x8 map area along one axis. */
const mapArea = (tile: number): number => tile >> 3;

/** The tick the NPC entered the map area it stands in, as far back as its position history goes. */
function mapAreaArrivalTick(npc: NpcActor, tick: TickNumber): TickNumber {
  const [x, y] = npc.position;
  let arrival = tick;
  for (;;) {
    const before = npc.history.get(arrival - 1);
    if (before === undefined || mapArea(before[0]) !== mapArea(x) || mapArea(before[1]) !== mapArea(y)) return arrival;
    arrival -= 1;
  }
}

export interface ShieldBashTargets {
  /** Every enemy hit besides the clicked one. */
  readonly others: readonly NpcActor[];
  /** Whether the area hits the clicked enemy too, on top of the hit it always takes. */
  readonly primaryDoubled: boolean;
}

/**
 * Who Shield Bash hits in multicombat besides the clicked enemy, and whether that one is hit twice. The
 * area has nine places, the clicked enemy's included: NPCs in sight with their south-west tile within 5
 * tiles, by map area from the east and then the north, the newest arrival in an area first. A clicked
 * enemy that misses out on a place is hit once, and nine others are. docs/research/dinhs-bulwark.md.
 */
export function selectShieldBashTargets(
  player: Readonly<Coordinate>,
  primary: Pick<NpcActor, 'id'>,
  candidates: readonly NpcActor[],
  tick: TickNumber,
  canTarget: (candidate: NpcActor) => boolean,
): ShieldBashTargets {
  const area = candidates
    .filter(
      (npc) =>
        Math.abs(npc.position[0] - player[0]) <= SHIELD_BASH_RADIUS &&
        Math.abs(npc.position[1] - player[1]) <= SHIELD_BASH_RADIUS &&
        hasLineOfSightToNpc(player[0], player[1], npc.position[0], npc.position[1], npc.size) &&
        (npc.id === primary.id || canTarget(npc)),
    )
    .map((npc) => ({ npc, arrival: mapAreaArrivalTick(npc, tick) }))
    .sort(
      (a, b) =>
        mapArea(b.npc.position[0]) - mapArea(a.npc.position[0]) ||
        mapArea(b.npc.position[1]) - mapArea(a.npc.position[1]) ||
        b.arrival - a.arrival ||
        (b.npc.processingOrder ?? 0) - (a.npc.processingOrder ?? 0),
    )
    .slice(0, SHIELD_BASH_AREA_TARGETS)
    .map(({ npc }) => npc);
  const others = area.filter((npc) => npc.id !== primary.id);
  return { others, primaryDoubled: others.length > 0 && others.length < area.length };
}
