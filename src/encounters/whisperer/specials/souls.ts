import { applyNpcHealing } from '../../../core/combat/npcHealing';
import type { EncounterContext } from '../../../core/encounters/types';
import { emitEncounterVisual } from '../../../core/events/encounterVisual';
import { actorVisualTarget, npcProjectileSource } from '../../../npcs/projectileCue';
import { createSoul, SOUL_NPC_ID, SOUL_SHADOW_NPC_ID } from '../../../npcs/whisperer/adds';
import type { Coordinate } from '../../../types/simulation';
import {
  SOUL_CHANT_TICKS,
  SOUL_TILES,
  SOULS_ALL_DAMAGE,
  SOULS_FAIL_DAMAGE,
  SOULS_FAIL_HEAL,
  SOULS_REWARD_DAMAGE,
  SOULS_REWARD_PERCENT,
  SOULS_REWARD_SANITY,
  SOULS_TICKS,
  SPECIAL_SPOTANIMS,
} from '../constants';
import type { Special, SpecialFight } from './special';

export type SoulSet = 'vita' | 'oratio' | 'sanitas' | 'mors';
/** Wiki, Lost Soul: the four sets, each one soul larger in Awakened mode. The text colors stand for the souls' own. */
export const SOUL_SETS: Readonly<
  Record<SoulSet, { readonly phrase: string; readonly color: string; readonly size: number }>
> = {
  vita: { phrase: 'Vita!', color: '#ffff00', size: 3 },
  oratio: { phrase: 'Oratio!', color: '#4f7dff', size: 4 },
  sanitas: { phrase: 'Sanitas!', color: '#00ffff', size: 4 },
  mors: { phrase: 'Mors!', color: '#00ff00', size: 5 },
};

interface Soul {
  readonly id: string;
  readonly tile: Coordinate;
  readonly set: SoulSet;
}

/** The sets dealt at random over the sixteen tiles. UNVERIFIED (question 8). */
export function dealSouls(random: () => number): SoulSet[] {
  const sets = (Object.keys(SOUL_SETS) as SoulSet[]).flatMap((set) => Array<SoulSet>(SOUL_SETS[set].size).fill(set));
  for (let index = sets.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [sets[index], sets[other]] = [sets[other], sets[index]];
  }
  return sets;
}

/** Soul Siphon: kill every soul from within the Shadow Realm before the chant ends; each whole set pays a reward. */
export class SoulSiphon implements Special {
  readonly kind = 'souls';
  private souls: Soul[] = [];
  private spawned = false;

  start({ ctx, boss, random }: SpecialFight): void {
    this.souls = dealSouls(random).map((set, index) => ({
      id: `whisperer-soul-${ctx.tick}-${index}`,
      tile: SOUL_TILES[index],
      set,
    }));
    emitEncounterVisual(ctx.tickEvents, {
      animations: [],
      graphics: [],
      projectiles: this.souls.map(({ tile }) => ({
        spotAnimId: SPECIAL_SPOTANIMS.soulSpawn,
        sourcePosition: npcProjectileSource(boss),
        target: { kind: 'tile', position: tile },
        startDelayCycles: 0,
        endDelayCycles: 60,
        slope: 0,
        startOffset: 128,
        startHeight: 500,
        endHeight: 0,
      })),
    });
  }

