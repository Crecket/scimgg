import { placeInterfaceContent } from '../../layout/interfaceClearArea';
import type { EncounterInterfaceOverlayProps } from '../presentationModules';
import { MAX_SANITY } from './constants';
import { FRAGMENT_INTERFACE_ID } from './fragment';

const PANEL = { width: 190, height: 52 };
/** The panel is centred in this much of the view's top. */
const TOP_BAND_HEIGHT = 152;
// Scene art, not app chrome, so no DESIGN.md tokens: the Shadow Realm's dark violet over the arena, and sanity's purple.
const REALM_TINT = 'radial-gradient(ellipse at center, rgba(46, 12, 84, 0.16) 0%, rgba(14, 2, 34, 0.5) 100%)';
const SANITY_FILL = '#8f3fd6';

/**
 * Her sanity bar and the blackstone fragment, which swaps realms on a press while it is charged, with the Shadow
 * Realm's darkness over the view. A stand-in for the game's own interface and realm (question 7). Pointer and touch
 * only, with no focus.
 */
export function WhispererOverlay({ snapshot, viewSize, clearArea, onClick }: EncounterInterfaceOverlayProps) {
  if (snapshot.kind !== 'whisperer') return null;
  const { sanity, shadowRealm, fragmentReady } = snapshot.state;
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
          border: '1px solid var(--color-border)',
          color: 'var(--color-text-body)',
          fontSize: 12 * place.scale,
          lineHeight: 1.2,
          pointerEvents: 'auto',
        }}
      >
        <div style={{ position: 'relative', flex: 1, background: 'var(--color-surface-inset)' }}>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              width: `${(sanity / MAX_SANITY) * 100}%`,
              background: SANITY_FILL,
            }}
          />
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#fff' }}>
            Sanity {sanity}
          </div>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-disabled={!fragmentReady}
          onPointerDown={(event) => {
            if (event.button === 0 && fragmentReady) onClick(FRAGMENT_INTERFACE_ID, 0);
          }}
          onContextMenu={(event) => event.preventDefault()}
          style={{
            flex: 1.3,
            border: 0,
            font: 'inherit',
            color: fragmentReady ? '#fff' : 'var(--color-text-muted)',
            background: fragmentReady ? '#7a1f63' : 'var(--color-bg-elevated)',
            cursor: fragmentReady ? 'pointer' : 'default',
            touchAction: 'none',
          }}
        >
          {shadowRealm && fragmentReady ? 'Leave the Shadow Realm' : 'Blackstone fragment'}
        </button>
      </div>
    </div>
  );
}
