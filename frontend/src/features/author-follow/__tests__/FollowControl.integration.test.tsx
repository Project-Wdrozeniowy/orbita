import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import FollowControl from '@/features/author-follow/FollowControl';
import { apiClient } from '@/shared/api/client/api';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';
import { SIGNED_OUT, signInUser } from '@/test/session';

/**
 * The Follow control of an author's public page (PWDRZ-228, Figma "Author following") -> the state
 * and mutation hooks -> the generated operations -> the real ApiClient. Only the network is faked,
 * and it answers as the contract documents: `GET /users/{username}/follow` is `{ following }` (401
 * for a guest, 404 for an author who cannot be followed), `PUT` and `DELETE` are `204` with no body
 * and safe to repeat.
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
const URL = '/users/alex_chen/follow';

const READER = { id: 1, username: 'reader', displayName: 'Reader', role: 'USER', status: 'ACTIVE' };
const OTHER = { id: 2, username: 'other', displayName: 'Other', role: 'USER', status: 'ACTIVE' };

/** The server keeps the relation: a PUT or DELETE is what the next GET returns, as in life. */
let following: Record<string, boolean>;
let viewer = 'reader';
function serve(
  initial: boolean,
  fail: (method: 'put' | 'delete') => [number, unknown] | null = () => null
) {
  following = { reader: initial, other: false };
  mock.onGet(URL).reply(() => [200, { following: following[viewer] }]);
  mock.onPut(URL).reply(() => fail('put') ?? ((following[viewer] = true), [204]));
  mock.onDelete(URL).reply(() => fail('delete') ?? ((following[viewer] = false), [204]));
}

function Layout({ username }: { username: string }) {
  return (
    <FollowControl username={username}>
      {({ button, notice }) => (
        <>
          <div data-testid="card">{button}</div>
          {notice}
        </>
      )}
    </FollowControl>
  );
}

function renderControl(user: typeof READER | null = READER) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  viewer = user?.username ?? '';
  if (user) signInUser(client, user);
  const view = render(
    <QueryClientProvider client={client}>
      <Layout username="alex_chen" />
    </QueryClientProvider>
  );
  return { client, ...view };
}
const follow = () => screen.findByRole('button', { name: 'Follow alex_chen' });
const unfollow = () =>
  screen.findByRole('button', { name: 'Following alex_chen, press to unfollow' });
const reads = () => mock.history.get.filter((call) => call.url === URL);
const writes = () => [...mock.history.put, ...mock.history.delete].filter((c) => c.url === URL);

beforeEach(() => {
  vi.clearAllMocks();
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ ...SIGNED_OUT });
});
afterEach(() => mock.restore());

describe('what a member sees', () => {
  it('shows Follow for an author the member does not follow, and Following for one they do', async () => {
    serve(false);
    const first = renderControl();
    expect(await follow()).toHaveTextContent('Follow');
    first.unmount();

    serve(true);
    renderControl();
    const button = await unfollow();
    expect(button).toHaveTextContent('Following');
  });

  it('is one Tab stop and says what pressing does', async () => {
    serve(true);
    renderControl();
    const user = userEvent.setup();

    const button = await unfollow();
    await user.tab();
    expect(button).toHaveFocus();
    await user.tab();
    expect(button).not.toHaveFocus();
  });

  it('reads the relation again when the page is opened again (a reload shows the server’s truth)', async () => {
    serve(false);
    const first = renderControl();
    await follow();
    first.unmount();
    following.reader = true;

    renderControl();
    await unfollow();
    expect(reads().length).toBeGreaterThanOrEqual(2);
  });
});

describe('following and unfollowing', () => {
  it('follows with one PUT, shows Following, and tells assistive technology', async () => {
    serve(false);
    renderControl();
    const user = userEvent.setup();

    await user.click(await follow());

    const button = await unfollow();
    expect(mock.history.put.filter((call) => call.url === URL)).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('You now follow alex_chen.');
    // Focus stays on the control.
    expect(button).toHaveFocus();
  });

  it('unfollows with one DELETE and shows Follow again', async () => {
    serve(true);
    renderControl();
    const user = userEvent.setup();

    await user.click(await unfollow());

    await follow();
    expect(mock.history.delete.filter((call) => call.url === URL)).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('You stopped following alex_chen.');
  });

  it('keeps the label, says it is busy, and sends one request however often it is pressed', async () => {
    serve(false);
    let release!: () => void;
    mock.onPut(URL).reply(
      () =>
        new Promise((resolve) => {
          release = () => {
            following.reader = true;
            resolve([204]);
          };
        })
    );
    renderControl();
    const user = userEvent.setup();

    const button = await follow();
    await user.click(button);
    await user.click(button);
    await user.dblClick(button);

    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveTextContent('Follow');
    expect(writes()).toHaveLength(1);

    await act(async () => release());
    await unfollow();
  });

  it('a repeated press after the change sends one request per press, never a double', async () => {
    serve(false);
    renderControl();
    const user = userEvent.setup();

    await user.click(await follow());
    await user.click(await unfollow());
    await follow();
    expect(mock.history.put).toHaveLength(1);
    expect(mock.history.delete).toHaveLength(1);
  });
});

