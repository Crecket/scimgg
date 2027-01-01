import type { InfoBoxData } from '../../components/InfoBox/infoboxTypes';
import type { EncounterSnapshot } from '../../core/encounters/snapshot';
import { INFOBOX_ITEM_IDS } from '../../data/infoboxItemIds';
import { NYLOCAS_KIND } from './constants';
import { formatRoomTime } from './roomTime';
import { NYLOCAS_WAVE_DELAYS, NYLOCAS_WAVES } from './waves';

/** The waves at their quickest. A boss sooner than that was started on, not reached. */
const QUICKEST_WAVES = NYLOCAS_WAVE_DELAYS.reduce((sum, delay) => sum + delay, 0);

/** The wave and how full the room is, then when the boss came. */
export function nylocasInfoboxes(snapshot: EncounterSnapshot): readonly InfoBoxData[] {
  if (snapshot.kind !== NYLOCAS_KIND) return [];
  const { wave, alive, cap, stalls, startTick, bossTick } = snapshot.state;
  if (wave === 0 || startTick === null) return [];
  const stalled = `${stalls} ${stalls === 1 ? 'stall' : 'stalls'}`;
  if (bossTick !== null) {
    const ticks = bossTick - startTick;
    if (ticks < QUICKEST_WAVES) return [];
    const time = formatRoomTime(ticks);
    return [
      {
        id: 'nylocas-boss',
        itemId: INFOBOX_ITEM_IDS.lilNylo,
        text: time.slice(0, -2),
        tooltipTitle: 'Nylocas Vasilias',
        tooltipDetail: `Boss at ${time}, ${stalled}`,
      },
    ];
  }
  const full = alive >= cap && wave < NYLOCAS_WAVES.length;
  return [
    {
      id: 'nylocas-wave',
      itemId: INFOBOX_ITEM_IDS.lilNylo,
      text: String(wave),
      tooltipTitle: 'The Nylocas',
      tooltipDetail: `Wave ${wave} of ${NYLOCAS_WAVES.length}, ${stalled}`,
    },
    {
      id: 'nylocas-alive',
      itemId: INFOBOX_ITEM_IDS.lilNylo,
      text: `${alive}/${cap}`,
      ...(full ? { tone: 'drain' as const } : {}),
      tooltipTitle: 'Nylocas in the room',
      tooltipDetail: full ? `${alive} of ${cap}: the next wave waits` : `${alive} of ${cap} before the waves stall`,
    },
  ];
}
