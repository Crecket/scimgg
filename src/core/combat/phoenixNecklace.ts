import type { PlayerActor } from '../actors/PlayerActor';

/** Phoenix necklace (/w/Phoenix_necklace, oldid=15386858). */
const PHOENIX_NECKLACE_ID = 11090;

/**
 * What the worn necklace heals now, or null when it does nothing: at "20% of the maximum or below" it restores 30% of
 * the Hitpoints level, rounded down, and is destroyed. It does not save its wearer from a killing hit.
 */
export function phoenixNecklaceHeal(player: PlayerActor): number | null {
  const { hp, maxHp } = player.vitals;
  if (!player.alive || player.equipment.amulet !== PHOENIX_NECKLACE_ID || hp <= 0 || hp * 5 > maxHp) return null;
  return Math.floor((player.stats.hitpoints.max * 3) / 10);
}
