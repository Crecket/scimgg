import {
  NYLOCAS_DEATH_SPOTANIMS,
  NYLOCAS_PROJECTILES,
  NYLOCAS_SEQS,
  NYLOCAS_STYLES,
  nylocasNpcId,
} from '../../npcs/nylocas/constants';
import { NYLOCAS_PILLAR_NPC_ID } from '../../npcs/nylocas/pillars';
import {
  VASILIAS_ARRIVE_SEQ,
  VASILIAS_ARRIVING_NPC_ID,
  VASILIAS_NPC_IDS,
  VASILIAS_SEQS,
} from '../../npcs/nylocas/vasilias';
import type { AuthoredEncounterRenderConfig } from '../../render/scene/encounterRenderConfig';
import {
  NYLOCAS_MAP_LEVEL,
  NYLOCAS_PILLAR_FALL_SEQ,
  NYLOCAS_PILLAR_LOCS,
  NYLOCAS_ROCKFALL_SPOTANIM,
  NYLOCAS_ROOM,
} from './constants';
import { NylocasSceneObjectController } from './sceneObjects';

const bossForm = (npcTypeId: number, style: keyof typeof VASILIAS_SEQS) => ({
  npcTypeId,
  idleSeqId: VASILIAS_SEQS[style].idle,
  attackClips: { attack: VASILIAS_SEQS[style].attack, arrive: VASILIAS_ARRIVE_SEQ },
  deathSeqId: VASILIAS_SEQS[style].death,
  bossDeathAnimationEnabled: true,
  holdDeathUntilRemoved: true,
});

export const NYLOCAS_RENDER_CONFIG: AuthoredEncounterRenderConfig = {
  // The floor's pieces are on level 0, the pillars and barrier on the level players stand on.
  locRender: {
    bounds: { ...NYLOCAS_ROOM },
    marginTiles: 8,
    levels: [0, NYLOCAS_MAP_LEVEL],
    excludedLocIds: [NYLOCAS_PILLAR_LOCS.standingLocId],
  },
  createSceneObjectController: () => new NylocasSceneObjectController(),
  locFrameSoundSeqIds: [NYLOCAS_PILLAR_FALL_SEQ],
  spotAnimIds: [
    ...Object.values(NYLOCAS_PROJECTILES).flatMap((byStyle) => Object.values(byStyle).map((cue) => cue.spotAnimId)),
    ...Object.values(NYLOCAS_DEATH_SPOTANIMS).flatMap(({ killed, burst }) => [killed, burst]),
    NYLOCAS_ROCKFALL_SPOTANIM,
  ],
  preloadNpcTypes: [
    { npcTypeId: NYLOCAS_PILLAR_NPC_ID },
    ...[VASILIAS_ARRIVING_NPC_ID, VASILIAS_NPC_IDS.melee].map((npcTypeId) => bossForm(npcTypeId, 'melee')),
    bossForm(VASILIAS_NPC_IDS.magic, 'magic'),
    bossForm(VASILIAS_NPC_IDS.range, 'range'),
    ...NYLOCAS_STYLES.flatMap((style) =>
      [false, true].flatMap((big) =>
        [false, true].map((aggressive) => ({
          npcTypeId: nylocasNpcId(style, big, aggressive),
          idleSeqId: NYLOCAS_SEQS[style].idle,
          attackClips: { attack: NYLOCAS_SEQS[style].attack, burst: NYLOCAS_SEQS[style].explode },
          // A small one goes in a graphic on its tile, with no animation of its own.
          ...(big ? { deathSeqId: NYLOCAS_SEQS[style].death } : {}),
          holdDeathUntilRemoved: true,
        })),
      ),
    ),
  ],
};
