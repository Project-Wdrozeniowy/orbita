import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import FollowingList from '@/features/author-follow/FollowingList';
import { apiClient } from '@/shared/api/client/api';
import { useStore } from '@/store';
import { SIGNED_OUT, signInUser } from '@/test/session';

/**
 * The list of authors the member follows (PWDRZ-228, Figma "Author following", own profile) -> the
 * hooks -> the generated operations -> the real ApiClient. The fake server keeps the relations, so a
 * `DELETE`/`PUT` is what the next `GET /users/me/follows` returns, most recently followed first.
 */

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;
let client: QueryClient;

const READER = { id: 7, username: 'reader', displayName: 'Reader', role: 'USER', status: 'ACTIVE' };
const author = (id: number, username: string, displayName: string | null) => ({
  id,
  username,
  displayName,
  avatarUrl: null,
  role: 'USER',
});

let followed: ReturnType<typeof author>[];
/** While set, the list is not answered again: the screen lives on what it has cached. */
let holdGets = false;
const PAGE = 2;
function serve(
  fail: (method: 'put' | 'delete', username: string) => [number, unknown] | null = () => null
) {
  mock.onGet('/users/me/follows').reply((config) => {
    if (holdGets) return new Promise(() => {});
    const page = Number(config.params?.page ?? 0);
    const size = Number(config.params?.size ?? PAGE);
    const content = followed.slice(page * size, page * size + size);
    return [
      200,
      {
        content,
        page,
        size,
        totalElements: followed.length,
        totalPages: Math.ceil(followed.length / size),
        first: page === 0,
        last: (page + 1) * size >= followed.length,
      },
    ];
  });
  mock.onDelete(/\/users\/[^/]+\/follow$/).reply((config) => {
    const username = config.url!.split('/')[2];
    const failure = fail('delete', username);
    if (failure) return failure;
    followed = followed.filter((entry) => entry.username !== username);
    return [204];
  });
  mock.onPut(/\/users\/[^/]+\/follow$/).reply((config) => {
    const username = config.url!.split('/')[2];
    const failure = fail('put', username);
    if (failure) return failure;
    followed = [author(99, username, 'Back again'), ...followed];
    return [204];
  });
}

function renderList(pageSize = PAGE) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  signInUser(client, READER);
  return render(
    <QueryClientProvider client={client}>
      <FollowingList userId={READER.id} pageSize={pageSize} />
    </QueryClientProvider>
  );
}
const region = () => screen.findByRole('region', { name: 'Authors you follow' });

beforeEach(() => {
  holdGets = false;
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ ...SIGNED_OUT });
  followed = [
    author(1, 'alex_chen', 'Alex Chen'),
    author(2, 'member_02', 'Member 02'),
    author(3, 'maya_k', null),
  ];
});
afterEach(() => {
  vi.useRealTimers();
  mock.restore();
});

