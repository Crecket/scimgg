import type { InfoBoxData } from '../../components/InfoBox/infoboxTypes';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import { SOTETSEG_KIND, SOTETSEG_ROOM_CYCLE } from './constants';
import { sotetsegRoomTick } from './snapshot';

/** The room's 4-tick clock, as a raid timer plugin shows it. */
export function sotetsegRoomInfobox(snapshot: EncounterSnapshot, currentTick: number): InfoBoxData | null {
  if (snapshot.kind !== SOTETSEG_KIND) return null;
  const roomTick = sotetsegRoomTick(currentTick, snapshot.state.roomOffset);
  return {
    id: 'sotetseg-room',
    // An icon and the cycle's length tell it apart from the tick counter.
    spriteUrl: '/assets/ui/lobby-teleport.png',
    text: `${roomTick}/${SOTETSEG_ROOM_CYCLE}`,
    ...(roomTick === SOTETSEG_ROOM_CYCLE ? { tone: 'drain' } : {}),
    tooltipTitle: 'Instance timer',
    tooltipDetail: `Tick ${roomTick} of ${SOTETSEG_ROOM_CYCLE}. The tornado can only come on ${SOTETSEG_ROOM_CYCLE}.`,
  };
}
