import type { SceneObjectLocData } from '../../render/graphics/SceneObjectRenderer';
import type {
  SceneObjectController,
  SceneObjectFrameContext,
  SceneObjectSpec,
} from '../../render/graphics/sceneObjectTypes';
import { LocModelType } from '../../rs/config/loctype/LocModelType';
import type { SimulationState } from '../../types/simulation';
import { OCELLUS_MAP_LEVEL } from './constants';
import type { OcellusObject } from './snapshot';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

const keyOf = ({ locId, tile, rotation, shape, startTick }: OcellusObject): string =>
  `ocellus-${locId}-${tile[0]}-${tile[1]}-${rotation}-${shape}-${startTick ?? ''}`;

/** The floor, portals and rubble, from the recorded snapshot alone so a replay seek is exact. */
export class OcellusSceneObjectController implements SceneObjectController<SimulationState, SceneObjectLocData> {
  private readonly drawn = new Map<string, SceneObjectSpec<SceneObjectLocData>>();

  consumeEvents(): void {}

  update({ state }: SceneObjectFrameContext<SimulationState>): readonly SceneObjectSpec<SceneObjectLocData>[] {
    if (state.encounter.kind !== 'ocellus') return [];
    return state.encounter.visuals.objects.map((object) => {
      const key = keyOf(object);
      let spec = this.drawn.get(key);
      if (!spec) {
        spec = objectSpec(key, object);
        this.drawn.set(key, spec);
      }
      return spec;
    });
  }
}

function objectSpec(id: string, object: OcellusObject): SceneObjectSpec<SceneObjectLocData> {
  const { locId, tile, rotation, shape, seqId = -1, startTick } = object;
  return {
    id,
    meshId: id,
    materialId: 'osrs-npc',
    modelMatrix: IDENTITY,
    lifecycle: { kind: 'sync' },
    classification: shape === LocModelType.FLOOR_DECORATION ? 'groundDecal' : 'sceneMesh',
    data: {
      kind: 'loc',
      locId,
      modelType: shape,
      rotation,
      seqId,
      localX: tile[0],
      localY: tile[1],
      level: OCELLUS_MAP_LEVEL,
      ...(startTick === undefined ? {} : { animationStartTick: startTick }),
    },
  };
}
