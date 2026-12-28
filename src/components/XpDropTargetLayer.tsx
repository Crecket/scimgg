import { useMemo } from 'react';
import { OVERLAY_LAYER_Z_INDEX } from '../render/core/commands';
import type { XpDropAnchorStore } from '../render/overlay/xpDropAnchorStore';
import { PanelContentScaleProvider } from './panelContentScale';
import { attachXpDropRow, useXpDropRows, type XpDropPlacement } from './useXpDropRows';
import { XpDropContent } from './XpDropContent';
import './XpDropOverlay.css';

interface XpDropTargetLayerProps {
  anchors: XpDropAnchorStore;
  showPredictedHit: boolean;
  grouped: boolean;
  showIcons: boolean;
  speed: number;
  /** Pixels right of, and above, where a drop would stand: the plugin's "Attach to" x and y offset. */
  offsetX: number;
  offsetY: number;
}

/**
 * The XP drops shown on the NPC they came from, like the RuneLite plugin's "Attach to target". It
 * fills the scene's box, whose pixels the anchors are in, and draws at the hitsplats' own scale.
 * As in the plugin, a drop whose NPC is gone or off screen is not drawn.
 */
export function XpDropTargetLayer({
  anchors,
  showPredictedHit,
  grouped,
  showIcons,
  speed,
  offsetX,
  offsetY,
}: XpDropTargetLayerProps) {
  const placement = useMemo<XpDropPlacement>(
    () => ({
      includes: (drop) => drop.targetId !== undefined,
      transform: (drop, offsetPx) => {
        const anchor = drop.targetId === undefined ? undefined : anchors.getSnapshot().get(drop.targetId);
        return anchor
          ? `translate(${(anchor.x + offsetX).toFixed(2)}px, ${(anchor.y - offsetY + offsetPx).toFixed(2)}px) translate(-50%, -100%)`
          : null;
      },
      subscribe: anchors.subscribe,
    }),
    [anchors, offsetX, offsetY],
  );
  const rows = useXpDropRows({ enabled: true, grouped, speed, onTarget: true, placement });

  return (
    <PanelContentScaleProvider value={1}>
      <div className="xp-drop-target-layer" style={{ zIndex: OVERLAY_LAYER_Z_INDEX.xpDrops }} aria-hidden="true">
        {rows.map((row) => (
          <div key={row.drop.key} className="xp-drop" ref={(el) => attachXpDropRow(row, el)}>
            <XpDropContent drop={row.drop} showIcons={showIcons} showPredictedHit={showPredictedHit} />
          </div>
        ))}
      </div>
    </PanelContentScaleProvider>
  );
}
