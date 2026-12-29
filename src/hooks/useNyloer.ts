import { useCallback, useEffect, useMemo, useState } from 'react';
import { NyloerMarks } from '../encounters/nylocas/nyloer';
import { isCapturingKeybind } from '../input/keybindCapture';
import { isEditableTarget } from '../input/keyState';
import type { NyloerOptions } from '../types/nyloer';
import type { SceneDisplayEdits } from '../types/sceneDisplayEdits';
import type { SimulationState } from '../types/simulation';
import { matchesHotkey } from '../util/hotkey';
import { getEffectivePluginKeybinds } from './keybindStore';
import { handleOverlayClose } from './useEscapeLayer';
import { useUnifiedKeybinds } from './useUnifiedKeybinds';

/** Nyloer's marks for the scene, and its "Darken now" key. `options` is null while it is off. */
export function useNyloer(options: NyloerOptions | null): SceneDisplayEdits['npcMarks'] {
  const [nyloer] = useState(() => new NyloerMarks());
  const store = useUnifiedKeybinds();
  const darkenKey = useMemo(() => getEffectivePluginKeybinds(store).nyloerDarken, [store]);
  const on = options !== null;

  useEffect(() => {
    if (!on) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (handleOverlayClose(event) || isEditableTarget(event.target) || isCapturingKeybind()) return;
      if (!matchesHotkey(event, darkenKey)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) nyloer.darkenNow();
    };
    // After nested controls and overlay arbitration, before window-level game shortcuts.
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [on, darkenKey, nyloer]);

  const marks = useCallback(
    (state: SimulationState) => (options ? nyloer.marks(state, options) : new Map()),
    [nyloer, options],
  );
  return on ? marks : undefined;
}
