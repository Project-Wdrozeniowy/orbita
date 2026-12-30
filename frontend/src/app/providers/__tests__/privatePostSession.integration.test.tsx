import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import AuthProvider from '@/app/providers/AuthProvider';
import QueryProvider from '@/app/providers/QueryProvider';
import PostPage from '@/pages/post/ui/PostPage';
import { apiClient } from '@/shared/api/client/api';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';
import { reconcileSession, signOutSession } from '@/shared/auth/session';
import { useStore } from '@/store';

/**
 * PWDRZ-245: a private publication (a draft, a withdrawn post) is shown to its author only. When the
 * viewer's session ends or changes, the open page must stop showing what only the author may see,
 * without a reload. PostPage -> hooks -> the real ApiClient, under the real QueryProvider and
 * AuthProvider, driven by the real session functions. Only the network is faked, and it answers as
 * the API documents: the author gets the draft (200), a guest or another member gets a 404.
 */

vi.mock('@tanstack/react-query-devtools', () => ({ ReactQueryDevtools: () => null }));
vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useParams: () => ({ slug: 'demo-3-8' }),
    useLocation: () => ({
      pathname: '/forum/demo-3-8',
      search: '',
      hash: '',
      state: null,
      key: 't',
    }),
    useNavigate: () => vi.fn(),
  })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const OWNER = {
  id: 1,
  username: 'demo_ben',
  displayName: 'Ben Demo',
  role: 'USER',
  status: 'ACTIVE',
};
const OTHER = {
  id: 2,
  username: 'demo_eve',
  displayName: 'Eve Demo',
  role: 'USER',
  status: 'ACTIVE',
};
const TITLE = 'A draft only its author may read';
const BODY = 'The private body of the draft.';
const DRAFT: PostDto = {
  id: 38,
  slug: 'demo-3-8',
  title: TITLE,
  content: BODY,
  author: { id: 1, username: 'demo_ben', displayName: 'Ben Demo', avatarUrl: null, role: 'USER' },
  category: null,
  commentCount: 0,
  createdAt: '2026-11-18T10:00:00Z',
  updatedAt: '2026-11-18T10:00:00Z',
  lastActivityAt: '2026-11-18T10:00:00Z',
  myVote: null,
  pinned: false,
  status: 'DRAFT',
  subscribed: false,
  tags: [],
  viewCount: 0,
  voteScore: 0,
};

let http: MockAdapter;
/** Who the fake server sees: the cookie of the request, as the API would. */
let account: typeof OWNER | typeof OTHER | null;
let post: PostDto;
/**
 * While set, the next read of the post is held: the server decides its answer when the request
 * arrives (by the cookie it carries), and delivers it only when the test calls `release`.
 */
let hold = false;
/** While set, the next read of the comments answers 401 and the session is gone (it expired). */
let expire = false;
let release: (() => void) | undefined;

function serve() {
  http.onGet('/users/me').reply(() => (account ? [200, account] : [401, {}]));
  http.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  http.onPost('/auth/logout').reply(() => {
    account = null;
    return [204];
  });
  http.onGet('/forum/posts/demo-3-8').reply(() => {
    // The owner reads a draft; everyone else gets the one neutral 404.
    const answer: [number, unknown] =
      post.status === 'DRAFT' && account?.id !== post.author.id ? [404, {}] : [200, post];
    if (!hold) return answer;
    hold = false;
    return new Promise((resolve) => {
      release = () => resolve(answer);
    });
  });
  http.onGet('/forum/posts/demo-3-8/comments').reply(() => {
    if (expire) {
      expire = false;
      account = null;
      return [401, {}];
    }
    return [
      200,
      { content: [], first: true, last: true, page: 0, size: 20, totalElements: 0, totalPages: 0 },
    ];
  });
  http.onGet('/forum/posts/demo-3-8/subscription').reply(200, { state: 'NOT_WATCHING' });
  http.onPost('/forum/posts/demo-3-8/openings').reply(204);
}

function mount() {
  return render(
    <QueryProvider>
      <AuthProvider>
        <PostPage />
      </AuthProvider>
    </QueryProvider>
  );
}
const postRequests = () => http.history.get.filter((call) => call.url === '/forum/posts/demo-3-8');
const nothingPrivateOnScreen = () => {
  expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  expect(screen.queryByText(BODY)).not.toBeInTheDocument();
  expect(screen.queryByText('Ben Demo')).not.toBeInTheDocument();
  expect(screen.queryByText('draft')).not.toBeInTheDocument();
  expect(document.title).not.toContain(TITLE);
};

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', undefined);
  useStore.getState().logout();
  apiClient.clearCsrf();
  http = new MockAdapter((apiClient as unknown as { client: AxiosInstance }).client);
  account = OWNER;
  post = DRAFT;
  hold = false;
  expire = false;
  release = undefined;
  document.title = 'Post · Orbita';
  serve();
});
afterEach(() => {
  cleanup();
  http.restore();
  vi.unstubAllGlobals();
});

