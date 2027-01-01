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
import {
  NYLOCAS_BARRIER,
  NYLOCAS_BARRIER_KEY,
  NYLOCAS_CORRIDOR,
  NYLOCAS_ENTRY_Y,
  NYLOCAS_PLAYER_START,
} from '../constants';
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
  it('opens with everyone at the barrier', () => {
    const starts = Array.from({ length: NYLOCAS_MAX_PARTNERS }, (_, index) => nylocasPartnerStart(index + 1));
    for (const tile of starts) expect(NYLOCAS_BARRIER.approachTiles).toContainEqual(tile);
    const room = new Room(NYLOCAS_MAX_PARTNERS);
    room.tick();
    expect(room.engine.getState().partners?.map(({ position }) => String(position))).toEqual(starts.map(String));
  });

  it('takes everyone at the barrier in on the tick the user goes in', () => {
    const room = new Room(NYLOCAS_MAX_PARTNERS);
    room.tick(4);
    room.enter();
    const { playerPosition, partners, currentTick } = room.engine.getState();
    expect([playerPosition, ...partners!.map(({ position }) => position)].map(([, y]) => y)).toEqual(
      Array.from({ length: NYLOCAS_MAX_PARTNERS + 1 }, () => NYLOCAS_ENTRY_Y),
    );
    expect(room.state.startTick).toBe(currentTick);
  });

  it('takes them along as well when the user has to walk up first', () => {
    const room = new Room(2);
    room.place(PLAYER_ACTOR_ID, [31, 35]);
    room.engine.applyAction({ type: 'locInteraction', key: NYLOCAS_BARRIER_KEY });
    const rows = () => {
      const { playerPosition, partners } = room.engine.getState();
      return [playerPosition, ...partners!.map(({ position }) => position)].map(([, y]) => y);
    };
    for (let i = 0; i < 8 && room.state.startTick === null; i++) {
      expect(rows().slice(1)).toEqual([NYLOCAS_CORRIDOR.minY, NYLOCAS_CORRIDOR.minY]);
      room.tick();
    }
    expect(rows()).toEqual([NYLOCAS_ENTRY_Y, NYLOCAS_ENTRY_Y, NYLOCAS_ENTRY_Y]);
  });

  it('starts once, and lets one who was not at the barrier follow', () => {
    const room = new Room(1);
    room.tick(4);
    room.place('partner:1', [32, 33]);
    room.enter();
    const { startTick } = room.state;
    expect(room.engine.getState().partners?.[0].position[1]).toBe(33);
    room.tell('partner:1', BARRIER);
    room.tick(4);
    expect(room.engine.getState().partners?.[0].position[1]).toBeLessThan(NYLOCAS_CORRIDOR.minY);
    expect(room.state.startTick).toBe(startTick);
  });

  it('sends an aggressive one only at players inside', () => {
    const room = new Room(4);
    room.tick(4);
    for (let slot = 1; slot <= 4; slot++) room.place(`partner:${slot}`, [32, 33]);
    room.enter();
    const aggressive = room.firstNylocas(true);
    for (let i = 0; i < 20 && aggressive.combat.targetId === null; i++) room.tick();
    expect(aggressive.combat.targetId).toBe(PLAYER_ACTOR_ID);
  });

  it('has an aggressive one pick any player anew every tick', () => {
    const room = new Room(3);
    room.tick(4);
    room.enter();
    const aggressive = room.firstNylocas(true);
    while (aggressive.combat.targetId === null) room.tick();
    const picked: (string | null)[] = [];
    for (let i = 0; i < 24; i++) {
      picked.push(aggressive.combat.targetId);
      room.tick();
    }
    expect(new Set(picked).size).toBe(4);
    const kept = picked.filter((id, i) => i > 0 && id === picked[i - 1]).length;
    expect(kept).toBeLessThan(12);
  });

  it.each([
    [1, 340],
    [2, 290],
    [3, 290],
    [4, 190],
    [5, 140],
  ])('gives the supports of a party of %i %i hitpoints', (players, hp) => {
    const room = new Room(players - 1);
    const encounter = room.engine['encounter'] as NylocasEncounter;
    encounter.configureRunStart({}, { world: room.world } as Parameters<NylocasEncounter['configureRunStart']>[1]);
    room.tick(4);
    room.enter();
    const supports = room.world.getAllNpcs().filter(({ archetypeId }) => archetypeId === 'Support');
    expect(supports.map(({ vitals }) => vitals)).toEqual(Array(4).fill({ hp, maxHp: hp }));
  });

  it('leaves an aggressive one the living when a player dies', () => {
    const room = new Room(1, 1);
    room.tick(4);
    room.enter();
    const aggressive = room.firstNylocas(true);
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
    // Left outside, out of reach.
    for (const id of ['partner:1', 'partner:2']) room.place(id, [32, 33]);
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
