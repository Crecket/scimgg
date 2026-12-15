import { placeInterfaceContent } from '../../layout/interfaceClearArea';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';
import { MAX_SANITY } from './constants';

const PANEL = { width: 190, height: 24 };
/** The panel is centred in this much of the view's top. */
const TOP_BAND_HEIGHT = 152;
// Scene art, not app chrome, so no DESIGN.md tokens: the Shadow Realm's dark violet over the arena.
const REALM_TINT = 'radial-gradient(ellipse at center, rgba(46, 12, 84, 0.16) 0%, rgba(14, 2, 34, 0.5) 100%)';
// The recorded interface's own colors (group 834).
const SANITY = { border: '#474745', empty: '#322b19', fill: '#266a5a', sheen: 'rgba(255, 255, 255, 0.28)' };
const PANEL_BORDER = '#0e0e0c';

/**
 * Her sanity bar, with the Shadow Realm's darkness over the view. A stand-in for the game's own interface and realm
 * (question 7).
 */
export function WhispererOverlay({ snapshot, viewSize, clearArea }: EncounterInterfaceOverlayProps) {
  if (snapshot.kind !== 'whisperer') return null;
  const { sanity, shadowRealm } = snapshot.state;
  const view = viewSize ?? { width: PANEL.width, height: TOP_BAND_HEIGHT };
  const place = placeInterfaceContent(PANEL, { width: view.width, height: TOP_BAND_HEIGHT }, clearArea ?? null);
  return (
    <div style={{ position: 'relative', width: view.width, height: view.height, pointerEvents: 'none' }}>
      {shadowRealm && (
        <div data-testid="shadow-realm" style={{ position: 'absolute', inset: 0, background: REALM_TINT }} />
      )}
      <div
        data-testid="whisperer-panel"
        style={{
          position: 'absolute',
          left: place.x,
          top: place.y,
          width: PANEL.width * place.scale,
          height: PANEL.height * place.scale,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--color-bg-solid)',
          border: `1px solid ${PANEL_BORDER}`,
          color: 'var(--color-text-body)',
          fontSize: 12 * place.scale,
          lineHeight: 1.2,
        }}
      >
        <div style={{ position: 'relative', flex: 1, border: `1px solid ${SANITY.border}`, background: SANITY.empty }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              width: `${(sanity / MAX_SANITY) * 100}%`,
              background: SANITY.fill,
            }}
          />
          <div style={{ position: 'absolute', inset: '0 0 50% 0', background: SANITY.sheen }} />
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff' }}>
            Sanity: {sanity}%
          </div>
        </div>
      </div>
    </div>
  );
}
