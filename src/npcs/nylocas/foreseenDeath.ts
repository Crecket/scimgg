import type { NpcActor } from '../../core/actors/NpcActor';
import type { ActorId } from '../../core/actors/types';
import { isScythe } from '../../core/combat/player/scythe';
import { scalePlayerHitDamage } from '../../core/combat/playerHitApplication';
import type { NpcDefinitionContext } from '../../core/npcs';
import type { PendingHit } from '../../core/WorldState';
import { NYLOCAS_BURST_AGE } from './constants';
import { type NylocasState, nylocasAge, nylocasDefinition, nylocasStyleAt } from './nylocas';

const inTheRightStyle = (hit: PendingHit, npc: NpcActor, state: NylocasState): boolean =>
  hit.style === nylocasStyleAt(state, nylocasAge(npc, hit.launchTick));

/** Whether an attack in `style` made now cannot hurt it: in the wrong style, or by a player already shut out or about to be. */
export function nylocasShutsOut(
  npc: NpcActor,
  playerId: ActorId,
  style: PendingHit['style'],
  { tick, pendingHits }: { readonly tick: number; readonly pendingHits: readonly PendingHit[] },
): boolean {
  const state = nylocasDefinition.getState(npc);
  if (state === null) return false;
  return (
    style !== nylocasStyleAt(state, nylocasAge(npc, tick)) ||
    state.nulledBy.includes(playerId) ||
    pendingHits.some(
      (hit) =>
        hit.targetId === npc.id &&
        hit.sourceId === playerId &&
        hit.recoil !== true &&
        !inTheRightStyle(hit, npc, state),
    )
  );
}

function damageOf(hit: PendingHit): number {
  if (!hit.accuracySucceeded && hit.dealsDamageOnMiss !== true) return 0;
  const { outgoingDamageMultiplier = 1, specDamageMultiplier = 1 } = hit.launchDamageMultipliers ?? {};
  const rolled = hit.accuracySucceeded ? Math.max(1, hit.rolledDamage) : hit.rolledDamage;
  return scalePlayerHitDamage(rolled + Math.floor((rolled * (hit.damageBonusPercent ?? 0)) / 100), {
    outgoingDamageMultiplier,
    specialAttackDamageMultiplier: hit.usingSpecialAttack ? specDamageMultiplier : 1,
  });
}

/** What the hits on their way will take off it, for those `counts` accepts. Any wrong-style one shuts its player out as it lands. */
function damageOnItsWay(
  npc: NpcActor,
  state: NylocasState,
  hits: readonly PendingHit[],
  counts: (hit: PendingHit) => boolean,
): number {
  const nulled = new Set<ActorId>(state.nulledBy);
  let total = 0;
  for (const hit of hits) {
    if (hit.targetId !== npc.id) continue;
    if (!inTheRightStyle(hit, npc, state)) nulled.add(hit.sourceId);
    if (nulled.has(hit.sourceId) || nylocasAge(npc, hit.impactTick) >= NYLOCAS_BURST_AGE || !counts(hit)) continue;
    total += damageOf(hit);
  }
  return total;
}

/**
 * Whether the hits already on their way to a Nylocas will kill it, as far as Nylo Death Indicators can tell in the game from
 * experience drops, its own player's and the Party's (InfernoStats/Nylo-Death-Indicators,
 * `src/main/java/com/infernostats/NyloDeathIndicatorsPlugin.java` at e81643ce124498cd6926c52dfe0f80bda6284039):
 *
 * - One drop covers everything an attack hits, so a barrage or a chinchompa counts only when it kills all it can hurt
 *   (`handleAreaOfEffectAttack`).
 * - A scythe's never counts (`MULTIKILL_MELEE_WEAPONS`), nor any other melee attack that hits several.
 */
export function nylocasDeathForeseen(npc: NpcActor, { tick, world }: NpcDefinitionContext): boolean {
  const state = nylocasDefinition.getState(npc);
  if (state === null || !world.pendingHits.some(({ targetId }) => targetId === npc.id)) return false;
  const hits = world.pendingHits
    .filter(({ sourceId, recoil }) => recoil !== true && world.getPlayerById(sourceId) !== null)
    .sort((a, b) => a.impactTick - b.impactTick || a.enqueueSequence - b.enqueueSequence);

  const killsAllItHits = (attack: readonly PendingHit[]): boolean =>
    [...new Set(attack.map(({ targetId }) => targetId))].every((id) => {
      const target = world.getNpc(id);
      const targetState = target && nylocasDefinition.getState(target);
      if (!target?.alive || !targetState) return true;
      const own = attack.filter(({ targetId }) => targetId === id);
      if (!own.some((hit) => inTheRightStyle(hit, target, targetState))) return true;
      return damageOnItsWay(target, targetState, own, () => true) >= target.vitals.hp;
    });
  const counts = (hit: PendingHit): boolean => {
    const attack = hits.filter(
      ({ sourceId, launchTick }) => sourceId === hit.sourceId && launchTick === hit.launchTick,
    );
    const hitsSeveral = attack.some(({ targetId }) => targetId !== hit.targetId);
    if (hit.style !== 'melee') return !hitsSeveral || killsAllItHits(attack);
    // A melee hit lands a tick after its swing, so on any later tick the weapon held may be another.
    return !hitsSeveral && !(hit.launchTick === tick && isScythe(world.getPlayerById(hit.sourceId)?.equipment.weapon));
  };
  return damageOnItsWay(npc, state, hits, counts) >= npc.vitals.hp;
}
