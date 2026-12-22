import { useEffect, useMemo, useRef, useState } from 'react';
import { isCapturingKeybind } from '../input/keybindCapture';
import { isEditableTarget } from '../input/keyState';
import { VISUAL_TICKS_DEFAULT_ORIGIN } from '../types/visualTicks';
import { matchesHotkey } from '../util/hotkey';
import { getEffectivePluginKeybinds } from './keybindStore';
import { handleOverlayClose } from './useEscapeLayer';
import { useUnifiedKeybinds } from './useUnifiedKeybinds';

/** The tick Visual Ticks counts from: its reset key makes the current tick the cycle's first. */
export function useVisualTicksOrigin(enabled: boolean, currentTick: number): number {
  const [origin, setOrigin] = useState(VISUAL_TICKS_DEFAULT_ORIGIN);
  const store = useUnifiedKeybinds();
  const resetKey = useMemo(() => getEffectivePluginKeybinds(store).visualTicksReset, [store]);

  // Read inside the listener so a per-tick value never re-subscribes it.
  const currentTickRef = useRef(currentTick);
  currentTickRef.current = currentTick;

  const previousTickRef = useRef(currentTick);
  useEffect(() => {
    // A restart or a new encounter rewinds the tick counter, and with it the timeline the origin was set on.
    if (currentTick < previousTickRef.current) setOrigin(VISUAL_TICKS_DEFAULT_ORIGIN);
    previousTickRef.current = currentTick;
  }, [currentTick]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (handleOverlayClose(event) || isEditableTarget(event.target) || isCapturingKeybind()) return;
      if (!matchesHotkey(event, resetKey)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) setOrigin(currentTickRef.current);
    };
    // After nested controls and overlay arbitration, before window-level game shortcuts.
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [enabled, resetKey]);

  return origin;
}
