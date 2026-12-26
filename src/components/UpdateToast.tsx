import { useState, useSyncExternalStore } from 'react';
import { type OfflineMode, offlineMode } from '../offline/offlineMode';
import { CloseButton } from './ui/CloseButton';
import { OsrsButton } from './ui/OsrsButton';
import './UpdateToast.css';

interface UpdateToastProps {
  /** True during a fight or a replay: it waits, since it would sit over the scene and reloading ends both. */
  busy: boolean;
  mode?: OfflineMode;
}

/**
 * Says that offline play has downloaded a new version. It stays until answered; once closed, Settings
 * still offers the reload. Mounted for the whole session, which is also what starts the update checks.
 */
export function UpdateToast({ busy, mode = offlineMode }: UpdateToastProps) {
  const state = useSyncExternalStore(mode.subscribe, mode.getState);
  const [dismissed, setDismissed] = useState(false);
  if (busy || dismissed || state.status !== 'ready' || !state.updateReady) return null;
  return (
    <div className="update-toast" role="status">
      <span className="update-toast__text">A new version is ready.</span>
      <OsrsButton variant="small" onClick={mode.applyUpdate}>
        Reload
      </OsrsButton>
      <CloseButton onClick={() => setDismissed(true)} aria-label="Dismiss update" />
    </div>
  );
}
