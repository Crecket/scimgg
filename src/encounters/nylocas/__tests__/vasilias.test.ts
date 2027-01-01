import { describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import { isCoreEvent } from '../../../core/events/types';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import type { SimulationEngine } from '../../../core/SimulationEngine';
import type { NylocasStyle } from '../../../npcs/nylocas/constants';
import {
  VASILIAS_ARRIVING_NPC_ID,
  VASILIAS_ID,
  VASILIAS_NPC_IDS,
  VASILIAS_SPAWN,
  vasiliasDefinition,
} from '../../../npcs/nylocas/vasilias';
import { enqueueEnginePendingHit } from '../../../test/helpers/pendingHits';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import { type Coordinate, PrayerType } from '../../../types/simulation';
import { nextInstanceCycle } from '../../instanceTimer';
import { RAID_SCALE_KEY } from '../../raidScale';
import { createSimulationEngineForNewRun, createSimulationEngineFromRunConfig } from '../../simulationEngineFactory';
import { NYLOCAS_BARRIER_KEY } from '../constants';
import { NYLOCAS_START_KEY } from '../controls';
import { NYLOCAS_RENDER_CONFIG } from '../renderConfig';

/** A run that opens on the boss, with the player beside where he lands. */
class Fight {
  readonly engine: SimulationEngine;
  /** The tick he appeared. */
  readonly arrived: number;

  constructor({ seed = 7, scale = 3, late = 0 } = {}) {
    const { encounter, ...recorded } = createSimulationEngineForNewRun({
      encounterConfig: {
        kind: 'nylocas',
        mechanics: { infiniteHealth: true, [NYLOCAS_START_KEY]: 'boss', [RAID_SCALE_KEY]: String(scale) },
      },
      enableIntro: false,
      stats: createDefaultStats(),
      inventory: createEmptyInventory(),
      equipment: {},
      combatSupplies: createEmptyCombatSupplies(),
      attackStylePerCategory: {},
      combatSeed: seed,
    }).getRunConfig();
    const engine = createSimulationEngineFromRunConfig(
      { ...recorded, encounter: { ...encounter, seeds: { encounterSeed: seed } } },
      null,
    );
    if (!engine) throw new Error('the run could not be built');
    this.engine = engine;
    while (this.now % 4 !== late) this.tick();
    this.engine.applyAction({ type: 'locInteraction', key: NYLOCAS_BARRIER_KEY });
    for (let i = 0; i < 40 && !this.found; i++) this.tick();
    this.arrived = this.now;
    this.stand([29, 24]);
  }

  get now(): number {
    return this.engine.getState().currentTick;
  }

  get found(): NpcActor | undefined {
    return this.engine['worldState'].getAllNpcs().find(({ id }) => id === VASILIAS_ID);
  }

  get boss(): NpcActor {
    const { found } = this;
    if (!found) throw new Error('he is not there');
    return found;
  }

  stand(tile: Coordinate): void {
    this.engine['worldState'].getPlayerById(PLAYER_ACTOR_ID)!.position = [...tile];
  }

  tick(count = 1): void {
    for (let i = 0; i < count; i++) this.engine.advanceTick(this.engine.getState().playerPosition);
  }

  tickTo(age: number): void {
    this.tick(this.arrived + age - this.now);
  }

  attacked(): boolean {
    return this.engine
      .getLastTickEvents()
      .some((event) => isCoreEvent(event, 'attack_started') && event.sourceId === VASILIAS_ID);
  }

  hit(style: NylocasStyle, damage: number, launchTick = this.now): void {
    enqueueEnginePendingHit(this.engine, {
      ...{ sourceId: PLAYER_ACTOR_ID, targetId: VASILIAS_ID, rolledDamage: damage, accuracySucceeded: true, style },
      attackKind: ({ melee: 'melee_slash', range: 'range_arrow', magic: 'magic_fire' } as const)[style],
      launchTick,
      impactTick: this.now + 1,
    });
    this.tick();
  }

  ownHits(): number[] {
    return this.engine
      .getState()
      .damageHistory.filter(({ source, attackType }) => source === 'Nylocas Vasilias' && attackType === 'typeless')
      .map(({ baseDamage }) => baseDamage);
  }
}

describe('Nylocas Vasilias', () => {
  it('is drawn dropping in and dying', () => {
    const forms = NYLOCAS_RENDER_CONFIG.preloadNpcTypes!.filter(
      ({ npcTypeId }) =>
        npcTypeId === VASILIAS_ARRIVING_NPC_ID || Object.values<number>(VASILIAS_NPC_IDS).includes(npcTypeId),
    );
    expect(forms.map(({ npcTypeId, deathSeqId }) => [npcTypeId, deathSeqId])).toEqual([
      [8354, 8005],
      [8355, 8005],
      [8356, 7991],
      [8357, 7998],
    ]);
    expect(forms.every((form) => form.bossDeathAnimationEnabled && form.attackClips?.arrive === 8075)).toBe(true);
  });

  it('drops in on the fifth cycle start, and can be attacked 2 ticks later', () => {
    const fight = new Fight();
    const { encounter } = fight.engine.getState();
    if (encounter.kind !== 'nylocas') throw new Error('expected the Nylocas room');
    expect(fight.arrived - encounter.state.startTick!).toBeGreaterThanOrEqual(16);
    expect(fight.arrived - encounter.state.startTick!).toBeLessThanOrEqual(19);
    expect(nextInstanceCycle(fight.arrived)).toBe(fight.arrived);
    expect(fight.boss.position).toEqual(VASILIAS_SPAWN);
    expect(fight.boss.npcTypeId).toBe(VASILIAS_ARRIVING_NPC_ID);
    fight.tickTo(1);
    expect(fight.boss.npcTypeId).toBe(VASILIAS_ARRIVING_NPC_ID);
    fight.tickTo(2);
    expect(fight.boss.npcTypeId).toBe(VASILIAS_NPC_IDS.melee);
  });

  it.each([
    [1, 1875],
    [3, 1875],
    [4, 2187],
    [5, 2500],
  ])('has its hitpoints at scale %i', (scale, hp) => {
    expect(new Fight({ scale }).boss.vitals.maxHp).toBe(hp);
  });

  it('changes 11 ticks in and every 10 from there, never to the form he has', () => {
    const fight = new Fight();
    let before = 0;
    const changes: number[] = [];
    for (let age = 1; age <= 121; age++) {
      fight.tick();
      const { npcTypeId } = fight.boss;
      if (before !== 0 && npcTypeId !== before) changes.push(age);
      before = npcTypeId;
    }
    expect(changes).toEqual([2, 11, 21, 31, 41, 51, 61, 71, 81, 91, 101, 111, 121]);
  });

  it('attacks at 3 and 7 first, then twice a form from 2 or 3 ticks after each change', () => {
    const offsets = new Set<string>();
    for (let seed = 1; seed <= 6; seed++) {
      const fight = new Fight({ seed });
      const ages: number[] = [];
      for (let age = 1; age <= 100; age++) {
        fight.tick();
        if (fight.attacked()) ages.push(age);
      }
      expect(ages.slice(0, 2)).toEqual([3, 7]);
      for (let change = 11; change <= 81; change += 10) {
        offsets.add(String(ages.filter((age) => age >= change && age < change + 10).map((age) => age - change)));
      }
    }
    expect([...offsets].sort()).toEqual(['2,6', '3,7']);
  });

  it('hits for up to 70, a quarter of it through the right prayer, and nothing in melee', () => {
    const highest = { melee: [0, 0], range: [0, 0], magic: [0, 0] };
    const prayers = { melee: PrayerType.ProtectMelee, range: PrayerType.ProtectRange, magic: PrayerType.ProtectMagic };
    for (const protect of [0, 1]) {
      for (let seed = 1; seed <= 8; seed++) {
        const fight = new Fight({ seed });
        for (let age = 1; age <= 150; age++) {
          const { style } = vasiliasDefinition.getState(fight.boss)!;
          const { activePrayer } = fight.engine['worldState'].getPlayerById(PLAYER_ACTOR_ID)!;
          if (protect && activePrayer !== prayers[style])
            fight.engine.applyAction({ type: 'protectionPrayer', prayer: prayers[style] });
          fight.tick();
        }
        for (const { attackType, effectiveDamage } of fight.engine.getState().damageHistory) {
          if (attackType === 'typeless') continue;
          const row = highest[attackType as NylocasStyle];
          row[protect] = Math.max(row[protect], effectiveDamage);
        }
      }
    }
    for (const style of ['melee', 'range', 'magic'] as const) {
      expect(highest[style][0], style).toBeGreaterThan(50);
      expect(highest[style][0], style).toBeLessThanOrEqual(70);
    }
    expect(highest.melee[1]).toBe(0);
    for (const style of ['range', 'magic'] as const) {
      expect(highest[style][1], style).toBeGreaterThan(8);
      expect(highest[style][1], style).toBeLessThanOrEqual(17);
    }
  });

  it('turns a hit in the wrong style on whoever made it, and heals by it', () => {
    const fight = new Fight();
    fight.tickTo(3);
    fight.hit('melee', 60);
    expect(fight.boss.vitals.hp).toBe(1815);
    expect(fight.ownHits()).toEqual([]);
    fight.hit('range', 25);
    expect(fight.boss.vitals.hp).toBe(1840);
    expect(fight.ownHits()).toEqual([25]);
  });

  it('takes a shot by the form he had when it was made', () => {
    const fight = new Fight();
    fight.tickTo(10);
    const launched = fight.now;
    fight.tickTo(11);
    fight.hit('melee', 30, launched);
    expect(fight.boss.vitals.hp).toBe(1845);
    fight.hit('melee', 30);
    expect(fight.boss.vitals.hp).toBe(1875);
    expect(fight.ownHits()).toEqual([30]);
  });

  it('makes everyone stop attacking him as he changes', () => {
    const fight = new Fight();
    const player = fight.engine['worldState'].getPlayerById(PLAYER_ACTOR_ID)!;
    fight.tickTo(4);
    fight.engine.applyAction({ type: 'attackTarget', targetId: VASILIAS_ID });
    fight.tickTo(10);
    expect(player.attackTarget).toBe(VASILIAS_ID);
    fight.tickTo(11);
    expect(player.attackTarget).toBeNull();
  });

  it('ends the run on the first tick of a cycle once he is gone', () => {
    const fight = new Fight();
    fight.tickTo(4);
    fight.boss.vitals.hp = 5;
    fight.hit('melee', 40);
    const died = fight.now;
    expect(fight.engine.getState().encounterOutcome.phase).not.toBe('victory');
    while (fight.found && fight.now < died + 20) fight.tick();
    expect(fight.now - died).toBe(6);
    const over = nextInstanceCycle(fight.now);
    while (fight.now < over) {
      expect(fight.engine.getState().encounterOutcome.phase).toBe('resolving');
      fight.tick();
    }
    expect(fight.engine.getState().encounterOutcome.phase).toBe('victory');
  });
});
