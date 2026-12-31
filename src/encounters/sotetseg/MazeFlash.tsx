import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';
import { SOTETSEG_LIGHT_CYCLES, SOTETSEG_WORDS_LEAVE, SOTETSEG_WORDS_STAY } from './constants';
import type { SotetsegLight } from './snapshot';

const cycleOf = (tick: number): number => tick * CLIENT_CYCLES_PER_TICK;

/** How strong the light over the view is on `cycle`, 0 to 1, in one even step a cycle. */
export function mazeLightStrength({ risesOn, fadesOn }: SotetsegLight, cycle: number): number {
  const risen = Math.floor(cycle - cycleOf(risesOn));
  const left = SOTETSEG_LIGHT_CYCLES - Math.floor(cycle - cycleOf(fadesOn));
  return Math.max(0, Math.min(SOTETSEG_LIGHT_CYCLES, risen, left)) / SOTETSEG_LIGHT_CYCLES;
}

/** The light at its full, `dfdfdf`. It comes out of black, so its color rises with its strength. */
const LIGHT_LEVEL = 0xdf;
/**
 * Recorded: interface 98 lies black over the runner's view from a tick after they arrive until a tick after they are
 * back. Its 150 of 255 is a transparency, 0 being solid.
 */
const DARK_OPACITY = (255 - 150) / 255;
/** What the runner reads, and its color. */
const CHOSEN_TEXT = 'Sotetseg chooses you...';
const CHOSEN_COLOR = '#7f7f7f';
/** The box the words are centered in: its height in pixels, and its top in percent of the view's height. */
const WORDS_HEIGHT = 50;
const WORDS_TOP = 36;
/** The part of their way out in which their box rises to the top of the view; in the rest it goes past it. */
const WORDS_RISE = 18;
/** Policy: the game's Quill is a larger font we do not have. At this size the line is as wide as its 213 pixels. */
const WORDS_FONT_SIZE = 22.4;

/** The CSS top of the words' box on `cycle`, or null while they are not there. */
export function mazeWordsTop({ risesOn, fadesOn, isWayBack }: SotetsegLight, cycle: number): string | null {
  const leaving = Math.floor(cycle - cycleOf(fadesOn)) - SOTETSEG_WORDS_STAY;
  if (isWayBack || cycle < cycleOf(risesOn) || leaving >= SOTETSEG_WORDS_LEAVE) return null;
  const risen = Math.max(0, Math.min(1, leaving / WORDS_RISE));
  const past = Math.max(0, (leaving - WORDS_RISE) / (SOTETSEG_WORDS_LEAVE - WORDS_RISE));
  return `calc(${WORDS_TOP * (1 - risen)}% - ${WORDS_HEIGHT * past}px)`;
}

/** The bright light as a maze begins, with the words the runner alone reads, and the dark of the Shadow Realm. Clicks go through all of it. */
export function MazeFlash({ snapshot, cycle, viewSize, hideFlash }: EncounterInterfaceOverlayProps) {
  if (snapshot.kind !== 'sotetseg' || !viewSize) return null;
  const { below, light } = snapshot.state;
  const isRunner = light?.runnerId === PLAYER_ACTOR_ID;
  const strength = light && !hideFlash && (isRunner || !light.isWayBack) ? mazeLightStrength(light, cycle) : 0;
  const wordsTop = isRunner ? mazeWordsTop(light, cycle) : null;
  const isDark =
    (below?.runnerId === PLAYER_ACTOR_ID && cycle >= cycleOf(below.arrivedOn + 1)) ||
    // The light of the way back begins to go as the dark ends.
    (isRunner && light.isWayBack && cycle < cycleOf(light.fadesOn));
  if (strength === 0 && wordsTop === null && !isDark) return null;
  const layer = { position: 'absolute', inset: 0 } as const;
  const level = Math.floor(LIGHT_LEVEL * strength);
  return (
    <div style={{ position: 'relative', overflow: 'hidden', width: viewSize.width, height: viewSize.height }}>
      {isDark && (
        <div data-testid="shadow-realm-dark" style={{ ...layer, background: '#000', opacity: DARK_OPACITY }} />
      )}
      {strength > 0 && (
        <div
          data-testid="maze-light"
          style={{ ...layer, background: `rgb(${level}, ${level}, ${level})`, opacity: strength }}
        />
      )}
      {wordsTop !== null && (
        <div
          data-testid="maze-chosen"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: wordsTop,
            height: WORDS_HEIGHT,
            lineHeight: `${WORDS_HEIGHT}px`,
            textAlign: 'center',
            color: CHOSEN_COLOR,
            fontFamily: '"RuneScape Quill 8", sans-serif',
            fontSize: WORDS_FONT_SIZE,
            whiteSpace: 'nowrap',
            textShadow: '1px 1px 0 #000',
          }}
        >
          {CHOSEN_TEXT}
        </div>
      )}
    </div>
  );
}
