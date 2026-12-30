import { render, act, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, expect, it } from 'vitest';
import NotificationProvider from '../NotificationProvider';
import {
  startNotificationStream,
  type StreamActions,
} from '@/shared/api/websocket/notificationStream';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';
import { apiClient } from '@/shared/api/client/api';
import { useNotificationStream } from '@/shared/api/websocket/notificationStreamContext';

vi.mock('@/shared/api/websocket/notificationStream', () => ({
  startNotificationStream: vi.fn(() => ({ stop: vi.fn(), retry: vi.fn() })),
}));
vi.mock('@/shared/api/client/api', () => ({
  apiClient: {
    csrfToken: vi.fn().mockResolvedValue({ token: 'token', headerName: 'X-CSRF-TOKEN' }),
    clearCsrf: vi.fn(),
    get: vi.fn().mockResolvedValue({}),
  },
}));

beforeEach(() => {
  sessionEvents.advance();
  useStore.getState().logout();
  vi.clearAllMocks();
});
function mount() {
  const cache = new QueryClient();
  function Status() {
    return <output>{useNotificationStream().status}</output>;
  }
  const view = render(
    <QueryClientProvider client={cache}>
      <NotificationProvider>
        <Status />
      </NotificationProvider>
    </QueryClientProvider>
  );
  return { ...view, cache };
}
it('does not connect a guest and tears down synchronously on a session generation change', () => {
  const view = mount();
  expect(startNotificationStream).not.toHaveBeenCalled();
  act(() => useStore.getState().setAuthenticated());
  const actions = vi.mocked(startNotificationStream).mock.calls[0][0];
  expect(actions.signal.aborted).toBe(false);
  act(() => {
    sessionEvents.advance();
    useStore.getState().logout();
    useStore.getState().setAuthenticated();
  });
  expect(actions.signal.aborted).toBe(true);
  expect(startNotificationStream).toHaveBeenCalledTimes(2);
  act(() => actions.onStatus('unavailable'));
  expect(screen.getByText('connecting')).toBeInTheDocument();
  view.unmount();
  expect(vi.mocked(startNotificationStream).mock.results[0].value.stop).toHaveBeenCalled();
});
it('keeps the session and REST cache available when the stream fails', async () => {
  useStore.getState().setAuthenticated();
  const view = mount();
  const actions: StreamActions = vi.mocked(startNotificationStream).mock.calls[0][0];
  const invalidate = vi.spyOn(view.cache, 'invalidateQueries');
  await actions.csrf(true);
  await actions.probe(new AbortController().signal);
  await actions.refresh();
  expect(apiClient.csrfToken).toHaveBeenCalled();
  expect(apiClient.clearCsrf).toHaveBeenCalled();
  expect(apiClient.get).toHaveBeenCalledWith(
    '/ws/info',
    expect.objectContaining({ baseURL: '', skipErrorToast: true })
  );
  expect(invalidate).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: ['/notifications'] }),
    undefined
  );
  act(() => actions.onStatus('unavailable'));
  expect(screen.getByText('unavailable')).toBeInTheDocument();
  expect(useStore.getState().sessionStatus).toBe('authenticated');
  expect(actions.signal.aborted).toBe(false);
  view.unmount();
});
