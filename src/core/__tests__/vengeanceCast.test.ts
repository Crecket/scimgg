import { describe, expect, it } from 'vitest';
import { selectInfoboxes } from '../../components/InfoBox/selectInfoboxes';
import { RUNE } from '../../data/spellRunes';
import { YamaEncounter } from '../../encounters/yamaP3/YamaEncounter';
import { createEmptyCombatSupplies } from '../../types/encounterLoadout';
import { createEmptyInventory } from '../../types/inventory';
import type { SpellbookType } from '../../types/spellbook';
import type { EnvironmentalDamage } from '../encounters/types';
import { SimulationEngine } from '../SimulationEngine';
import type { WorldState } from '../WorldState';

const START: [number, number] = [10, 10];
const VENGEANCE_RUNES = [RUNE.earth, RUNE.astral, RUNE.death];

function boot({ spellbook = 'lunar' as SpellbookType, runes = VENGEANCE_RUNES } = {}) {
  const engine = new SimulationEngine({ encounter: new YamaEncounter(undefined, 7), startPos: START });
  const inventory = createEmptyInventory();
  runes.forEach((id, index) => {
    inventory[index] = { id, quantity: 100 };
  });
  engine.setInventory(inventory);
  engine.setCombatSupplies({ ...createEmptyCombatSupplies(), spellbook });
  const player = (Reflect.get(engine, 'worldState') as WorldState).getPlayer();
  if (!player) throw new Error('No player');
  const timers = () => player.combatTimers;
  return { engine, player, timers };
}

// https://oldschool.runescape.wiki/w/Vengeance
describe('casting Vengeance', () => {
  it('goes up for a 50-tick cooldown and shows its cast', () => {
    const { engine, timers } = boot();
    engine.applyAction({ type: 'castVengeance' });
    expect(timers()).toMatchObject({ vengeanceActive: true, vengeanceCooldownTicks: 50 });
    const events = (Reflect.get(engine, 'tickEvents') as { flush(): Array<Record<string, unknown>> }).flush();
    expect(events.filter((event) => event.type === 'spell_self_cast')).toEqual([
      expect.objectContaining({ animationId: 8316, spotAnimId: 725 }),
    ]);
  });

  it('refuses a recast until the cooldown ends, even once spent', () => {
    const { engine, player, timers } = boot();
    engine.applyAction({ type: 'castVengeance' });
    player.combatTimers = { ...player.combatTimers, vengeanceActive: false, vengeanceCooldownTicks: 1 };
    engine.applyAction({ type: 'castVengeance' });
    expect(timers().vengeanceActive).toBe(false);
    player.combatTimers = { ...player.combatTimers, vengeanceCooldownTicks: 0 };
    engine.applyAction({ type: 'castVengeance' });
    expect(timers().vengeanceActive).toBe(true);
  });

  it.each<[string, Parameters<typeof boot>[0]]>([
    ['off the Lunar book', { spellbook: 'arceuus' }],
    ['without astral runes', { runes: [RUNE.earth, RUNE.death] }],
  ])('refuses the cast %s', (_name, options) => {
    const { engine, timers } = boot(options);
    engine.applyAction({ type: 'castVengeance' });
    expect(timers()).toMatchObject({ vengeanceActive: false, vengeanceCooldownTicks: 0 });
  });

  it('needs 94 Magic, boosts counted', () => {
    const { engine, player, timers } = boot();
    player.stats = { ...player.stats, magic: { current: 93, max: 99 } };
    engine.applyAction({ type: 'castVengeance' });
    expect(timers().vengeanceActive).toBe(false);
    player.stats = { ...player.stats, magic: { current: 94, max: 90 } };
    engine.applyAction({ type: 'castVengeance' });
    expect(timers().vengeanceActive).toBe(true);
  });

  it('shows the live cast and the cooldown as separate boxes', () => {
    const { engine, player } = boot();
    const ids = () =>
      selectInfoboxes(engine.getState())
        .map((box) => box.id)
        .filter((id) => id.startsWith('vengeance'));
    expect(ids()).toEqual([]);
    engine.applyAction({ type: 'castVengeance' });
    expect(ids()).toEqual(['vengeance', 'vengeance-cooldown']);
    player.combatTimers = { ...player.combatTimers, vengeanceCooldownTicks: 0 };
    expect(ids()).toEqual(['vengeance']);
  });
});

// A fire across Yama's floor neither triggers Vengeance nor hits Yama (the maintainer's account of the game).
describe('hits Vengeance can return', () => {
  function takeDamage(dealtById?: string) {
    const { engine, timers } = boot();
    engine.applyAction({ type: 'castVengeance' });
    const world = Reflect.get(engine, 'worldState') as WorldState;
    const before = world.pendingHits.length;
    (Reflect.get(engine, 'applyEnvironmentalDamage') as (damage: EnvironmentalDamage, tick: number) => void).call(
      engine,
      { baseDamage: 20, attackType: 'typeless', source: 'Waves', ...(dealtById === undefined ? {} : { dealtById }) },
      world.tick,
    );
    return { active: timers().vengeanceActive, reflected: world.pendingHits.slice(before) };
  }

  it('ignores a hazard, which no NPC dealt, and stays up', () => {
    expect(takeDamage()).toEqual({ active: true, reflected: [] });
  });

  it('returns environmental damage that names the NPC that dealt it', () => {
    const { active, reflected } = takeDamage('yama');
    expect(active).toBe(false);
    expect(reflected).toEqual([expect.objectContaining({ targetId: 'yama', rolledDamage: 15 })]);
  });
});
