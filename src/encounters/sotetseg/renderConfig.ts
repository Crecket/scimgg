import { SIMULATION_START_TICK } from '../../core/constants';
import type { AuthoredEncounterRenderConfig, PlayerCounter } from '../../render/scene/encounterRenderConfig';
import type { SimulationState } from '../../types/simulation';
import {
  SOTETSEG_NPC_ID,
  SOTETSEG_ROOM,
  SOTETSEG_ROOM_CYCLE,
  SOTETSEG_SEQS,
  SOTETSEG_SHADOW_ROOM,
  SOTETSEG_SPOTS,
  SOTETSEG_TORNADO_NPC_ID,
} from './constants';
import { SotetsegSceneObjectController } from './sceneObjects';
import { sotetsegRoomTick } from './snapshot';

export const SOTETSEG_SPOT_ANIM_IDS: readonly number[] = Object.values(SOTETSEG_SPOTS);

/**
 * The room's clock beside the user, green on the tick before the room looks, the colours of the ToB QoL plugin
 * (damencs/tob-qol at 1dcf3174, BSD-2-Clause, `RoomSceneOverlay.java`).
 */
export function sotetsegInstanceTimer({ encounter, currentTick }: SimulationState): PlayerCounter | null {
  // The countdown to the fight is drawn there until it starts.
  if (encounter.kind !== 'sotetseg' || currentTick === SIMULATION_START_TICK) return null;
  const tick = sotetsegRoomTick(currentTick, encounter.state.roomOffset);
  return { text: String(tick), color: tick === SOTETSEG_ROOM_CYCLE - 1 ? '#00ff00' : '#ff0000' };
}

export const SOTETSEG_RENDER_CONFIG: AuthoredEncounterRenderConfig = {
  locRender: { bounds: { ...SOTETSEG_ROOM, maxX: SOTETSEG_SHADOW_ROOM.maxX }, marginTiles: 8, levels: [0] },
  createSceneObjectController: () => new SotetsegSceneObjectController(),
  playerCounter: sotetsegInstanceTimer,
  spotAnimIds: SOTETSEG_SPOT_ANIM_IDS,
  preloadNpcTypes: [
    {
      npcTypeId: SOTETSEG_NPC_ID,
      idleSeqId: SOTETSEG_SEQS.idle,
      attackClips: { melee: SOTETSEG_SEQS.melee, magic: SOTETSEG_SEQS.magic },
      deathSeqId: SOTETSEG_SEQS.death,
      bossDeathAnimationEnabled: true,
      holdDeathUntilRemoved: true,
    },
    { npcTypeId: SOTETSEG_TORNADO_NPC_ID, idleSeqId: SOTETSEG_SEQS.tornado },
  ],
};