describe('the author signs out on an open draft', () => {
  it('stops showing the draft, its author and its tab title at once, without a reload', async () => {
    mount();
    expect(await screen.findByRole('heading', { level: 1, name: TITLE })).toBeVisible();
    expect(screen.getByText(BODY)).toBeVisible();
    expect(screen.getByText('draft')).toBeVisible();
    expect(document.title).toBe(`${TITLE} · Orbita`);

    await act(async () => {
      await signOutSession();
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Post not found' })).toBeVisible();
    nothingPrivateOnScreen();
    // The page asked again as the guest, and was refused.
    expect(postRequests().length).toBeGreaterThanOrEqual(2);
  });
});

const notFound = () => screen.findByRole('heading', { level: 1, name: 'Post not found' });
const draftShown = () => screen.findByRole('heading', { level: 1, name: TITLE });

describe('the session ends or changes in another way', () => {
  it('another tab signs out: the draft goes when this tab learns of it', async () => {
    mount();
    await draftShown();

    await act(async () => {
      account = null;
      for (const type of ['changing', 'settled']) {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'orbita-session-change',
            newValue: JSON.stringify({ type, nonce: Math.random() }),
          })
        );
      }
    });

    expect(await notFound()).toBeVisible();
    nothingPrivateOnScreen();
  });

  it('the session expired (a 401 from the API): the draft goes without a reload', async () => {
    expire = true;
    mount();

    expect(await notFound()).toBeVisible();
    nothingPrivateOnScreen();
    await waitFor(() => expect(useStore.getState().sessionStatus).toBe('guest'));
  });

  it('a focus check finds the session gone: the draft goes', async () => {
    mount();
    await draftShown();

    await act(async () => {
      account = null;
      await reconcileSession(true);
    });

    expect(await notFound()).toBeVisible();
    nothingPrivateOnScreen();
  });

  it('another member took over the session: they get the unavailable page, never the draft', async () => {
    mount();
    await draftShown();

    await act(async () => {
      account = OTHER;
      await reconcileSession(true);
    });

    expect(await notFound()).toBeVisible();
    nothingPrivateOnScreen();
  });
});

describe('when the session cannot be verified', () => {
  it('a sign-out that fails does not hand the draft to a user the page treats as a guest', async () => {
    http.onPost('/auth/logout').reply(500, {});
    mount();
    await draftShown();

    await act(async () => {
      await signOutSession().catch(() => undefined);
    });

    // The identity is unknown (the cookie may still be the author's): nothing private is shown, and
    // nothing is asked under that doubt.
    await waitFor(() => expect(useStore.getState().sessionStatus).toBe('error'));
    nothingPrivateOnScreen();
    expect(postRequests()).toHaveLength(1);

    // The user retries the session check; the author is still signed in, so the draft is theirs again.
    await act(async () => {
      screen.getByRole('button', { name: 'Retry session check' }).click();
    });
    expect(await draftShown()).toBeVisible();
  });
});

describe('a delayed answer of the previous session', () => {
  it('cannot bring the draft back after sign-out', async () => {
    hold = true;
    mount();
    await waitFor(() => expect(postRequests()).toHaveLength(1));

    await act(async () => {
      await signOutSession();
    });
    // The author's answer arrives after the author has left.
    await act(async () => {
      release?.();
    });

    expect(await notFound()).toBeVisible();
    nothingPrivateOnScreen();
  });

  it('cannot show the draft to the member who took over', async () => {
    mount();
    await draftShown();
    // A refresh under the author's cookie is on its way when another member takes over.
    hold = true;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });
    await waitFor(() => expect(postRequests()).toHaveLength(2));
    await act(async () => {
      account = OTHER;
      await reconcileSession(true);
    });
    await act(async () => {
      release?.();
    });

    expect(await notFound()).toBeVisible();
    nothingPrivateOnScreen();
  });
});

describe('what must keep working', () => {
  it('a public post stays readable after sign-out (read again as a guest)', async () => {
    post = { ...DRAFT, status: 'PUBLISHED', title: 'A public post' };
    mount();
    expect(await screen.findByRole('heading', { level: 1, name: 'A public post' })).toBeVisible();

    await act(async () => {
      await signOutSession();
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'A public post' })).toBeVisible();
    expect(screen.getByText(BODY)).toBeVisible();
    expect(document.title).toBe('A public post · Orbita');
  });

  it('the author who signs in on the unavailable page gets the draft', async () => {
    account = null;
    mount();
    expect(await notFound()).toBeVisible();

    await act(async () => {
      account = OWNER;
      await reconcileSession();
    });

    expect(await draftShown()).toBeVisible();
    expect(screen.getByText(BODY)).toBeVisible();
  });

  it('a guest and another member get the unavailable page on a fresh load', async () => {
    account = null;
    const first = mount();
    expect(await notFound()).toBeVisible();
    first.unmount();

    useStore.getState().logout();
    account = OTHER;
    mount();
    expect(await notFound()).toBeVisible();
    nothingPrivateOnScreen();
  });
});
