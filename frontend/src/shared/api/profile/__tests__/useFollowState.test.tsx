import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { apiClient } from '@/shared/api/client/api';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { useFollowState } from '@/shared/api/profile/useFollowState';
import { useStore } from '@/store';
import { SIGNED_IN, SIGNED_OUT, signInUser } from '@/test/session';

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;
const READER = { id: 1, username: 'reader', displayName: 'Reader', role: 'USER', status: 'ACTIVE' };
const OTHER = { id: 2, username: 'other', displayName: 'Other', role: 'USER', status: 'ACTIVE' };

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const asked = () => mock.history.get.filter((call) => call.url === '/users/alex/follow');

beforeEach(() => {
  mock = new MockAdapter(axiosInstance);
  mock.onGet('/users/alex/follow').reply(200, { following: true });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => mock.restore());

describe('when the relation is asked for', () => {
  it('never for a guest', async () => {
    const { result } = renderHook(() => useFollowState('alex'), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
    expect(asked()).toHaveLength(0);
  });

  it('not while the account is unknown (a session without its profile), and not for no one', async () => {
    useStore.setState({ ...SIGNED_IN });
    const unknown = renderHook(() => useFollowState('alex'), { wrapper });
    const nobody = renderHook(() => useFollowState(''), { wrapper });

    expect(unknown.result.current.fetchStatus).toBe('idle');
    expect(nobody.result.current.fetchStatus).toBe('idle');
    expect(asked()).toHaveLength(0);
  });

  it('for a member, once, and the entry is the viewer’s own', async () => {
    signInUser(client, READER);
    const { result } = renderHook(() => useFollowState('alex'), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual({ following: true }));
    expect(asked()).toHaveLength(1);
    const keys = client
      .getQueryCache()
      .findAll({ queryKey: ['/users/alex/follow'] })
      .map((query) => query.queryKey);
    expect(keys).toEqual([['/users/alex/follow', { viewer: 'reader' }]]);
  });
});

describe('another account', () => {
  it('never reads the entry of the previous one, even while its own answer is on its way', async () => {
    signInUser(client, READER);
    const first = renderHook(() => useFollowState('alex'), { wrapper });
    await waitFor(() => expect(first.result.current.data).toEqual({ following: true }));
    first.unmount();

    // The next account's answer is held; what is on screen must not be the reader's.
    mock.onGet('/users/alex/follow').reply(() => new Promise(() => {}));
    client.setQueryData(currentUserQueryKey, OTHER);
    const second = renderHook(() => useFollowState('alex'), { wrapper });

    expect(second.result.current.data).toBeUndefined();
  });
});
