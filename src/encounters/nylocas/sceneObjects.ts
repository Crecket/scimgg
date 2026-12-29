import { NYLOCAS_PILLAR_TILES, NYLOCAS_PILLARS, type NylocasPillar } from '../../npcs/nylocas/constants';
import type { SceneObjectLocData } from '../../render/graphics/SceneObjectRenderer';
import type {
  SceneObjectController,
  SceneObjectFrameContext,
  SceneObjectSpec,
} from '../../render/graphics/sceneObjectTypes';
import { LocModelType } from '../../rs/config/loctype/LocModelType';
import type { SimulationState } from '../../types/simulation';
import {
  NYLOCAS_PILLAR_LOCS as LOCS,
  NYLOCAS_KIND,
  NYLOCAS_PILLAR_FALL_SEQ,
  NYLOCAS_PILLAR_FALL_TICKS,
} from './constants';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** Each support's quarter turn in the map square. */
const ROTATION: Readonly<Record<NylocasPillar, number>> = { SW: 0, NW: 1, NE: 2, SE: 3 };

/** The room's four supports, standing, falling or down. The static scene leaves them out. */
export class NylocasSceneObjectController implements SceneObjectController<SimulationState, SceneObjectLocData> {
  consumeEvents(): void {}

  update({
    state,
    currentTick,
  }: SceneObjectFrameContext<SimulationState>): readonly SceneObjectSpec<SceneObjectLocData>[] {
    const { encounter } = state;
    if (encounter.kind !== NYLOCAS_KIND) return [];
    return NYLOCAS_PILLARS.map((key) => {
      const fellOn = encounter.state.pillars?.find((pillar) => pillar.key === key)?.fellOn ?? null;
      const falling = fellOn !== null && currentTick < fellOn + NYLOCAS_PILLAR_FALL_TICKS;
      const locId = fellOn === null ? LOCS.standingLocId : falling ? LOCS.fallingLocId : LOCS.brokenLocId;
      const id = `nylocas-pillar-${key}-${locId}`;
      const [localX, localY] = NYLOCAS_PILLAR_TILES[key];
      return {
        id,
        meshId: id,
        materialId: 'osrs-npc',
        modelMatrix: IDENTITY,
        lifecycle: { kind: 'sync' },
        classification: 'sceneMesh',
        data: {
          kind: 'loc',
          locId,
          modelType: LocModelType.NORMAL,
          rotation: ROTATION[key],
          seqId: falling ? NYLOCAS_PILLAR_FALL_SEQ : -1,
          localX,
          localY,
          ...(falling && fellOn !== null ? { animationStartTick: fellOn } : {}),
        },
      } satisfies SceneObjectSpec<SceneObjectLocData>;
    });
  }
}