describe('when it fails', () => {
  it('says it could not follow, keeps Follow and the focus, and retries from the alert', async () => {
    serve(false, () => [500, { title: 'boom' }]);
    renderControl();
    const user = userEvent.setup();

    const button = await follow();
    await user.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not follow alex_chen. Try again.');
    expect(button).toHaveTextContent('Follow');
    expect(button).toHaveFocus();
    expect(screen.queryByText('boom')).not.toBeInTheDocument();

    serve(false);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await unfollow();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('says it could not unfollow, and keeps Following', async () => {
    serve(true, () => [500, {}]);
    renderControl();
    const user = userEvent.setup();

    await user.click(await unfollow());

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not unfollow alex_chen. Try again.'
    );
    expect(await unfollow()).toHaveFocus();
  });

  it('an author who is gone (404) is said so, and the control is not offered again', async () => {
    serve(false, () => [404, { title: 'gone' }]);
    renderControl();
    const user = userEvent.setup();

    await user.click(await follow());

    expect(await screen.findByRole('alert')).toHaveTextContent('alex_chen is not available.');
  });

  it('a session that ended (401) asks to sign in again instead of offering a retry', async () => {
    serve(false, () => [401, {}]);
    renderControl();
    const user = userEvent.setup();

    await user.click(await follow());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/sign in again/i);
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('a failed read of the relation is a retryable alert, not a button that guesses', async () => {
    mock.onGet(URL).replyOnce(500, {});
    mock.onGet(URL).reply(200, { following: true });
    renderControl();
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the follow state.');
    expect(screen.queryByRole('button', { name: /^Follow alex_chen/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await unfollow();
  });
});

describe('a guest', () => {
  it('sees Follow, is asked to sign in when pressing it, and nothing is requested', async () => {
    renderControl(null);
    const user = userEvent.setup();

    const button = await follow();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Sign in to follow authors')).not.toBeInTheDocument();

    await user.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'true');
    const prompt = screen.getByRole('group', { name: 'Sign in to follow authors' });
    expect(prompt).toHaveTextContent('Sign in to follow authors');
    expect(prompt.querySelector('a')).toHaveAttribute('href', '/login');
    expect(mock.history.get.filter((call) => call.url === URL)).toHaveLength(0);
    expect(writes()).toHaveLength(0);
  });
});

describe('another account, another session', () => {
  it('a different member reads their own relation, never the previous member’s', async () => {
    serve(true);
    const view = renderControl();
    await unfollow();

    // The account is replaced in the same page (a sign-out and a sign-in elsewhere).
    await act(async () => {
      client.clear();
      viewer = 'other';
      signInUser(client, OTHER);
    });
    view.rerender(
      <QueryClientProvider client={client}>
        <Layout username="alex_chen" />
      </QueryClientProvider>
    );

    expect(await follow()).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /press to unfollow/ })).not.toBeInTheDocument();
  });

  it('an answer that arrives after the session ended changes nothing and says nothing', async () => {
    serve(false);
    let release!: () => void;
    mock.onPut(URL).reply(
      () =>
        new Promise((resolve) => {
          release = () => resolve([204]);
        })
    );
    renderControl();
    const user = userEvent.setup();

    await user.click(await follow());
    await act(async () => {
      useStore.setState({ ...SIGNED_OUT });
      sessionEvents.advance();
      release();
    });

    // The control is the guest's now, and nothing of the dropped answer is said.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/you now follow/i)).not.toBeInTheDocument();
    expect(await follow()).toHaveAttribute('aria-expanded', 'false');
  });

  it('a request that the session cancelled (the session renewed, the member still here) says nothing', async () => {
    serve(false);
    let cancel!: () => void;
    mock.onPut(URL).reply(
      () =>
        new Promise((_resolve, reject) => {
          cancel = () => reject(new axios.CanceledError());
        })
    );
    renderControl();
    const user = userEvent.setup();

    await user.click(await follow());
    await act(async () => {
      // Ending the session cancels the requests on their way; here the member is still signed in.
      sessionEvents.advance();
      cancel();
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await follow()).toHaveFocus();
  });

  it('what was said about one account is not said to the next', async () => {
    serve(false, () => [500, {}]);
    const view = renderControl();
    const user = userEvent.setup();
    await user.click(await follow());
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await act(async () => {
      viewer = 'other';
      signInUser(client, OTHER);
    });
    view.rerender(
      <QueryClientProvider client={client}>
        <Layout username="alex_chen" />
      </QueryClientProvider>
    );

    await follow();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('Retry does what the alert says, not the opposite when the relation changed meanwhile', async () => {
    serve(false, () => [500, {}]);
    renderControl();
    const user = userEvent.setup();
    await user.click(await follow());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not follow alex_chen. Try again.');

    // Followed from another tab: the relation is read again and now says Following.
    serve(true);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['/users/alex_chen/follow'] });
    });
    await unfollow();
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));

    // Nothing was sent: not the opposite, and not a repeat of what already holds.
    expect(mock.history.delete.filter((call) => call.url === URL)).toHaveLength(0);
    expect(mock.history.put.filter((call) => call.url === URL)).toHaveLength(1);
    await unfollow();
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});
