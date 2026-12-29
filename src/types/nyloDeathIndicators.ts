import { nylocasLook } from '../npcs/nylocas/constants';
import type { SceneDisplayEdits } from './sceneDisplayEdits';

/**
 * Nylo Death Indicators, after the plugin-hub plugin of that name (InfernoStats/Nylo-Death-Indicators, BSD-2-Clause, at
 * e81643ce124498cd6926c52dfe0f80bda6284039): a Nylocas is no longer drawn once a hit on its way will kill it
 * (`npcs/nylocas/foreseenDeath.ts`). Presentation only. One that dies unforeseen, to a scythe, goes when it dies, where the
 * plugin leaves that to Entity Hider's "Hide dead NPCs".
 */
export const hidesDoomedNylo: NonNullable<SceneDisplayEdits['hidesNpc']> = (npc) =>
  (!npc.alive || npc.deathForeseen === true) && nylocasLook(npc.npcTypeId) !== undefined;
