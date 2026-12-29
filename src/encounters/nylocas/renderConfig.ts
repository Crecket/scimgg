import { NYLOCAS_SEQS, NYLOCAS_STYLES, nylocasNpcId } from '../../npcs/nylocas/constants';
import type { AuthoredEncounterRenderConfig } from '../../render/scene/encounterRenderConfig';
import { NYLOCAS_MAP_LEVEL, NYLOCAS_ROOM } from './constants';

export const NYLOCAS_RENDER_CONFIG: AuthoredEncounterRenderConfig = {
  // The floor's pieces are on level 0, the pillars and barrier on the level players stand on.
  locRender: { bounds: { ...NYLOCAS_ROOM }, marginTiles: 8, levels: [0, NYLOCAS_MAP_LEVEL] },
  preloadNpcTypes: NYLOCAS_STYLES.flatMap((style) =>
    [false, true].flatMap((big) =>
      [false, true].map((aggressive) => ({
        npcTypeId: nylocasNpcId(style, big, aggressive),
        idleSeqId: NYLOCAS_SEQS[style].idle,
        attackClips: { attack: NYLOCAS_SEQS[style].attack, burst: NYLOCAS_SEQS[style].explode },
        deathSeqId: NYLOCAS_SEQS[style].death,
        holdDeathUntilRemoved: true,
      })),
    ),
  ),
};
