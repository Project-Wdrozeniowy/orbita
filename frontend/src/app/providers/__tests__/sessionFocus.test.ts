import { QueryClient } from '@tanstack/react-query';
import { vi } from 'vitest';
import {
  authenticateSession,
  observeSessionChanges,
  reconcileSession,
  signOutSession,
} from '@/shared/auth/session';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { useStore } from '@/store';
import { currentProfile, logout } from '@/shared/api/generated/orbita.api';

/**
 * PWDRZ-251: a window-focus check is for an identity that may have changed without a signal. A
 * confirmed guest, with cross-tab signalling in place, has nothing to confirm, so refocusing the tab
 * must not read `GET /users/me` again. Authenticated tabs, an unknown state, and a browser with no
 * way to hear another tab keep a (bounded) check.
 */

vi.mock('@/shared/api/generated/orbita.api', () => ({
  currentProfile: vi.fn(),
  logout: vi.fn(),
  getCurrentProfileQueryKey: () => ['/users/me'],
  useCurrentProfile: vi.fn(),
}));
vi.mock('@/shared/api/client/api', () => ({
  apiClient: {
    clearCsrf: vi.fn(),
    csrfToken: vi.fn().mockResolvedValue({}),
    setUnauthorizedHandler: vi.fn(),
  },
}));

const alice = { id: 1, username: 'alice' } as Awaited<ReturnType<typeof currentProfile>>;
const bob = { ...alice, id: 2, username: 'bob' };
const unauthorized = { isAxiosError: true, response: { status: 401 } };
const MINUTE = 60_000;

let client: QueryClient;
let stop: () => void;
const cached = () => client.getQueryData<typeof alice>(currentUserQueryKey);
const focus = () => window.dispatchEvent(new Event('focus'));
const reads = () => vi.mocked(currentProfile).mock.calls.length;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** Another tab announced a session change, through the storage fallback. */
const announce = (type: 'changing' | 'settled') =>
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: 'orbita-session-change',
      newValue: JSON.stringify({ type, nonce: Math.random() }),
    })
  );

function observe() {
  stop?.();
  stop = observeSessionChanges(client);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('BroadcastChannel', undefined);
  vi.clearAllMocks();
  sessionEvents.advance();
  useStore.getState().logout();
  vi.mocked(logout).mockResolvedValue(undefined);
  client = new QueryClient();
  observe();
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a confirmed guest', () => {
  it('does not read the profile again however often the tab regains focus', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();
    expect(useStore.getState().sessionStatus).toBe('guest');
    expect(reads()).toBe(1);

    for (let index = 0; index < 5; index += 1) {
      focus();
      await settle();
    }

    expect(reads()).toBe(1);
    expect(useStore.getState().sessionStatus).toBe('guest');
  });

  it('stays quiet however long the tab has been a guest, because another tab would have said so', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();

    vi.setSystemTime(Date.now() + 3 * 60 * MINUTE);
    focus();
    await settle();

    expect(reads()).toBe(1);
  });

  it('hears other tabs through a BroadcastChannel too, even with storage that refuses', async () => {
    vi.stubGlobal(
      'BroadcastChannel',
      vi.fn(function () {
        return { onmessage: null, postMessage: vi.fn(), close: vi.fn() };
      })
    );
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    observe();
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();

    vi.setSystemTime(Date.now() + 3 * 60 * MINUTE);
    focus();
    await settle();

    expect(reads()).toBe(1);
  });

  it('does not count storage as a way to hear other tabs when it cannot be written', async () => {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();

    vi.setSystemTime(Date.now() + 6 * MINUTE);
    focus();

    await vi.waitFor(() => expect(reads()).toBe(2));
  });

  it('reads nothing on focus after a confirmed sign-out either', async () => {
    useStore.getState().setAuthenticated();
    client.setQueryData(currentUserQueryKey, alice);
    await signOutSession();
    expect(useStore.getState().sessionStatus).toBe('guest');

    focus();
    await settle();

    expect(reads()).toBe(0);
  });

  it('still learns of a sign-in in another tab, through the signal, and checks on focus from then on', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();
    focus();
    await settle();
    expect(reads()).toBe(1);

    vi.mocked(currentProfile).mockResolvedValue(alice);
    announce('changing');
    announce('settled');
    await vi.waitFor(() => expect(cached()).toEqual(alice));
    expect(useStore.getState().sessionStatus).toBe('authenticated');

    // Signed in now: the focus check is the expiry check again.
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    const before = reads();
    focus();
    await vi.waitFor(() => expect(useStore.getState().sessionStatus).toBe('guest'));
    expect(reads()).toBe(before + 1);
  });

  it('reads once when the page comes back from the back/forward cache, and not for an ordinary pageshow', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();
    expect(reads()).toBe(1);

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await settle();
    expect(reads()).toBe(1);

    vi.mocked(currentProfile).mockResolvedValue(alice);
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await vi.waitFor(() => expect(cached()).toEqual(alice));
    expect(reads()).toBe(2);
  });
});

