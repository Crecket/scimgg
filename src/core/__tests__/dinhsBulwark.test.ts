import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScriptedEncounter, type ScriptedTick, scriptedNpc } from '../../test/helpers/scriptedEncounter';
import { createEmptyInventory } from '../../types/inventory';
import type { Coordinate } from '../../types/simulation';
import {
  clearResolvedArenaConfigs,
  getArenaAllowUnboundedFallback,
  getArenaConfig,
  setArenaConfig,
} from '../constants';
import { isCoreEvent } from '../events/types';
import { PLAYER_ACTOR_ID } from '../players/playerIds';
import { VENOM_THRESHOLD } from '../poison';
import { type EngineAction, SimulationEngine } from '../SimulationEngine';

const BULWARK = 21015;
const WHIP = 4151;
const PUMMEL = 0;
const BLOCK = 1;
const START: Coordinate = [32, 20];

const style = (index: number): EngineAction => ({ type: 'attackStyleChange', index });
const attackBoss: EngineAction = { type: 'attackTarget', targetId: 'boss' };

/** A scripted fight with the bulwark worn, a whip in the first slot and the boss beside the player. */
function fight(
  actions: Readonly<Record<number, readonly EngineAction[]>>,
  ticks: Readonly<Record<number, ScriptedTick>> = {},
) {
  const inventory = createEmptyInventory();
  inventory[0] = { id: WHIP };
  const engine = new SimulationEngine({
    encounter: new ScriptedEncounter({
      npcs: [scriptedNpc({ id: 'boss', position: [START[0], START[1] + 1] })],
      ticks,
    }),
    startPos: START,
    initialInventory: inventory,
    combatSeed: 7,
  });
  engine.setEquipment({ weapon: BULWARK });
  const attackTicks: number[] = [];
  const to = (tick: number): void => {
    while (engine.currentTick < tick) {
      const next = engine.currentTick + 1;
      for (const action of actions[next] ?? []) engine.applyAction(action);
      engine.advanceTick(engine.playerPosition);
      for (const event of engine.getLastTickEvents()) {
        if (isCoreEvent(event, 'attack_started') && event.sourceId === PLAYER_ACTOR_ID) attackTicks.push(next);
      }
    }
  };
  return { engine, attackTicks, to };
}

describe("Dinh's bulwark in the engine", () => {
  const arena = { config: getArenaConfig(), unbounded: getArenaAllowUnboundedFallback() };
  beforeEach(() => clearResolvedArenaConfigs());
  afterEach(() => {
    clearResolvedArenaConfigs();
    setArenaConfig(arena.config, arena.unbounded);
  });

  it('never attacks on Block, and is rated as dealing nothing', () => {
    const { engine, attackTicks, to } = fight({ 1: [style(BLOCK), attackBoss] });
    to(20);
    expect(attackTicks).toEqual([]);
    expect(engine.getAdjustedTheoreticalDps()).toBeNull();
  });

  it('holds back the attack for 8 ticks after Block changes to Pummel', () => {
    const { attackTicks, to } = fight({ 1: [style(BLOCK)], 4: [style(PUMMEL), attackBoss] });
    to(13);
    expect(attackTicks[0]).toBe(12);
  });

  it('keeps that delay on another weapon', () => {
    const { attackTicks, to } = fight({
      1: [style(BLOCK)],
      4: [style(PUMMEL), { type: 'equipFromInventory', inventoryIndex: 0, itemId: WHIP, slot: 'weapon' }, attackBoss],
    });
    to(13);
    expect(attackTicks[0]).toBe(12);
  });

  it('reduces an NPC hit and a hazard from the 8th tick on Block', () => {
    const blow: ScriptedTick = {
      hazards: () => [{ baseDamage: 10, attackType: 'typeless', source: 'Hazard' }],
      npcAttacks: () => [
        {
          attackerId: 'boss',
          targetId: PLAYER_ACTOR_ID,
          style: 'magic',
          attackKind: 'magic_fire',
          rolledDamage: 20,
          accuracySucceeded: true,
          impactDelayTicks: 0,
          sourceDeathPolicy: 'persist',
        },
      ],
    };
    const { engine, to } = fight({ 1: [style(BLOCK)] }, { 8: blow, 9: blow });
    to(7);
    const start = engine.getState().playerHP;
    to(8);
    expect(start - engine.getState().playerHP).toBe(30);
    to(9);
    expect(start - engine.getState().playerHP).toBe(54);
  });

  it.each([
    { name: 'poison', severity: 20 },
    { name: 'venom', severity: VENOM_THRESHOLD },
  ])('leaves $name damage alone on Block', ({ severity }) => {
    const lost = (styleIndex: number): number => {
      const hazard: ScriptedTick = {
        hazards: () => [{ baseDamage: 1, attackType: 'typeless', source: 'Hazard', applyPoison: severity }],
      };
      const { engine, to } = fight({ 1: [style(styleIndex)] }, { 2: hazard });
      to(2);
      const start = engine.getState().playerHP;
      to(35);
      return start - engine.getState().playerHP;
    };
    expect(lost(PUMMEL)).toBeGreaterThan(0);
    expect(lost(BLOCK)).toBe(lost(PUMMEL));
  });
});
