import { playerMoveAutopath } from '../../../core/movement';
import { sameTile, type Tile } from '../../../core/partners/view';
import { isOnMaze, MAZE, MAZE_LAST_Y, mazeRow } from '../maze';

/** The third row, where a team gathers: past it the tornado comes for the others. */
const GATHER_ROW = 2;
/** The others set off as soon as the runner is over it, and stay 2 or 3 ticks behind, as recorded followers do. */
const LEAD_ROW = GATHER_ROW + 1;

/** In the middle below the maze, until the first tile glows: that can be in any column. */
const WAITING_TILE: Tile = [15, 20];

const at = (x: number, y: number): Tile => [x, y];
const steps = (from: Tile, to: Tile) => playerMoveAutopath([from[0], from[1]], [to[0], to[1]]);

/** From `from` along its row to column `x`, without `from` itself. */
function along([from, y]: Tile, x: number): Tile[] {
  const step = Math.sign(x - from);
  return Array.from({ length: Math.abs(x - from) }, (_, i) => at(from + (i + 1) * step, y));
}

/**
 * `known` and `added` after it, without the loops: back on a tile it had, what came since was a detour. So the way never
 * crosses itself, and whoever walks it always gets on.
 */
function withoutLoops(known: readonly Tile[], added: readonly Tile[]): readonly Tile[] {
  const way = [...known];
  for (const tile of added) {
    const seen = way.findIndex((other) => sameTile(other, tile));
    if (seen === -1) way.push(tile);
    else way.length = seen + 1;
  }
  return way;
}

/**
 * The path as far as its red tiles have shown it. A run lights every other tile at most, and the maze's rule gives the
 * ones between: only odd rows go sideways. A tile the runner is on by mistake glows like any other.
 */
export function extendKnownPath(known: readonly Tile[], lit: Tile): readonly Tile[] {
  if (known.some((tile) => sameTile(tile, lit))) return withoutLoops(known, [lit]);
  const last = known.at(-1);
  if (last === undefined) {
    // Straight up from the row where the maze begins.
    return Array.from({ length: mazeRow(lit[1]) + 1 }, (_, row) => at(lit[0], MAZE.minY + row));
  }
  // Stepped back past what was seen: nothing new.
  if (lit[1] < last[1]) return known;
  const added: Tile[] = [];
  let from = last;
  const add = (tiles: readonly Tile[]) => {
    added.push(...tiles);
    from = added.at(-1) ?? from;
  };
  while (from[1] < lit[1]) {
    if (mazeRow(from[1]) % 2 === 1) {
      // Which column goes up is the runner's own next step where the lit tiles leave it open.
      const next = mazeRow(lit[1]) === mazeRow(from[1]) + 1 ? lit : at(...steps(from, lit).stepTiles[0]);
      add(along(from, next[0]));
    }
    add([at(from[0], from[1] + 1)]);
  }
  add(along(from, lit[0]));
  return withoutLoops(known, added);
}

/** Whether a runner last seen on `known` is off the maze once nothing glows any more: they run at most two tiles a tick. */
export const isRunnerThrough = (known: readonly Tile[]): boolean =>
  known.length > 0 && known[known.length - 1][1] >= MAZE_LAST_Y - 1;

/** `known` and straight on to the end of the maze, for when no tile will glow any more. */
export function finishStraightNorth(known: readonly Tile[]): readonly Tile[] {
  const [x, y] = known.at(-1) ?? at(WAITING_TILE[0], MAZE.minY - 1);
  return [...known, ...Array.from({ length: MAZE_LAST_Y - y }, (_, i) => at(x, y + 1 + i))];
}

/** The furthest tile of `path` one tick reaches from `tile` without touching a tile off it, or null. */
function furthest(tile: Tile, path: readonly Tile[], from: number, to: number): Tile | null {
  const isSafe = (step: Tile) => path.some((safe) => sameTile(safe, step));
  for (let index = Math.min(to, from + 5); index > from; index--) {
    const { position, stepTiles } = steps(tile, path[index]);
    if (sameTile(position, path[index]) && stepTiles.every(isSafe)) return path[index];
  }
  return null;
}

/** The next click through the maze on the `known` path; its own tile is to wait there. */
export function mazeStep(tile: Tile, known: readonly Tile[], go: boolean): Tile {
  if (known.length === 0) return WAITING_TILE;
  if (tile[1] > MAZE_LAST_Y) return tile;
  const place = known.findIndex((safe) => sameTile(safe, tile));
  if (place === -1) {
    // Below the maze: under its first tile, and then onto it, so whoever follows sees it lit.
    if (!isOnMaze([tile[0], tile[1]])) {
      const below = at(known[0][0], MAZE.minY - 1);
      return sameTile(tile, below) ? known[0] : below;
    }
    // Knocked off the path by a wrong guess: back to the nearest tile of it.
    const away = ([x, y]: Tile) => Math.max(Math.abs(x - tile[0]), Math.abs(y - tile[1]));
    return known.reduce((near, safe) => (away(safe) < away(near) ? safe : near));
  }
  if (tile[1] === MAZE_LAST_Y) return at(tile[0], MAZE_LAST_Y + 1);
  const gather = known.findIndex(([, y]) => mazeRow(y) === GATHER_ROW);
  const last = place <= gather && !go ? gather : known.length - 1;
  return furthest(tile, known, place, last) ?? tile;
}

/** Whether the others may leave the third row behind `known`. */
export const isRunnerAhead = (known: readonly Tile[]): boolean => {
  const last = known.at(-1);
  return last !== undefined && mazeRow(last[1]) >= LEAD_ROW;
};
export const isAtGatherRow = ([, y]: Tile): boolean => mazeRow(y) === GATHER_ROW;
