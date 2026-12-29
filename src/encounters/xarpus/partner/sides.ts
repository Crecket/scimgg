import type { ActorId } from '../../../core/actors/types';
import { sameTile, type Tile } from '../../../core/partners/view';
import { PLAYER_ACTOR_ID } from '../../../core/players/playerIds';
import { XARPUS_OPEN_TILES } from '../arena';
import { XARPUS_CENTER } from '../constants';
import { distance, isOneOf, ring, Walk } from './floor';

/**
 * Who fights on which side of him, and where a Melee takes his spits there: in a line of pools two tiles behind the
 * tiles it swings from, and on one tile beside him that it gives up for the swings he aims on
 * (docs/encounters/xarpus-facts-spec.md, "Where a team stands").
 */

/** Clockwise. */
const SIDES = ['n', 'e', 's', 'w'] as const;
export type Side = (typeof SIDES)[number];

const OUTWARD: Readonly<Record<Side, Tile>> = { n: [0, 1], e: [1, 0], s: [0, -1], w: [-1, 0] };
const [CENTER_X, CENTER_Y] = XARPUS_CENTER;
const BESIDE = 3;
/** One run back from the tiles beside him. */
const LINE_RING = 5;
/** Tiles around him in that row. */
const LINE_LENGTH = 8 * LINE_RING;

/** A Melee's place for the fight. */
export interface Post {
  readonly side: Side;
  /** Which way its pools go from the middle of the side: clockwise or against it. */
  readonly way: 1 | -1;
  /** Where it swings from when he aims on the swing. */
  readonly middle: Tile;
  /** The tile behind that, where it waits when there is a pool on it: attacking from there takes it onto the pool. */
  readonly behind: Tile;
}

export function sideOf([x, y]: Tile): Side {
  const [east, north] = [x - CENTER_X, y - CENTER_Y];
  if (Math.abs(east) > Math.abs(north)) return east > 0 ? 'e' : 'w';
  return north > 0 ? 'n' : 's';
}

const turned = (side: Side, quarters: number): Side => SIDES[(SIDES.indexOf(side) + quarters) % SIDES.length];

function postOn(side: Side, way: 1 | -1): Post {
  const [outX, outY] = OUTWARD[side];
  // The second on a side gives up the tile next to the first one's.
  const [alongX, alongY] = way === 1 ? [0, 0] : OUTWARD[turned(side, 3)];
  const [x, y] = [CENTER_X + BESIDE * outX + alongX, CENTER_Y + BESIDE * outY + alongY];
  return { side, way, middle: [x, y], behind: [x + outX, y + outY] };
}

/** Across from the user first, then either side of them; a fourth shares the one across. */
const QUARTERS_FROM_USER = [2, 1, 3, 2] as const;

/** A post for each of `melees`, in party order, around the side the user is on. */
export function dealPosts(userSide: Side, melees: readonly ActorId[]): ReadonlyMap<ActorId, Post> {
  const posts = new Map<ActorId, Post>([[PLAYER_ACTOR_ID, postOn(userSide, 1)]]);
  for (const [index, id] of melees.filter((melee) => melee !== PLAYER_ACTOR_ID).entries()) {
    posts.set(id, postOn(turned(userSide, QUARTERS_FROM_USER[index]), index < 3 ? 1 : -1));
  }
  return posts;
}

/** The user has gone to another side: whoever had it takes the one they left, and nobody else moves. */
export function tradePosts(posts: ReadonlyMap<ActorId, Post>, userSide: Side): ReadonlyMap<ActorId, Post> {
  const left = posts.get(PLAYER_ACTOR_ID);
  if (left === undefined || left.side === userSide) return posts;
  return new Map(
    [...posts].map(([id, post]) => {
      if (id === PLAYER_ACTOR_ID) return [id, postOn(userSide, 1)];
      return [id, post.side === userSide ? postOn(left.side, post.way) : post];
    }),
  );
}

/** Where along the row a tile is, in tiles clockwise from the middle of the north side. */
function along([x, y]: Tile): number {
  const [east, north] = [x - CENTER_X, y - CENTER_Y];
  const away = Math.max(Math.abs(east), Math.abs(north));
  const eighth = LINE_RING / away;
  const [e, n] = [east * eighth, north * eighth];
  if (north === away) return (e + LINE_LENGTH) % LINE_LENGTH;
  if (east === away) return 2 * LINE_RING - n;
  if (north === -away) return 4 * LINE_RING - e;
  return 6 * LINE_RING + n;
}

/** How many tiles down its line a tile is, less than 0 behind where it starts. */
function downTheLine(tile: Tile, { side, way }: Post): number {
  const start = 2 * LINE_RING * SIDES.indexOf(side);
  const ahead = (way * (along(tile) - start) + 2 * LINE_LENGTH) % LINE_LENGTH;
  return ahead > LINE_LENGTH / 2 ? ahead - LINE_LENGTH : ahead;
}

