import type { EncounterControls } from '../../core/encounters/types';
import { raidScaleRouteQuery } from '../raidScale';
import { SOTETSEG_MAX_RAID_SCALE } from './constants';

export const SOTETSEG_TICK_EAT_KEY = 'sotetsegTickEat';

export const SOTETSEG_START_KEY = 'sotetsegStart';

/** How the team opens, in the order offered. Each has its own preset (`SOTETSEG_START_PRESETS`). */
const STARTS = [
  { value: 'range', label: 'Range Start' },
  { value: 'melee', label: 'Melee Start' },
  { value: 'maze', label: 'Maze Start' },
] as const;
export type SotetsegStart = (typeof STARTS)[number]['value'];
const DEFAULT_START = 'range' satisfies SotetsegStart;

/** A run's start; an absent or unknown value is the default. */
export function readSotetsegStart(value: unknown): SotetsegStart {
  return STARTS.find((start) => start.value === value)?.value ?? DEFAULT_START;
}

export const SOTETSEG_MAZE_ROLE_KEY = 'sotetsegMazeRole';
const MAZE_ROLES = [
  { value: 'random', label: 'Random' },
  { value: 'run', label: 'Always Run' },
  { value: 'follow', label: 'Always Follow' },
] as const;
/** Whether the user is the one sent to the Shadow Realm. */
export type SotetsegMazeRole = (typeof MAZE_ROLES)[number]['value'];
const DEFAULT_MAZE_ROLE = 'random' satisfies SotetsegMazeRole;

export function readSotetsegMazeRole(value: unknown): SotetsegMazeRole {
  return MAZE_ROLES.find((role) => role.value === value)?.value ?? DEFAULT_MAZE_ROLE;
}

const SCALE_QUERY = raidScaleRouteQuery(SOTETSEG_MAX_RAID_SCALE);

export const SOTETSEG_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: {
    [SOTETSEG_START_KEY]: DEFAULT_START,
    [SOTETSEG_MAZE_ROLE_KEY]: DEFAULT_MAZE_ROLE,
    [SOTETSEG_TICK_EAT_KEY]: false,
  },
  mechanicsToggles: [
    {
      key: SOTETSEG_START_KEY,
      label: 'Start',
      info: 'Range opens with a Twisted bow from the entrance, then switches to melee. Melee runs straight in. Maze opens beside him as the first maze begins.',
      choices: STARTS,
      setup: true,
    },
    {
      key: SOTETSEG_MAZE_ROLE_KEY,
      label: 'Your Maze',
      info: 'Always Run sends you to the Shadow Realm, where you see the path. Always Follow keeps you above, behind the red tiles. Alone, you always run.',
      choices: MAZE_ROLES,
      setup: true,
    },
    {
      key: SOTETSEG_TICK_EAT_KEY,
      label: 'Tick Eat Death Balls',
      info: 'Teammates stay on their corners and do not share the ball. Eat as his head bobs, the tick before it lands. A Guthix rest is enough, and a Phoenix necklace then heals you.',
      group: 'party',
      setup: true,
    },
  ],
  debugActions: [],
  maxRaidScale: SOTETSEG_MAX_RAID_SCALE,
  raidScaleHint: 'Boss HP is the same at scales 1–3.',
  routeQuery: {
    params: ['start', ...SCALE_QUERY.params],
    read: (search) => ({ [SOTETSEG_START_KEY]: readSotetsegStart(search.get('start')), ...SCALE_QUERY.read(search) }),
    write: (mechanics) => {
      const start = readSotetsegStart(mechanics[SOTETSEG_START_KEY]);
      return [start === DEFAULT_START ? '' : `start=${start}`, SCALE_QUERY.write(mechanics)].filter(Boolean).join('&');
    },
  },
};
