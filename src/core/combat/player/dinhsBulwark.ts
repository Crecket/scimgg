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

/** Observed: 9 enemies, the clicked one among them, so 10 hits with its second. The wiki says 10 enemies. */
export const SHIELD_BASH_MAX_TARGETS = 9;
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

/**
 * Shield Bash's other targets: NPCs with their south-west tile within 5 tiles of the player, and in line of
 * sight. A large NPC that only overhangs the area is not hit. In a crowd the eastern ones come first, the
 * closest this gets to the observed order (docs/research/dinhs-bulwark.md).
 */
export function selectShieldBashTargets(
  player: Readonly<Coordinate>,
  primary: Pick<NpcActor, 'id'>,
  candidates: readonly NpcActor[],
  canTarget: (candidate: NpcActor) => boolean,
): readonly NpcActor[] {
  return candidates
    .filter(
      (npc) =>
        npc.id !== primary.id &&
        Math.abs(npc.position[0] - player[0]) <= SHIELD_BASH_RADIUS &&
        Math.abs(npc.position[1] - player[1]) <= SHIELD_BASH_RADIUS &&
        hasLineOfSightToNpc(player[0], player[1], npc.position[0], npc.position[1], npc.size) &&
        canTarget(npc),
    )
    .sort((a, b) => b.position[0] - a.position[0] || b.position[1] - a.position[1])
    .slice(0, SHIELD_BASH_MAX_TARGETS - 1);
}
