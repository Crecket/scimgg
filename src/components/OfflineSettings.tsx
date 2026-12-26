import { useSyncExternalStore } from 'react';
import { type OfflineMode, type OfflineState, offlineMode } from '../offline/offlineMode';
import { settingsSearchId } from '../settingsSearch/ids';
import { OsrsButton } from './ui/OsrsButton';
import { OsrsCheckbox } from './ui/OsrsCheckbox';
import { SettingRow } from './ui/SettingRow';

function hintFor(state: OfflineState): string {
  switch (state.status) {
    case 'unavailable':
      return 'This browser cannot keep the game for offline play here.';
    case 'off':
      return 'Keeps the whole game on this device so it opens without internet. Uses about 20 MB more storage.';
    case 'downloading':
      return state.percent === null ? 'Downloading...' : `Downloading: ${state.percent}%`;
    case 'failed':
      return state.noInternet
        ? 'No internet connection, so the download could not finish. Turn it on again once you are online.'
        : 'The download did not finish. Turn it on again to continue where it stopped.';
    case 'ready':
      return state.updateReady
        ? 'A new version is downloaded. It starts when you reload.'
        : 'Ready to play without internet. Updates download only what changed.';
  }
}

/** The Offline section of Settings. */
export function OfflineSettings({ mode = offlineMode }: { mode?: OfflineMode }) {
  const state = useSyncExternalStore(mode.subscribe, mode.getState);
  const on = state.status === 'downloading' || state.status === 'ready';
  return (
    <div className="control-group">
      <SettingRow
        searchId={settingsSearchId('Offline', 'Play offline')}
        isModified={on}
        onReset={() => void mode.disable()}
        // Announced only while there is something to report.
        hint={
          state.status === 'off' || state.status === 'unavailable' ? (
            hintFor(state)
          ) : (
            <span role="status">{hintFor(state)}</span>
          )
        }
      >
        <OsrsCheckbox
          checked={on}
          label="Play offline"
          disabled={state.status === 'unavailable'}
          onChange={(checked) => void (checked ? mode.enable() : mode.disable())}
        />
      </SettingRow>
      {state.status === 'ready' && state.updateReady && (
        <OsrsButton fullWidth onClick={mode.applyUpdate}>
          Reload to update
        </OsrsButton>
      )}
    </div>
  );
}
