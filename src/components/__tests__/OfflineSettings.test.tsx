// @vitest-environment happy-dom

import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { OfflineMode, OfflineState } from '../../offline/offlineMode';
import { OfflineSettings } from '../OfflineSettings';

function renderIn(state: OfflineState) {
  const mode = {
    subscribe: () => () => {},
    getState: () => state,
    enable: vi.fn(async () => {}),
    disable: vi.fn(async () => {}),
    applyUpdate: vi.fn(),
  } satisfies OfflineMode;
  render(<OfflineSettings mode={mode} />);
  return { mode, box: screen.getByRole('checkbox', { name: 'Play offline' }) };
}

it('starts the download when turned on', () => {
  const { mode, box } = renderIn({ status: 'off' });
  expect(box).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(box);
  expect(mode.enable).toHaveBeenCalledOnce();
});

it('shows progress, and can be turned off meanwhile', () => {
  const { mode, box } = renderIn({ status: 'downloading', percent: 40 });
  expect(screen.getByRole('status')).toHaveTextContent('Downloading: 40%');
  fireEvent.click(box);
  expect(mode.disable).toHaveBeenCalledOnce();
});

it('says when a failed download was for lack of internet', () => {
  const { box } = renderIn({ status: 'failed', noInternet: true });
  expect(screen.getByRole('status')).toHaveTextContent('No internet connection');
  expect(box).toHaveAttribute('aria-checked', 'false');
});

it('offers a downloaded update', () => {
  const { mode } = renderIn({ status: 'ready', updateReady: true });
  fireEvent.click(screen.getByRole('button', { name: 'Reload to update' }));
  expect(mode.applyUpdate).toHaveBeenCalledOnce();
});

it('cannot be turned on where the browser does not support it', () => {
  expect(renderIn({ status: 'unavailable' }).box).toBeDisabled();
});
