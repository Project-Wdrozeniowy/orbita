import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { apiClient } from '@/shared/api/client/api';
import { StaleAnswerError, isStaleAnswer } from '@/shared/api/forum/useSetSubscription';
import {
  getGetFollowStateQueryKey,
  getListFollowedAuthorsQueryKey,
} from '@/shared/api/generated/orbita.api';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { useSetFollow } from '@/shared/api/profile/useSetFollow';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';
import { SIGNED_OUT, signInUser } from '@/test/session';

vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

const URL = '/users/alex/follow';
const STATE_KEY = [...getGetFollowStateQueryKey('alex'), { viewer: 'reader' }];
const LIST_KEY = [...getListFollowedAuthorsQueryKey(), 7, 20];
const READER = { id: 7, username: 'reader', displayName: 'Reader', role: 'USER', status: 'ACTIVE' };
const author = (username: string) => ({
  id: username.length,
  username,
  displayName: username,
  avatarUrl: null,
  role: 'USER',
});
const listOf = (names: string[]) => ({
  pages: [
    {
      content: names.map(author),
      page: 0,
      size: 20,
      totalElements: names.length,
      totalPages: 1,
      first: true,
      last: true,
    },
  ],
  pageParams: [0],
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  signInUser(client, READER);
  client.setQueryData(STATE_KEY, { following: false });
  client.setQueryData(LIST_KEY, listOf(['alex', 'bea']));
});
afterEach(() => {
  mock.restore();
  useStore.setState({ ...SIGNED_OUT });
});

describe('what a confirmed change writes', () => {
  it('follow: the relation reads true at once, and the lists are marked old', async () => {
    mock.onPut(URL).reply(204);
    const { result } = renderHook(() => useSetFollow('alex'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true);
    });

    expect(client.getQueryData(STATE_KEY)).toEqual({ following: true });
    expect(client.getQueryState(LIST_KEY)?.isInvalidated).toBe(true);
  });

  it('unfollow: the relation reads false, the author leaves the cached list, and the total goes down', async () => {
    client.setQueryData(STATE_KEY, { following: true });
    mock.onDelete(URL).reply(204);
    const { result } = renderHook(() => useSetFollow('alex'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(false);
    });

    expect(client.getQueryData(STATE_KEY)).toEqual({ following: false });
    const data = client.getQueryData<ReturnType<typeof listOf>>(LIST_KEY)!;
    expect(data.pages[0].content.map((entry) => entry.username)).toEqual(['bea']);
    expect(data.pages[0].totalElements).toBe(1);
  });

  it('a failure writes nothing', async () => {
    mock.onPut(URL).reply(500, {});
    const { result } = renderHook(() => useSetFollow('alex'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });

    expect(client.getQueryData(STATE_KEY)).toEqual({ following: false });
    expect(client.getQueryState(LIST_KEY)?.isInvalidated).toBe(false);
  });
});

describe('an answer that arrives for another session', () => {
  async function answerAfter(change: () => void) {
    let release: (() => void) | undefined;
    mock.onPut(URL).reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    const { result } = renderHook(() => useSetFollow('alex'), { wrapper });
    let outcome: unknown;
    await act(async () => {
      const pending = result.current.mutateAsync(true).catch((error: unknown) => (outcome = error));
      await waitFor(() => expect(release).toBeTypeOf('function'));
      change();
      release?.();
      await pending;
    });
    return outcome;
  }

  it('after the account changed (same session) is dropped and rejected as stale', async () => {
    const outcome = await answerAfter(() =>
      client.setQueryData(currentUserQueryKey, { ...READER, id: 8, username: 'other' })
    );

    expect(outcome).toBeInstanceOf(StaleAnswerError);
    expect(isStaleAnswer(outcome)).toBe(true);
    expect(client.getQueryData(STATE_KEY)).toEqual({ following: false });
  });

  it('after the session was replaced (a new generation) is dropped and rejected as stale', async () => {
    const outcome = await answerAfter(() => sessionEvents.advance());

    expect(isStaleAnswer(outcome)).toBe(true);
    expect(client.getQueryData(STATE_KEY)).toEqual({ following: false });
  });

  it('after sign-out is dropped and rejected as stale', async () => {
    const outcome = await answerAfter(() => useStore.setState({ ...SIGNED_OUT }));

    expect(outcome).toBeInstanceOf(StaleAnswerError);
    expect(client.getQueryData(STATE_KEY)).toEqual({ following: false });
  });
});

describe('an author who is gone (404)', () => {
  it('asks the public page, the relation and the lists to be read again', async () => {
    mock.onPut(URL).reply(404, {});
    const { result } = renderHook(() => useSetFollow('alex'), { wrapper });
    client.setQueryData(['/users/alex'], { username: 'alex' });

    await act(async () => {
      await result.current.mutateAsync(true).catch(() => undefined);
    });

    expect(client.getQueryState(['/users/alex'])?.isInvalidated).toBe(true);
    expect(client.getQueryState(STATE_KEY)?.isInvalidated).toBe(true);
    expect(client.getQueryState(LIST_KEY)?.isInvalidated).toBe(true);
  });
});