describe('a confirmed guest in a browser that cannot hear another tab', () => {
  beforeEach(() => {
    // No BroadcastChannel, and storage that refuses: nothing can announce a sign-in elsewhere.
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    observe();
  });

  it('checks on focus, but at most once in five minutes', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();
    expect(reads()).toBe(1);

    focus();
    await settle();
    expect(reads()).toBe(1);

    vi.setSystemTime(Date.now() + 4 * MINUTE);
    focus();
    await settle();
    expect(reads()).toBe(1);

    vi.setSystemTime(Date.now() + 2 * MINUTE);
    focus();
    await vi.waitFor(() => expect(reads()).toBe(2));
    // That check was a confirmation: the next five minutes are quiet again.
    await settle();
    focus();
    await settle();
    focus();
    await settle();
    expect(reads()).toBe(2);
  });

  it('keeps counting from the last confirmation while other parts of the store change', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();
    expect(reads()).toBe(1);

    // The consent slice syncs on focus and the UI slice changes as people use the page: none of that
    // is the server saying there is still no session.
    vi.setSystemTime(Date.now() + 4 * MINUTE);
    useStore.setState({});
    vi.setSystemTime(Date.now() + 2 * MINUTE);
    useStore.setState({});
    focus();

    await vi.waitFor(() => expect(reads()).toBe(2));
  });

  it('does not look at once for a tab that was already a guest when it began to watch', async () => {
    // Long after anything an earlier test did: only the moment it began to watch can be the start.
    vi.setSystemTime(Date.now() + 60 * MINUTE);
    observe();

    focus();
    await settle();

    expect(reads()).toBe(0);
  });

  it('finds a sign-in made elsewhere when the bound has passed', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();

    vi.setSystemTime(Date.now() + 6 * MINUTE);
    vi.mocked(currentProfile).mockResolvedValue(bob);
    focus();

    await vi.waitFor(() => expect(cached()).toEqual(bob));
    expect(useStore.getState().sessionStatus).toBe('authenticated');
  });
});

describe('the checks that stay', () => {
  it('an authenticated tab checks on every focus, and sees an expiry, an account change and a revocation', async () => {
    useStore.getState().setAuthenticated();
    client.setQueryData(currentUserQueryKey, alice);
    vi.mocked(currentProfile).mockResolvedValue(alice);

    focus();
    await vi.waitFor(() => expect(reads()).toBe(1));
    await settle();
    focus();
    await vi.waitFor(() => expect(reads()).toBe(2));
    await settle();
    expect(cached()).toEqual(alice);

    vi.mocked(currentProfile).mockResolvedValue(bob);
    focus();
    await vi.waitFor(() => expect(cached()).toEqual(bob));

    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    focus();
    await vi.waitFor(() => expect(useStore.getState().sessionStatus).toBe('guest'));
  });

  it('a tab whose session could not be verified checks on focus, to recover', async () => {
    vi.mocked(currentProfile).mockRejectedValueOnce(new Error('network'));
    await reconcileSession();
    expect(useStore.getState().sessionStatus).toBe('error');
    expect(reads()).toBe(1);

    vi.mocked(currentProfile).mockResolvedValue(alice);
    focus();
    await vi.waitFor(() => expect(cached()).toEqual(alice));
    expect(reads()).toBe(2);
  });

  it('an explicit login from a guest tab is never held back by the guest rule', async () => {
    vi.mocked(currentProfile).mockRejectedValue(unauthorized);
    await reconcileSession();
    vi.mocked(currentProfile).mockResolvedValue(alice);

    await expect(authenticateSession(vi.fn().mockResolvedValue(undefined))).resolves.toEqual(alice);
    expect(useStore.getState().sessionStatus).toBe('authenticated');
  });
});

describe('checks that overlap', () => {
  it('share one read: several focus events while a check is on its way ask once', async () => {
    useStore.getState().setAuthenticated();
    client.setQueryData(currentUserQueryKey, alice);
    let finish!: (user: typeof alice) => void;
    vi.mocked(currentProfile).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      })
    );

    focus();
    focus();
    focus();
    await settle();
    expect(reads()).toBe(1);

    finish(alice);
    await vi.waitFor(() => expect(cached()).toEqual(alice));
    await settle();
    // Settled: the next focus is a new check.
    vi.mocked(currentProfile).mockResolvedValue(alice);
    focus();
    await vi.waitFor(() => expect(reads()).toBe(2));
  });

  it('a focus during the first session check asks nothing more', async () => {
    let finish!: () => void;
    vi.mocked(currentProfile).mockReturnValue(
      new Promise((_resolve, reject) => {
        finish = () => reject(unauthorized);
      })
    );

    const bootstrap = reconcileSession();
    focus();
    focus();
    await settle();
    expect(reads()).toBe(1);

    finish();
    await bootstrap;
    expect(useStore.getState().sessionStatus).toBe('guest');
    expect(reads()).toBe(1);
  });

  it('a check that is superseded by a real change does not stop the next one from reading', async () => {
    useStore.getState().setAuthenticated();
    client.setQueryData(currentUserQueryKey, alice);
    vi.mocked(currentProfile).mockReturnValue(new Promise(() => {}));
    focus();
    await settle();
    expect(reads()).toBe(1);

    // Another tab signs out and in: a new generation, so a new, explicit read.
    vi.mocked(currentProfile).mockResolvedValue(bob);
    announce('changing');
    announce('settled');

    await vi.waitFor(() => expect(cached()).toEqual(bob));
    expect(reads()).toBe(2);
  });
});
