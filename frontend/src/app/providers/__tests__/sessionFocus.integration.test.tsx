import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import AuthProvider from '@/app/providers/AuthProvider';
import QueryProvider from '@/app/providers/QueryProvider';
import { apiClient } from '@/shared/api/client/api';
import { useStore } from '@/store';

/**
 * PWDRZ-251, through the real AuthProvider and ApiClient: a fresh page reads `GET /users/me` once to
 * restore the session; a 401 settles the guest without any error banner; and from then on the tab
 * regaining focus asks nothing, while a signed-in tab keeps asking (expiry, revocation).
 */

vi.mock('@tanstack/react-query-devtools', () => ({ ReactQueryDevtools: () => null }));

let http: MockAdapter;
let account: { id: number; username: string } | null;
const profileReads = () => http.history.get.filter((call) => call.url === '/users/me');
const focus = () => window.dispatchEvent(new Event('focus'));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function mount() {
  return render(
    <QueryProvider>
      <AuthProvider>
        <p>The page</p>
      </AuthProvider>
    </QueryProvider>
  );
}

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', undefined);
  useStore.getState().logout();
  apiClient.clearCsrf();
  http = new MockAdapter((apiClient as unknown as { client: AxiosInstance }).client);
  account = null;
  http.onGet('/users/me').reply(() => (account ? [200, account] : [401, {}]));
  http.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
});
afterEach(() => {
  cleanup();
  http.restore();
  vi.unstubAllGlobals();
});

describe('a guest', () => {
  it('reads the profile once to restore the session, settles as a guest without a banner, and is left alone on refocus', async () => {
    mount();

    expect(await screen.findByText('The page')).toBeVisible();
    await waitFor(() => expect(useStore.getState().sessionStatus).toBe('guest'));
    expect(profileReads()).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    for (let index = 0; index < 4; index += 1) {
      await act(async () => {
        focus();
        await settle();
      });
    }

    expect(profileReads()).toHaveLength(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(useStore.getState().sessionStatus).toBe('guest');
  });
});

describe('a signed-in tab', () => {
  it('still checks on focus, and drops the identity when the session has been revoked', async () => {
    account = { id: 1, username: 'alice' };
    mount();
    await screen.findByText('The page');
    await waitFor(() => expect(useStore.getState().sessionStatus).toBe('authenticated'));
    expect(profileReads()).toHaveLength(1);

    await act(async () => {
      focus();
      await settle();
    });
    expect(profileReads()).toHaveLength(2);
    expect(useStore.getState().sessionStatus).toBe('authenticated');

    // The server revokes it (expiry, a password change elsewhere): the next focus finds out.
    account = null;
    await act(async () => {
      focus();
      await settle();
    });
    await waitFor(() => expect(useStore.getState().sessionStatus).toBe('guest'));
    expect(profileReads()).toHaveLength(3);

    // And from then on the guest is left alone again.
    await act(async () => {
      focus();
      await settle();
    });
    expect(profileReads()).toHaveLength(3);
  });
});