  step(age: number, fight: SpecialFight): boolean {
    const { ctx, boss, shadowRealm } = fight;
    if (age === 1) {
      this.spawned = true;
      for (const { id, tile } of this.souls) ctx.spawnNpc(createSoul(id, tile, shadowRealm, ctx.tick));
    }
    if (shadowRealm && age >= 2 && age % SOUL_CHANT_TICKS === 1) {
      for (const { id, set } of this.souls) {
        ctx.tickEvents.emit({
          type: 'overhead_text',
          anchor: { kind: 'actor', actorId: id },
          overheadText: SOUL_SETS[set].phrase,
          overheadTextColor: SOUL_SETS[set].color,
          overheadCycle: SOUL_CHANT_TICKS,
        });
      }
    }
    if (age < SOULS_TICKS) return false;
    // Awakened: "all souls must be killed in time" (Wiki). Each soul left flies back into her.
    emitEncounterVisual(ctx.tickEvents, {
      animations: [{ actorId: boss.id, clipId: 'soulResolve', delayCycles: 0 }],
      graphics: [],
      projectiles: this.souls.map(({ tile: [x, y] }) => ({
        spotAnimId: shadowRealm ? SPECIAL_SPOTANIMS.soulAbsorbShadow : SPECIAL_SPOTANIMS.soulAbsorb,
        sourcePosition: [x + 0.5, y + 0.5],
        target: actorVisualTarget(boss),
        startDelayCycles: 0,
        endDelayCycles: 60,
        slope: 0,
        startOffset: 0,
        startHeight: 0,
        endHeight: 100,
      })),
    });
    fight.damages.push({ source: 'Soul Siphon', attackType: 'typeless', baseDamage: SOULS_FAIL_DAMAGE });
    applyNpcHealing(boss, SOULS_FAIL_HEAL, ctx.tickEvents);
    fight.say('soulsFailed');
    return true;
  }

  onNpcDefeated(npcId: string, fight: SpecialFight): boolean {
    const soul = this.souls.find(({ id }) => id === npcId);
    if (!soul) return false;
    this.souls = this.souls.filter((other) => other !== soul);
    if (!this.souls.some(({ set }) => set === soul.set)) this.reward(soul.set, fight);
    if (this.souls.length > 0) return false;
    this.hurt(SOULS_ALL_DAMAGE, fight);
    fight.say('soulsFull');
    return true;
  }

  private reward(set: SoulSet, fight: SpecialFight): void {
    const player = fight.ctx.world.getPlayer();
    if (!player) return;
    if (set === 'vita') {
      const { hp, maxHp } = player.vitals;
      const healed = Math.max(hp, Math.min(maxHp, hp + Math.floor((maxHp * SOULS_REWARD_PERCENT) / 100)));
      player.vitals = { ...player.vitals, hp: healed };
      player.stats = { ...player.stats, hitpoints: { ...player.stats.hitpoints, current: healed } };
    } else if (set === 'oratio') {
      const { points, maxPoints } = player.prayerState;
      const restored = Math.min(maxPoints, points + Math.floor((maxPoints * SOULS_REWARD_PERCENT) / 100));
      player.prayerState = { ...player.prayerState, points: restored };
    } else if (set === 'sanitas') fight.gainSanity(SOULS_REWARD_SANITY);
    else this.hurt(SOULS_REWARD_DAMAGE, fight);
  }

  /** Damage from the souls to her, never her last hitpoint: the marks stand far above it. */
  private hurt(amount: number, { boss, ctx }: SpecialFight): void {
    const dealt = Math.min(amount, boss.vitals.hp - 1);
    if (dealt <= 0) return;
    boss.vitals = { ...boss.vitals, hp: boss.vitals.hp - dealt };
    ctx.tickEvents.emit({ type: 'hitsplat_spawned', targetId: boss.id, amount: dealt, hitsplatType: 'damage' });
  }

  onRealmChange(shadowRealm: boolean, ctx: EncounterContext): void {
    for (const { id } of this.souls) {
      const actor = ctx.world.getNpc(id);
      if (!actor) continue;
      actor.npcTypeId = shadowRealm ? SOUL_SHADOW_NPC_ID : SOUL_NPC_ID;
      if (shadowRealm) delete actor.untargetable;
      else actor.untargetable = true;
    }
  }

  clear(ctx: Pick<EncounterContext, 'despawnNpc'>): void {
    if (this.spawned) for (const { id } of this.souls) ctx.despawnNpc(id);
    this.souls = [];
  }
}
