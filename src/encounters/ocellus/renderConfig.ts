import { GROUND_GRAPHIC_TIE_BREAK_DEPTH_BIAS } from '../../render/effects/spotAnimRenderPolicy';
import type { AuthoredEncounterRenderConfig } from '../../render/scene/encounterRenderConfig';
import { OCELLUS_ROOM } from './arena';
import {
  OCELLUS_BOMB_NPC_IDS,
  OCELLUS_CLIPS,
  OCELLUS_MAP_LEVEL,
  OCELLUS_NPC_IDS,
  OCELLUS_SPOT_ANIM_IDS,
} from './constants';
import { OCELLUS_FLOOR_LOC_IDS } from './floorObjects';
import { OcellusSceneObjectController } from './sceneObjects';

const depthBias = GROUND_GRAPHIC_TIE_BREAK_DEPTH_BIAS;
const body = {
  attackClips: { ...OCELLUS_CLIPS },
  deathSeqId: 14872,
  bossDeathAnimationEnabled: true,
  holdDeathUntilRemoved: true,
  depthBias,
};

export const OCELLUS_RENDER_CONFIG: AuthoredEncounterRenderConfig = {
  locRender: {
    bounds: { minX: OCELLUS_ROOM.minX, maxX: OCELLUS_ROOM.maxX, minY: OCELLUS_ROOM.minY, maxY: OCELLUS_ROOM.maxY },
    marginTiles: 10,
    levels: [OCELLUS_MAP_LEVEL],
    excludedLocIds: OCELLUS_FLOOR_LOC_IDS,
  },
  createSceneObjectController: () => new OcellusSceneObjectController(),
  spotAnimIds: OCELLUS_SPOT_ANIM_IDS,
  preloadNpcTypes: [
    { npcTypeId: OCELLUS_NPC_IDS.p1, idleSeqId: 14804, walkSeqId: 14805, ...body },
    { npcTypeId: OCELLUS_NPC_IDS.p2, idleSeqId: 14839, walkSeqId: -1, ...body },
    { npcTypeId: OCELLUS_NPC_IDS.p3, idleSeqId: 14840, walkSeqId: 14849, ...body },
    { npcTypeId: OCELLUS_NPC_IDS.blade, walkSeqId: -1, depthBias },
    { npcTypeId: OCELLUS_BOMB_NPC_IDS.rift, idleSeqId: 14895, spawnSeqId: 14896, deathSeqId: 14898, depthBias },
    { npcTypeId: OCELLUS_BOMB_NPC_IDS.siphon, idleSeqId: 14899, spawnSeqId: 14900, deathSeqId: 14902, depthBias },
    { npcTypeId: OCELLUS_BOMB_NPC_IDS.augmenter, idleSeqId: 14903, spawnSeqId: 14904, deathSeqId: 14906, depthBias },
  ],
};
