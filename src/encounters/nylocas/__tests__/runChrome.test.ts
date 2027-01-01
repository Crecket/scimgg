import { describe, expect, it } from 'vitest';
import type { EncounterSnapshot } from '../../../core/encounters/snapshot';
import { formatRoomTime } from '../roomTime';
import { nylocasInfoboxes } from '../runChrome';

type State = Extract<EncounterSnapshot, { kind: 'nylocas' }>['state'];
const tiles = (state: Partial<State>) =>
  nylocasInfoboxes({
    kind: 'nylocas',
    state: { wave: 0, alive: 0, cap: 12, stalls: 0, startTick: null, bossTick: null, pillars: [], ...state },
    visuals: {},
  });

describe("the Nylocas room's infoboxes", () => {
  it('show nothing outside, or before the first wave', () => {
    expect(tiles({})).toEqual([]);
    expect(tiles({ startTick: 4 })).toEqual([]);
  });

  it('show the wave and how full the room is, and warn at the cap', () => {
    const shown = tiles({ startTick: 4, wave: 9, alive: 8, stalls: 1 });
    expect(shown.map(({ text, tone }) => [text, tone])).toEqual([
      ['9', undefined],
      ['8/12', undefined],
    ]);
    expect(shown[0].tooltipDetail).toBe('Wave 9 of 31, 1 stall');
    expect(tiles({ startTick: 4, wave: 9, alive: 12 })[1].tone).toBe('drain');
    // No wave comes after the last.
    expect(tiles({ startTick: 4, wave: 31, alive: 24, cap: 24 })[1].tone).toBeUndefined();
  });

  it('show when the boss came, but not in a run that started on him', () => {
    const [boss] = tiles({ startTick: 100, wave: 31, bossTick: 392, stalls: 2 });
    expect([boss.text, boss.tooltipDetail]).toEqual(['2:55', 'Boss at 2:55.2, 2 stalls']);
    expect(tiles({ startTick: 100, wave: 31, bossTick: 116 })).toEqual([]);
  });

  it.each([
    [391, '3:54.6'],
    [292, '2:55.2'],
    [5, '0:03.0'],
  ])('writes %i ticks as %s', (ticks, time) => expect(formatRoomTime(ticks)).toBe(time));
});
