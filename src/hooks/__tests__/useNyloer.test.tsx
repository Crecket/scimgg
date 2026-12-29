// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NyloerMarks } from '../../encounters/nylocas/nyloer';
import { __resetKeyStateForTest } from '../../input/keyState';
import { DEFAULT_NYLOER_OPTIONS } from '../../types/nyloer';
import { deleteSetting } from '../../util/storage';
import { saveKeybindingChanges } from '../keybindStore';
import { useNyloer } from '../useNyloer';

const press = (key: string) =>
  act(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });

describe('useNyloer', () => {
  afterEach(() => {
    __resetKeyStateForTest();
    deleteSetting('osrs-unified-keybinds');
    vi.restoreAllMocks();
  });

  it('darkens on its key once one is set, and only while the plugin is on', () => {
    const darken = vi.spyOn(NyloerMarks.prototype, 'darkenNow');
    const { result, rerender } = renderHook(({ on }) => useNyloer(on ? DEFAULT_NYLOER_OPTIONS : null), {
      initialProps: { on: true },
    });
    press('g');
    expect(darken).not.toHaveBeenCalled();
    act(() => {
      saveKeybindingChanges([{ target: { domain: 'plugins', action: 'nyloerDarken' }, value: 'G' }], true);
    });
    press('g');
    expect(darken).toHaveBeenCalledTimes(1);
    expect(result.current).toBeTypeOf('function');
    rerender({ on: false });
    press('g');
    expect(darken).toHaveBeenCalledTimes(1);
    expect(result.current).toBeUndefined();
  });
});
