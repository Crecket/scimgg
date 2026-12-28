import type { EncounterControls } from '../../core/encounters/types';
import type { MechanicsConfig } from '../../types/simulation';
import { raidScaleRouteQuery } from '../raidScale';
import { SOTETSEG_HP_BY_SCALE, SOTETSEG_MAX_RAID_SCALE, SOTETSEG_MAZE_SHARES } from './constants';

export const SOTETSEG_TICK_EAT_KEY = 'sotetsegTickEat';

export const SOTETSEG_START_KEY = 'sotetsegStart';

/** How the team opens, in the order offered. Each has its own preset (`SOTETSEG_START_PRESETS`). */
const STARTS = [
  { value: 'range', label: 'Range', opening: 'Range start' },
  { value: 'melee', label: 'Melee', opening: 'Melee start' },
  { value: 'maze', label: 'Maze', opening: 'First maze' },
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
  { value: 'run', label: 'Runner' },
  { value: 'follow', label: 'Follower' },
] as const;
/** Whether the user is the one sent to the Shadow Realm. */
export type SotetsegMazeRole = (typeof MAZE_ROLES)[number]['value'];
const DEFAULT_MAZE_ROLE = 'random' satisfies SotetsegMazeRole;

export function readSotetsegMazeRole(value: unknown): SotetsegMazeRole {
  return MAZE_ROLES.find((role) => role.value === value)?.value ?? DEFAULT_MAZE_ROLE;
}

const SCALE_QUERY = raidScaleRouteQuery(SOTETSEG_MAX_RAID_SCALE);

/** The openings Practice jumps to: his share of hitpoints there, and the mazes already behind him. */
export const SOTETSEG_PRACTICE_PHASES = [
  { phase: 'opening', label: 'Opening', share: 1, mazesBegun: 0 },
  { phase: 'first-maze', label: 'First maze', share: SOTETSEG_MAZE_SHARES[0], mazesBegun: 0 },
  { phase: 'second-maze', label: 'Second maze', share: SOTETSEG_MAZE_SHARES[1], mazesBegun: 1 },
] as const;

/** A start as the setup names it. */
export function sotetsegStartLabel(mechanics: Readonly<Partial<MechanicsConfig>>): string {
  const start = readSotetsegStart(mechanics[SOTETSEG_START_KEY]);
  return STARTS.find(({ value }) => value === start)?.label ?? STARTS[0].label;
}

/** What the arrival card calls a run's start. */
export function sotetsegOpeningLabel(mechanics: Readonly<Partial<MechanicsConfig>>): string {
  const start = readSotetsegStart(mechanics[SOTETSEG_START_KEY]);
  return STARTS.find(({ value }) => value === start)?.opening ?? STARTS[0].opening;
}

export const SOTETSEG_CONTROLS: EncounterControls = {
  defaultMechanicsConfig: {
    [SOTETSEG_START_KEY]: DEFAULT_START,
    [SOTETSEG_MAZE_ROLE_KEY]: DEFAULT_MAZE_ROLE,
    [SOTETSEG_TICK_EAT_KEY]: false,
  },
  mechanicsToggles: [
    {
      key: SOTETSEG_START_KEY,
      label: 'Start at',
      info: 'Range opens with a Twisted bow. Maze opens as the first maze begins.',
      choices: STARTS.map(({ value, label }) => ({ value, label })),
      setup: true,
      visibleInPractice: () => false,
    },
    {
      key: SOTETSEG_MAZE_ROLE_KEY,
      label: 'Maze role',
      info: 'The runner sees the path from the Shadow Realm. Followers stay above, behind the red tiles.',
      choices: MAZE_ROLES,
      setup: true,
    },
    {
      key: SOTETSEG_TICK_EAT_KEY,
      label: 'Tick eat death balls',
      info: 'Partners no longer share the ball. Eat as his head bobs, the tick before it lands.',
      group: 'party',
      setup: true,
    },
  ],
  bossHpPresets: SOTETSEG_PRACTICE_PHASES.map(({ label, phase, share }) => ({
    label,
    phase,
    hp: Math.floor(SOTETSEG_HP_BY_SCALE[0] * share),
  })),
  debugActions: [],
  maxRaidScale: SOTETSEG_MAX_RAID_SCALE,
  raidScaleHint: 'Boss HP is the same at scales 1–3.',
  routeQuery: {
    params: ['phase', ...SCALE_QUERY.params],
    read: (search) => ({ [SOTETSEG_START_KEY]: readSotetsegStart(search.get('phase')), ...SCALE_QUERY.read(search) }),
    write: (mechanics) => {
      const start = readSotetsegStart(mechanics[SOTETSEG_START_KEY]);
      return [start === DEFAULT_START ? '' : `phase=${start}`, SCALE_QUERY.write(mechanics)].filter(Boolean).join('&');
    },
  },
};
