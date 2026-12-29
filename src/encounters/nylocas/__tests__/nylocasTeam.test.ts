import { describe, expect, it } from 'vitest';
import type { NpcActor } from '../../../core/actors/NpcActor';
import type { ActorId } from '../../../core/actors/types';
import { isCoreEvent } from '../../../core/events/types';
import type { PlayerInput } from '../../../core/playerInput';
import type { PartnerSetup } from '../../../core/players/partnerSetup';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { SimulationEngine } from '../../../core/SimulationEngine';
import { NYLOCAS_BURST_AGE } from '../../../npcs/nylocas/constants';
import { nylocasDefinition } from '../../../npcs/nylocas/nylocas';
import { createEmptyCombatSupplies } from '../../../types/encounterLoadout';
import { createEmptyInventory } from '../../../types/inventory';
import { createDefaultStats } from '../../../types/playerState';
import type { Coordinate } from '../../../types/simulation';
import { NYLOCAS_BARRIER_KEY, NYLOCAS_CORRIDOR, NYLOCAS_PLAYER_START } from '../constants';
import { NylocasEncounter } from '../NylocasEncounter';
import { NYLOCAS_MAX_PARTNERS, nylocasPartnerStart } from '../players';
import type { NylocasPublicState } from '../snapshot';

/** The room with a party in it. The partners do nothing but what a test tells them. */
class Room {
  readonly engine: SimulationEngine;
  private readonly orders = new Map<ActorId, PlayerInput[]>();

  constructor(partners: number, hitpoints = 99) {
    this.engine = new SimulationEngine({
      encounter: new NylocasEncounter(3),
      enableIntro: false,
      partners: Array.from({ length: partners }, (_, index) => this.partner(index + 1, hitpoints)),
    });
    this.engine.reset([...NYLOCAS_PLAYER_START]);
    this.engine.setMechanicsConfig({ infiniteHealth: true });
  }

  private partner(slot: number, hitpoints: number): PartnerSetup {
    const id = `partner:${slot}`;
    return {
      ...{ slot, roleId: 'told', label: id, params: {}, options: {} },
      loadout: { equipment: {}, inventory: createEmptyInventory(), supplies: createEmptyCombatSupplies() },
      stats: { ...createDefaultStats(), hitpoints: { current: hitpoints, max: hitpoints } },
      startTile: () => nylocasPartnerStart(slot),
      createController: () => ({
        observe: () => {},
        decide: () => {
          const orders = this.orders.get(id) ?? [];
          this.orders.delete(id);
          return orders;
        },
      }),
    };
  }

  get world() {
    return this.engine['worldState'];
  }

  get state(): NylocasPublicState {
    const { encounter } = this.engine.getState();
    if (encounter.kind !== 'nylocas') throw new Error('expected the Nylocas room');
    return encounter.state;
  }

  tell(id: ActorId, ...inputs: PlayerInput[]): void {
    this.orders.set(id, inputs);
  }

  tick(count = 1): void {
    for (let i = 0; i < count; i++) this.engine.advanceTick(this.engine.getState().playerPosition);
  }

  enter(): void {
    this.engine.applyAction({ type: 'locInteraction', key: NYLOCAS_BARRIER_KEY });
    this.tick();
  }

  /** One of wave 1 to do with as a test likes. */
  firstNylocas(aggressive: boolean): NpcActor {
    while (this.state.wave === 0) this.tick();
    const found = this.world
      .getAllNpcs()
      .find(
        (npc) => (nylocasDefinition.getState(npc)?.pillar === null) === aggressive && nylocasDefinition.isActor(npc),
      );
    if (!found) throw new Error('none in wave 1');
    return found;
  }

  place(id: ActorId, tile: Coordinate): void {
    const player = this.world.getPlayerById(id);
    if (!player) throw new Error(`${id} is not in the room`);
    player.position = [...tile];
  }

  hurtBy(source: string): ActorId[] {
    return this.engine
      .getState()
      .damageHistory.filter((hit) => hit.source === source)
      .map(({ targetId }) => targetId);
  }
}

const BARRIER: PlayerInput = { kind: 'action', action: { type: 'locInteraction', key: NYLOCAS_BARRIER_KEY } };

