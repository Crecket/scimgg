import type { AuthoredEncounterRenderConfig } from '../../render/scene/encounterRenderConfig';
import {
  SOTETSEG_NPC_ID,
  SOTETSEG_ROOM,
  SOTETSEG_SEQS,
  SOTETSEG_SHADOW_ROOM,
  SOTETSEG_SPOTS,
  SOTETSEG_TORNADO_NPC_ID,
} from './constants';
import { SotetsegSceneObjectController } from './sceneObjects';

export const SOTETSEG_SPOT_ANIM_IDS: readonly number[] = Object.values(SOTETSEG_SPOTS);

export const SOTETSEG_RENDER_CONFIG: AuthoredEncounterRenderConfig = {
  locRender: { bounds: { ...SOTETSEG_ROOM, maxX: SOTETSEG_SHADOW_ROOM.maxX }, marginTiles: 8, levels: [0] },
  createSceneObjectController: () => new SotetsegSceneObjectController(),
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
