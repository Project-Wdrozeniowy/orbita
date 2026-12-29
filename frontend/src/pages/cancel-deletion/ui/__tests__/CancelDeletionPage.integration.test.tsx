import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AxiosInstance } from 'axios';
import MockAdapter from 'axios-mock-adapter';
import { vi } from 'vitest';
import CancelDeletionPage from '@/pages/cancel-deletion/ui/CancelDeletionPage';
import { apiClient } from '@/shared/api/client/api';
import { getSignedOutRedirect, setSignedOutRedirect } from '@/shared/auth/signedOutRedirect';
import { useStore } from '@/store';

let state: unknown = null;

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({
    useLocation: () => ({
      pathname: '/account-deletion/cancel',
      search: '',
      hash: '',
      state,
      key: 'test',
    }),
  })
);
vi.mock('@/shared/lib/toast', () => ({
  API_ERROR_TOAST_ID: 'api-error',
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const axiosInstance = (apiClient as unknown as { client: AxiosInstance }).client;
let mock: MockAdapter;

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CancelDeletionPage />
    </QueryClientProvider>
  );
}

async function submit(username = 'alice', password = 'secret-pass') {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Username'), username);
  await user.type(screen.getByLabelText('Password'), password);
  await user.click(screen.getByRole('button', { name: 'Cancel the deletion' }));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  state = null;
  mock = new MockAdapter(axiosInstance);
  apiClient.clearCsrf();
  mock.onGet('/auth/csrf').reply(200, { token: 'csrf', headerName: 'X-CSRF-TOKEN' });
  useStore.setState({ isAuthenticated: false, isInitialized: true, sessionStatus: 'guest' });
});

afterEach(() => {
  mock.restore();
});

describe('the cancellation page', () => {
  it('shows the form with the way back and the privacy information, and no deadline for a visitor', () => {
    renderPage();

    expect(
      screen.getByRole('heading', { level: 1, name: 'Cancel account deletion' })
    ).toBeVisible();
    expect(screen.getByRole('form', { name: 'Cancel account deletion' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: /Read about privacy/ })).toHaveAttribute(
      'href',
      '/privacy'
    );
    expect(screen.queryByText('Your account deletion is scheduled.')).not.toBeInTheDocument();
  });

  it('withdraws the redirect the sign-in guard was given once it is on screen', () => {
    setSignedOutRedirect({ path: '/account-deletion/cancel' });
    renderPage();
    expect(getSignedOutRedirect()).toBeNull();
  });

  it('names the exact deadline right after a request', () => {
    state = { deletionDeadline: '2027-01-03T10:15:30.123Z' };
    renderPage();

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Your account deletion is scheduled.');
    expect(status).toHaveTextContent(/deleted for good on 3 January 2027/);
  });

  it('ignores a deadline that is not a date', () => {
    state = { deletionDeadline: 'soon' };
    renderPage();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('asks for both fields before any request', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel the deletion' }));

    expect(await screen.findByText('Username is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(mock.history.post).toHaveLength(0);
  });

  it('cancels with the credentials, says so, and does not sign in', async () => {
    mock.onPost('/auth/deletion-cancellation').reply(204);
    renderPage();

    await submit();

    const heading = await screen.findByRole('heading', { name: 'Deletion cancelled' });
    expect(heading).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Your account is restored');
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login');
    expect(JSON.parse(mock.history.post[0].data)).toEqual({
      username: 'alice',
      password: 'secret-pass',
    });
    expect(mock.history.get.some((request) => request.url === '/users/me')).toBe(false);
    expect(useStore.getState().isAuthenticated).toBe(false);
  });

  it('keeps the form and clears the password for wrong credentials, without server text', async () => {
    mock.onPost('/auth/deletion-cancellation').reply(401, { detail: 'Bad credentials for alice' });
    renderPage();

    await submit();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid username or password');
    expect(alert).not.toHaveTextContent('Bad credentials');
    expect(alert).toHaveFocus();
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Username')).toHaveValue('alice');
    // A 401 here is a wrong password, not an expired session: nothing is signed out or redirected.
    expect(useStore.getState().sessionStatus).toBe('guest');
  });

  it('says there is nothing to cancel on a 409', async () => {
    mock.onPost('/auth/deletion-cancellation').reply(409);
    renderPage();

    await submit();

    expect(await screen.findByRole('heading', { name: 'Nothing to cancel' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toBeInTheDocument();
  });

  it('says the deletion is final after the deadline, with a way to ask', async () => {
    mock.onPost('/auth/deletion-cancellation').reply(410);
    renderPage();

    await submit();

    const heading = await screen.findByRole('heading', { name: 'The deletion is final' });
    expect(heading).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('can no longer be restored');
    expect(screen.getAllByRole('link', { name: /Read about privacy/ }).length).toBeGreaterThan(0);
  });

  it('asks to wait when the attempts run out', async () => {
    mock.onPost('/auth/deletion-cancellation').reply(429);
    renderPage();

    await submit();

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts');
    expect(screen.getByLabelText('Password')).toHaveValue('secret-pass');
  });

  it('says nothing changed on a failure, and the same form can be sent again', async () => {
    mock.onPost('/auth/deletion-cancellation').replyOnce(500, { detail: 'db:5432 down' });
    renderPage();

    const user = await submit();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('nothing has changed');
    expect(alert).not.toHaveTextContent('db:5432');
    expect(screen.getByLabelText('Password')).toHaveValue('secret-pass');

    mock.onPost('/auth/deletion-cancellation').reply(204);
    await user.click(screen.getByRole('button', { name: 'Cancel the deletion' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Deletion cancelled' })).toBeVisible()
    );
  });
});