describe('the authors', () => {
  it('lists each author with a link to their page and an Unfollow button, and no invented date', async () => {
    serve();
    renderList(10);

    const list = within(await region());
    const link = await list.findByRole('link', { name: 'Alex Chen' });
    expect(link).toHaveAttribute('href', '/users/alex_chen');
    expect(list.getByText('@alex_chen')).toBeVisible();
    expect(list.getByRole('button', { name: 'Unfollow alex_chen' })).toBeVisible();
    // A name-less account is shown by its username.
    expect(list.getByRole('link', { name: 'maya_k' })).toHaveAttribute('href', '/users/maya_k');
    expect(list.queryByText(/member since/i)).not.toBeInTheDocument();
  });

  it('says following an author does not change discussion notifications', async () => {
    serve();
    renderList();

    expect(
      await screen.findByText('Following an author does not change your discussion notifications.')
    ).toBeVisible();
    // The way a keyboard user reaches the first author: two Tab stops per row, link then button.
    const user = userEvent.setup();
    await screen.findByRole('link', { name: 'Alex Chen' });
    await user.tab();
    expect(screen.getByRole('link', { name: 'Alex Chen' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Unfollow alex_chen' })).toHaveFocus();
  });

  it('asks only for the followed authors, never for watched discussions', async () => {
    serve();
    renderList();
    await screen.findByRole('link', { name: 'Alex Chen' });

    const urls = mock.history.get.map((call) => call.url);
    expect(urls).toContain('/users/me/follows');
    expect(urls.some((url) => url?.includes('subscriptions'))).toBe(false);
  });

  it('loads more on request, page by page', async () => {
    serve();
    renderList();
    const user = userEvent.setup();

    await screen.findByRole('link', { name: 'Alex Chen' });
    expect(screen.queryByRole('link', { name: 'maya_k' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByRole('link', { name: 'maya_k' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('says when the next page could not be loaded, and keeps the authors', async () => {
    serve();
    renderList();
    const user = userEvent.setup();
    await screen.findByRole('link', { name: 'Alex Chen' });

    mock.onGet('/users/me/follows').reply(500, {});
    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load authors. Try again.'
    );
    expect(screen.getByRole('link', { name: 'Alex Chen' })).toBeVisible();
  });
});

describe('loading, empty and failed', () => {
  it('names the loading state', async () => {
    serve();
    mock.onGet('/users/me/follows').reply(() => new Promise(() => {}));
    renderList();

    expect(await screen.findByRole('status', { name: 'Loading authors you follow' })).toBeVisible();
  });

  it('says there is nobody yet, and points to the forum', async () => {
    followed = [];
    serve();
    renderList();

    expect(
      await screen.findByText('You are not following anyone yet. Find authors in the forum.')
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Browse the forum' })).toHaveAttribute(
      'href',
      '/forum'
    );
  });

  it('says it could not load, never the server text, and retries', async () => {
    mock.onGet('/users/me/follows').replyOnce(500, { title: 'secret' });
    serve();
    renderList();
    const user = userEvent.setup();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load authors. Try again.');
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('link', { name: 'Alex Chen' })).toBeVisible();
  });
});

describe('unfollowing from the list', () => {
  it('removes the author after the server accepted, says so, and moves focus to the next author', async () => {
    serve();
    renderList();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Unfollow alex_chen' }));

    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Alex Chen' })).not.toBeInTheDocument()
    );
    expect(
      mock.history.delete.filter((call) => call.url === '/users/alex_chen/follow')
    ).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Stopped following alex_chen');
    expect(screen.getByRole('link', { name: 'Member 02' })).toHaveFocus();
  });

  it('moves focus to the heading when the last author goes', async () => {
    followed = [author(1, 'alex_chen', 'Alex Chen')];
    serve();
    renderList();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Unfollow alex_chen' }));

    await screen.findByText('You are not following anyone yet. Find authors in the forum.');
    expect(screen.getByRole('heading', { name: 'Authors you follow' })).toHaveFocus();
  });

  it('keeps the row while it is pending, and sends one request however often it is pressed', async () => {
    let release!: () => void;
    // The first handler that matches answers: the held one goes before the server's own.
    mock.onDelete('/users/alex_chen/follow').reply(
      () =>
        new Promise((resolve) => {
          release = () => {
            followed = followed.filter((entry) => entry.username !== 'alex_chen');
            resolve([204]);
          };
        })
    );
    serve();
    renderList();
    const user = userEvent.setup();

    const button = await screen.findByRole('button', { name: 'Unfollow alex_chen' });
    await user.click(button);
    await user.click(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('link', { name: 'Alex Chen' })).toBeVisible();
    expect(mock.history.delete).toHaveLength(1);
    await act(async () => release());
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Alex Chen' })).not.toBeInTheDocument()
    );
  });

  it('on failure keeps the row, says so under it, and retries', async () => {
    let broken = true;
    serve((method) => (method === 'delete' && broken ? [500, { title: 'boom' }] : null));
    renderList();
    const user = userEvent.setup();

    const button = await screen.findByRole('button', { name: 'Unfollow alex_chen' });
    await user.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not unfollow alex_chen. Try again.');
    expect(screen.queryByText('boom')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Alex Chen' })).toBeVisible();
    // The alert sits with its row, before the next author.
    expect(alert.compareDocumentPosition(screen.getByRole('link', { name: 'Member 02' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );

    broken = false;
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Alex Chen' })).not.toBeInTheDocument()
    );
    expect(screen.queryByText('Could not unfollow alex_chen. Try again.')).not.toBeInTheDocument();
  });

  it('Undo follows the author again, and the author is back in the list', async () => {
    serve();
    renderList();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Unfollow alex_chen' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    expect(mock.history.put.filter((call) => call.url === '/users/alex_chen/follow')).toHaveLength(
      1
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
    expect(await screen.findByRole('link', { name: 'Back again' })).toBeVisible();
  });

  it('Undo that fails says so and stays, and an author who is gone (404) cannot be undone', async () => {
    serve((method) => (method === 'put' ? [404, {}] : null));
    renderList();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Unfollow alex_chen' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('alex_chen is not available.');
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('the Undo is offered for five seconds, then the banner goes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve();
    renderList();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(await screen.findByRole('button', { name: 'Unfollow alex_chen' }));
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeVisible();

    await act(async () => {
      vi.advanceTimersByTime(4700);
    });
    expect(screen.getByRole('button', { name: 'Undo' })).toBeVisible();
    await act(async () => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('keeps the banners of the last three unfollows, and no more', async () => {
    followed = ['a', 'b', 'c', 'd', 'e'].map((name, index) =>
      author(index + 1, name, name.toUpperCase())
    );
    serve();
    renderList(10);
    const user = userEvent.setup();

    for (const name of ['a', 'b', 'c', 'd']) {
      await user.click(await screen.findByRole('button', { name: `Unfollow ${name}` }));
      await screen.findByText(`Stopped following ${name}`);
    }

    const banners = screen.getAllByText(/^Stopped following /).map((node) => node.textContent);
    expect(banners).toEqual(['Stopped following b', 'Stopped following c', 'Stopped following d']);
  });

  it('a failed Undo keeps its message and the banner, however long it takes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve((method) => (method === 'put' ? [500, {}] : null));
    renderList();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(await screen.findByRole('button', { name: 'Unfollow alex_chen' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not follow alex_chen. Try again.'
    );

    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });

    expect(screen.getByText('Stopped following alex_chen')).toBeVisible();
    expect(screen.getByRole('alert')).toBeVisible();
  });

  it('does not state an old empty list as the truth when it cannot be read again', async () => {
    followed = [];
    serve();
    renderList();
    await screen.findByText('You are not following anyone yet. Find authors in the forum.');

    mock.onGet('/users/me/follows').reply(500, {});
    await act(async () => {
      await client.refetchQueries({ queryKey: ['/users/me/follows'] });
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load authors. Try again.'
    );
    expect(
      screen.queryByText('You are not following anyone yet. Find authors in the forum.')
    ).not.toBeInTheDocument();
  });

  it('asks for the next page once however often Load more is pressed', async () => {
    let release!: () => void;
    mock.onGet('/users/me/follows', { params: { page: 1, size: 2 } }).reply(
      () =>
        new Promise((resolve) => {
          release = () =>
            resolve([
              200,
              {
                content: [author(3, 'maya_k', null)],
                page: 1,
                size: 2,
                totalElements: 3,
                totalPages: 2,
                first: false,
                last: true,
              },
            ]);
        })
    );
    // The first handler that matches answers: the held page goes before the server's own.
    serve();
    renderList();
    const user = userEvent.setup();

    const more = await screen.findByRole('button', { name: 'Load more' });
    await user.click(more);
    await user.click(await screen.findByRole('button', { name: 'Loading…' }));

    expect(mock.history.get.filter((call) => call.params?.page === 1)).toHaveLength(1);
    await act(async () => release());
    expect(await screen.findByRole('link', { name: 'maya_k' })).toBeVisible();
  });

  it('a failed Undo because the session ended asks to sign in again, instead of "try again"', async () => {
    serve((method) => (method === 'put' ? [401, {}] : null));
    renderList();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Unfollow alex_chen' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/sign in again/i);
    expect(within(alert).getByRole('link', { name: 'Sign in again' })).toHaveAttribute(
      'href',
      '/login'
    );
    expect(alert).not.toHaveTextContent('Could not follow');
  });

  it('does not say nobody is followed while a page that is not loaded yet may hold authors', async () => {
    followed = [author(1, 'alex_chen', 'Alex Chen'), author(2, 'member_02', 'Member 02')];
    serve();
    renderList(1);
    const user = userEvent.setup();

    const button = await screen.findByRole('button', { name: 'Unfollow alex_chen' });
    // The list is not read again (slow, or failing): page 1 is empty, page 2 is still to come.
    holdGets = true;
    await user.click(button);
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Alex Chen' })).not.toBeInTheDocument()
    );

    expect(
      screen.queryByText('You are not following anyone yet. Find authors in the forum.')
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load more' })).toBeVisible();
  });
});
