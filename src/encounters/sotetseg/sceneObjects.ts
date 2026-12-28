import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { GROUND_GRAPHIC_TIE_BREAK_DEPTH_BIAS } from '../../render/effects/spotAnimRenderPolicy';
import type { SceneObjectLocData } from '../../render/graphics/SceneObjectRenderer';
import type {
  SceneObjectController,
  SceneObjectFrameContext,
  SceneObjectSpec,
} from '../../render/graphics/sceneObjectTypes';
import { LocModelType } from '../../rs/config/loctype/LocModelType';
import type { Coordinate, SimulationState } from '../../types/simulation';
import { SOTETSEG_ACTIVE_TILE_LOC_ID, SOTETSEG_SEQS } from './constants';
import { toShadowTile } from './maze';
import type { SotetsegMaze } from './snapshot';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** The red tiles the user sees: the whole path as the runner, else the one the runner stands on. */
export function visibleMazeTiles({ runnerId, path, lit }: SotetsegMaze): readonly Coordinate[] {
  if (runnerId === PLAYER_ACTOR_ID) return path.map(toShadowTile);
  return lit === null ? [] : [lit];
}

export class SotetsegSceneObjectController implements SceneObjectController<SimulationState, SceneObjectLocData> {
  consumeEvents(): void {}

  update({ state }: SceneObjectFrameContext<SimulationState>): readonly SceneObjectSpec<SceneObjectLocData>[] {
    if (state.encounter.kind !== 'sotetseg') return [];
    const { maze } = state.encounter.state;
    if (!maze) return [];
    return visibleMazeTiles(maze).map(([localX, localY]) => {
      const id = `sotetseg-tile-${localX}-${localY}-${maze.startedOn}`;
      return {
        id,
        meshId: id,
        materialId: 'osrs-npc',
        modelMatrix: IDENTITY,
        lifecycle: { kind: 'sync' },
        classification: 'groundDecal',
        style: { depthBias: GROUND_GRAPHIC_TIE_BREAK_DEPTH_BIAS },
        data: {
          kind: 'loc',
          locId: SOTETSEG_ACTIVE_TILE_LOC_ID,
          modelType: LocModelType.FLOOR_DECORATION,
          rotation: 0,
          seqId: SOTETSEG_SEQS.activeTile,
          localX,
          localY,
          level: 0,
          animationStartTick: maze.startedOn,
        },
      };
    });
  }
}
