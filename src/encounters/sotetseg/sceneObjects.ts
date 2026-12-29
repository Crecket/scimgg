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
import {
  SOTETSEG_ACTIVE_TILE_LOC_ID,
  SOTETSEG_IDLE_TILE_LOC_ID,
  SOTETSEG_MAZE_TILE_LOC_ID,
  SOTETSEG_SEQS,
  SOTETSEG_WRONG_TILE_LOC_ID,
} from './constants';
import { MAZE, toShadowTile } from './maze';
import type { SotetsegMaze } from './snapshot';

const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

/** The red tiles the user sees: the whole path as the runner, else the one the runner stands on. */
export function visibleMazeTiles({ runnerId, path, lit }: SotetsegMaze): readonly Coordinate[] {
  if (runnerId === PLAYER_ACTOR_ID) return path.map(toShadowTile);
  return lit === null ? [] : [lit];
}

/** The arena's maze tiles, which only the server places. The Shadow Realm's are on the map. */
const ARENA_TILES: readonly Coordinate[] = Array.from({ length: MAZE.columns * MAZE.rows }, (_, i) => [
  MAZE.minX + (i % MAZE.columns),
  MAZE.minY + Math.floor(i / MAZE.columns),
]);

function tileSpec(
  locId: number,
  [localX, localY]: Coordinate,
  startedOn?: number,
): SceneObjectSpec<SceneObjectLocData> {
  const id = `sotetseg-tile-${locId}-${localX}-${localY}${startedOn === undefined ? '' : `-${startedOn}`}`;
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
      locId,
      modelType: LocModelType.FLOOR_DECORATION,
      rotation: 0,
      seqId: startedOn === undefined ? -1 : SOTETSEG_SEQS.activeTile,
      localX,
      localY,
      level: 0,
      ...(startedOn === undefined ? {} : { animationStartTick: startedOn }),
    },
  };
}

const IDLE_FLOOR = ARENA_TILES.map((tile) => tileSpec(SOTETSEG_IDLE_TILE_LOC_ID, tile));
const MAZE_FLOOR = ARENA_TILES.map((tile) => tileSpec(SOTETSEG_MAZE_TILE_LOC_ID, tile));

export class SotetsegSceneObjectController implements SceneObjectController<SimulationState, SceneObjectLocData> {
  consumeEvents(): void {}

  update({ state }: SceneObjectFrameContext<SimulationState>): readonly SceneObjectSpec<SceneObjectLocData>[] {
    if (state.encounter.kind !== 'sotetseg') return [];
    const { maze } = state.encounter.state;
    if (!maze) return IDLE_FLOOR;
    const red = visibleMazeTiles(maze);
    return [
      ...MAZE_FLOOR.filter(({ data }) => !red.some(([x, y]) => x === data?.localX && y === data.localY)),
      ...red.map((tile) => tileSpec(SOTETSEG_ACTIVE_TILE_LOC_ID, tile, maze.startedOn)),
      ...(maze.runnerId === PLAYER_ACTOR_ID ? maze.wrong : []).map((tile) =>
        tileSpec(SOTETSEG_WRONG_TILE_LOC_ID, tile),
      ),
    ];
  }
}
