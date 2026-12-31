import { PLAYER_ACTOR_ID } from '../../core/players/playerIds';
import { CLIENT_CYCLES_PER_TICK } from '../../render/core/animation';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';
import { SOTETSEG_LIGHT_CYCLES } from './constants';
import type { SotetsegLight } from './snapshot';

const cycleOf = (tick: number): number => tick * CLIENT_CYCLES_PER_TICK;

/** How strong the white light over the view is on `cycle`. */
export function mazeLightOpacity({ risesOn, fadesOn }: SotetsegLight, cycle: number): number {
  const risen = (cycle - cycleOf(risesOn)) / SOTETSEG_LIGHT_CYCLES;
  const left = 1 - (cycle - cycleOf(fadesOn)) / SOTETSEG_LIGHT_CYCLES;
  return Math.max(0, Math.min(1, risen, left));
}

/**
 * Recorded: interface 98 lies black over the runner's view from a tick after they arrive until a tick after they are
 * back. Its 150 of 255 is a transparency, 0 being solid.
 */
const DARK_OPACITY = (255 - 150) / 255;
/** Recorded: what the runner reads on the light, and its color. */
const CHOSEN_TEXT = 'Sotetseg chooses you...';
const CHOSEN_COLOR = '#7f7f7f';

/** The bright white light as a maze begins, with the words the runner alone reads on it, and the dark of the Shadow Realm. Clicks go through all of it. */
export function MazeFlash({ snapshot, cycle, viewSize, hideFlash }: EncounterInterfaceOverlayProps) {
  if (snapshot.kind !== 'sotetseg' || !viewSize) return null;
  const { below, light } = snapshot.state;
  const isRunner = light?.runnerId === PLAYER_ACTOR_ID;
  const opacity = light && !hideFlash && (isRunner || !light.isWayBack) ? mazeLightOpacity(light, cycle) : 0;
  const isChosen = isRunner && !light.isWayBack && cycle < cycleOf(light.fadesOn) + SOTETSEG_LIGHT_CYCLES;
  const isDark =
    (below?.runnerId === PLAYER_ACTOR_ID && cycle >= cycleOf(below.arrivedOn + 1)) ||
    // The light of the way back begins to go as the dark ends.
    (isRunner && light.isWayBack && cycle < cycleOf(light.fadesOn));
  if (opacity === 0 && !isChosen && !isDark) return null;
  const layer = { position: 'absolute', inset: 0 } as const;
  return (
    <div style={{ position: 'relative', width: viewSize.width, height: viewSize.height }}>
      {isDark && (
        <div data-testid="shadow-realm-dark" style={{ ...layer, background: '#000', opacity: DARK_OPACITY }} />
      )}
      {opacity > 0 && <div data-testid="maze-light" style={{ ...layer, background: '#fff', opacity }} />}
      {isChosen && (
        <div
          data-testid="maze-chosen"
          style={{
            ...layer,
            display: 'grid',
            placeItems: 'center',
            color: CHOSEN_COLOR,
            fontFamily: '"RuneScape Plain 12", sans-serif',
            fontSize: 16,
            whiteSpace: 'nowrap',
            // Without the light behind it, the grey needs an edge to stand out from the arena.
            textShadow: hideFlash ? '1px 1px 0 #000' : undefined,
          }}
        >
          {CHOSEN_TEXT}
        </div>
      )}
    </div>
  );
}