/** Past his corner. */
const NEXT_SIDE = LINE_RING + 1;

/** Whether a tile is on the side `post` fights on, and so could be where its line begins. */
export const startsLine = (tile: Tile, post: Post): boolean => Math.abs(downTheLine(tile, post)) < NEXT_SIDE;

/** A row goes on a tile or two at a time, so a tile farther down than this is of a side it has since given up. */
const OFF_ITS_LINE = NEXT_SIDE + 3;

/**
 * Where `post` goes on from the tile it has just stood on: once that is round his corner it swings from the next side,
 * whoever is there.
 */
export function followLine(post: Post, stoodOn: Tile): Post {
  const down = downTheLine(stoodOn, post);
  if (down < NEXT_SIDE || down >= OFF_ITS_LINE) return post;
  return postOn(turned(post.side, post.way === 1 ? 1 : 3), post.way);
}

const ONE_RUN = 2;
/** A pool in front of the row is in its own way, and one behind it takes a tick more to come back from. */
const OFF_THE_ROW = 6;
/** Back over its own line. */
const BEHIND = 3;
/** Attacking from there would drag it onto a pool, or onto its middle tile. Only with a swing to make at once is it worth leaving a gap for. */
const DRAGS_ONTO_ACID = 0.5;
const DRAGS_A_SWING = 12;
/** Someone else is in the way of its acid there. */
const CROWDED = 3;
/** Rather the same tile again, while the acid for it has not landed, than the next. */
const AGAIN = 2;
/** Acid reaches a tile around it, and whoever is there needs one more to stand on. */
const SPACE = 3;

/** The tile beside him that attacking from `tile` leads to: straight in, and round his corners. */
function draggedTo([x, y]: Tile): Tile {
  const [east, north] = [x - CENTER_X, y - CENTER_Y];
  const within = (offset: number) => Math.max(1 - BESIDE, Math.min(BESIDE - 1, offset));
  return Math.abs(north) >= Math.abs(east)
    ? [CENTER_X + within(east), CENTER_Y + Math.sign(north) * BESIDE]
    : [CENTER_X + Math.sign(east) * BESIDE, CENTER_Y + within(north)];
}

export interface LineFloor {
  readonly self: Tile;
  readonly post: Post;
  /** The last tile of its line it stood on, or null before the first. */
  readonly last: Tile | null;
  /** The tiles beside him it can swing from. */
  readonly swingsFrom: readonly Tile[];
  /** Pools, and tiles that will be one by then. */
  readonly taken: readonly Tile[];
  /** Tiles that will be one, but only after it has stood there and left. */
  readonly due: readonly Tile[];
  readonly user: Tile | null;
  /** It swings on the tick after it has stood there. */
  readonly swingsNext: boolean;
  /** Everyone else alive. */
  readonly others: readonly Tile[];
}

/**
 * The next tile of its line: the one it last stood on while that is clear, and then the nearest one farther along that
 * it can reach in time and swing on the tick after.
 */
export function nextInLine({
  self,
  post,
  last,
  swingsFrom,
  taken,
  due,
  user,
  others,
  swingsNext,
}: LineFloor): Tile | null {
  const back = new Walk(swingsFrom, taken);
  const out = new Walk([self], taken);
  const reached = last === null ? 0 : downTheLine(last, post);
  // On a side it has given up, or the last corner behind it.
  const from = Math.abs(reached) < NEXT_SIDE ? reached : 0;
  let best: Tile | null = null;
  let least = Number.POSITIVE_INFINITY;
  for (const [x, y] of XARPUS_OPEN_TILES) {
    const tile: Tile = [x, y];
    if (ring(tile) <= BESIDE || isOneOf(tile, taken)) continue;
    if (user !== null && distance(user, tile) < SPACE) continue;
    const down = downTheLine(tile, post) - from;
    let cost = Math.abs(down) + (down < 0 ? BEHIND : 0) + OFF_THE_ROW * Math.abs(ring(tile) - LINE_RING);
    cost += 6 * Math.max(0, back.from(tile) - ONE_RUN) + Math.max(0, out.from(tile) - ONE_RUN);
    const onto = draggedTo(tile);
    if (sameTile(onto, post.middle) || isOneOf(onto, taken)) cost += swingsNext ? DRAGS_A_SWING : DRAGS_ONTO_ACID;
    for (const other of others) if (distance(other, tile) <= 1) cost += CROWDED;
    if (isOneOf(tile, due)) cost -= AGAIN;
    if (cost < least) [least, best] = [cost, tile];
  }
  return best;
}