describe('the Nylocas room with a party', () => {
  it('opens with everyone outside, on a tile of their own', () => {
    const starts = Array.from({ length: NYLOCAS_MAX_PARTNERS }, (_, index) => nylocasPartnerStart(index + 1));
    const all = [NYLOCAS_PLAYER_START, ...starts].map(String);
    expect(new Set(all).size).toBe(NYLOCAS_MAX_PARTNERS + 1);
    for (const [x, y] of starts) {
      expect(y).toBeGreaterThanOrEqual(NYLOCAS_CORRIDOR.minY);
      expect(y).toBeLessThanOrEqual(NYLOCAS_CORRIDOR.maxY);
      expect(x).toBeGreaterThanOrEqual(NYLOCAS_CORRIDOR.minX);
      expect(x).toBeLessThanOrEqual(NYLOCAS_CORRIDOR.maxX);
    }
    const room = new Room(NYLOCAS_MAX_PARTNERS);
    room.tick();
    expect(room.engine.getState().partners?.map(({ position }) => String(position))).toEqual(starts.map(String));
  });

  it('starts once, with whoever goes in first, and lets the others follow', () => {
    const room = new Room(1);
    room.tick(4);
    room.enter();
    const { startTick } = room.state;
    room.tell('partner:1', BARRIER);
    room.tick(4);
    expect(room.engine.getState().partners?.[0].position[1]).toBeLessThan(NYLOCAS_CORRIDOR.minY);
    expect(room.state.startTick).toBe(startTick);
  });

  it('sends an aggressive one only at players inside', () => {
    const room = new Room(4);
    room.tick(4);
    room.enter();
    const aggressive = room.firstNylocas(true);
    for (let i = 0; i < 20 && aggressive.combat.targetId === null; i++) room.tick();
    expect(aggressive.combat.targetId).toBe(PLAYER_ACTOR_ID);
  });

  it('turns an aggressive one on someone else when its target dies', () => {
    const room = new Room(1, 1);
    room.tick(4);
    room.enter();
    room.tell('partner:1', BARRIER);
    const aggressive = room.firstNylocas(true);
    aggressive.combat.targetId = 'partner:1';
    for (let i = 0; i < 40 && room.world.getPlayerById('partner:1')?.alive; i++) {
      room.place('partner:1', [aggressive.position[0] + 1, aggressive.position[1]]);
      room.tick();
    }
    expect(room.engine.getState().partners?.[0].alive).toBe(false);
    room.tick(2);
    expect(aggressive.combat.targetId).toBe(PLAYER_ACTOR_ID);
    expect(room.engine.getState().encounterOutcome.phase).toBe('active');
  });

  it('ends when the user dies, whoever is left', () => {
    const room = new Room(2);
    room.engine.setMechanicsConfig({ infiniteHealth: false });
    room.tick(4);
    room.enter();
    const aggressive = room.firstNylocas(true);
    const user = room.world.getPlayerById(PLAYER_ACTOR_ID)!;
    user.vitals.hp = 1;
    for (let i = 0; i < 60 && user.alive; i++) {
      room.place(PLAYER_ACTOR_ID, [aggressive.position[0] + 1, aggressive.position[1]]);
      room.tick();
    }
    expect(user.alive).toBe(false);
    expect(room.engine.getState().partners?.every(({ alive }) => alive)).toBe(true);
    expect(room.engine.getState().encounterOutcome.phase).not.toBe('victory');
  });

  it('bursts on everyone in reach and on nobody else', () => {
    const room = new Room(3);
    room.tick(4);
    room.enter();
    const nylo = room.firstNylocas(false);
    for (const other of room.world.getAllNpcs()) if (other.id !== nylo.id) other.spawnTick = 10_000;
    while (room.engine.currentTick < nylo.spawnTick! + NYLOCAS_BURST_AGE - 1) room.tick();
    const [x, y] = nylo.position;
    // The user and the first two partners two tiles away or nearer, the third three.
    const inward = x < 31 ? 1 : -1;
    room.place(PLAYER_ACTOR_ID, [x + inward, y]);
    room.place('partner:1', [x + 2 * inward, y]);
    room.place('partner:2', [x + 2 * inward, y + 1]);
    room.place('partner:3', [x + 3 * inward, y]);
    room.tick();
    expect([...new Set(room.hurtBy('Nylocas explosion'))].sort()).toEqual(['partner:1', 'partner:2', PLAYER_ACTOR_ID]);
  });
});

it("shows the instance timer over the user's character alone", () => {
  const room = new Room(2);
  room.tick();
  const over = room.engine
    .getLastTickEvents()
    .flatMap((event) => (isCoreEvent(event, 'overhead_text') ? [event.anchor] : []));
  expect(over).toEqual([{ kind: 'actor', actorId: PLAYER_ACTOR_ID }]);
});
