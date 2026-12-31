import {
  SOTETSEG_ALARM_SOUND_ID,
  SOTETSEG_SOUND_EVENT,
  SOTETSEG_SOUNDS,
  type SotetsegSound,
} from '../encounters/sotetseg/constants';
import { coordinateFrom, play, type SoundRules, silent } from './EventAudioPlayer';

const isSotetsegSound = (sound: unknown): sound is SotetsegSound =>
  typeof sound === 'string' && Object.hasOwn(SOTETSEG_SOUNDS, sound);

export const sotetsegAudioRules: SoundRules = {
  [SOTETSEG_SOUND_EVENT]: {
    preloadIds: [...Object.values(SOTETSEG_SOUNDS).map(({ id }) => id), SOTETSEG_ALARM_SOUND_ID],
    resolve: (event) => {
      if (!('sound' in event) || !isSotetsegSound(event.sound)) return silent;
      const sound = SOTETSEG_SOUNDS[event.sound];
      // A split orb's comes with how long it flies.
      const delay = 'delayCycles' in event && typeof event.delayCycles === 'number' ? event.delayCycles : undefined;
      const position = 'position' in event ? coordinateFrom(event.position) : undefined;
      return play(delay === undefined ? sound : { ...sound, delayCycles: delay }, { position });
    },
  },
};
