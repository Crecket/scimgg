import type { NpcActor } from '../../core/actors/NpcActor';
import type { PlayerActor } from '../../core/actors/PlayerActor';
import type { NpcProjectileCue } from '../../core/events/encounterVisual';
import { actorVisualTarget, npcProjectileSource } from '../projectileCue';
import { NYLOCAS_PROJECTILES, type NylocasStyle } from './constants';

/** What flies at the player when a Nylocas or the boss attacks in this style: nothing for melee. */
export function thrownAt(
  who: keyof typeof NYLOCAS_PROJECTILES,
  style: NylocasStyle,
  actor: NpcActor,
  target: PlayerActor,
): NpcProjectileCue[] {
  if (style === 'melee') return [];
  return [
    {
      ...NYLOCAS_PROJECTILES[who][style],
      sourcePosition: npcProjectileSource(actor),
      target: actorVisualTarget(target),
    },
  ];
}
