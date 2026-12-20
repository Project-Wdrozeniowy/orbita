import { randomBytes } from 'node:crypto';
import { request as apiRequest } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiResponse,
  apiSignIn,
  csrfHeaders,
  signIn,
} from '../support/fixtures.js';

// PWDRZ-225: requesting, understanding and cancelling an account deletion, and the neutral thread
// it leaves, against the real stack (PWDRZ-222 request and cancellation, PWDRZ-223 erasure rules).
test('the owner requests the deletion, sees the neutral thread, and cancels it signed out', async ({
  page,
  request,
  account,
}) => {
  const other = await apiRequest.newContext();
  const guest = await apiRequest.newContext();

  try {
    // The account has a published post, and another member has replied to it.
    const headers = await apiSignIn(request, account);
    const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
    const created = await request.post(`${gatewayURL}/api/forum/posts`, {
      headers,
      data: {
        title: `Deletion ${account.username}`,
        content: 'A post whose author deletes the account.',
        categoryId: categories[0].id,
      },
    });
    expect(created.status()).toBe(201);
    const { slug } = (await created.json()) as { slug: string };

    const second = `e2e_${randomBytes(10).toString('hex')}`;
    const replier = {
      username: second,
      email: `${second}@example.test`,
      password: account.password,
    };
    expect(
      (
        await other.post(`${gatewayURL}/api/auth/register`, {
          headers: await csrfHeaders(other),
          data: replier,
        })
      ).status()
    ).toBe(201);
    const reply = await other.post(`${gatewayURL}/api/forum/posts/${slug}/comments`, {
      headers: await csrfHeaders(other),
      data: { content: 'A reply that must stay readable' },
    });
    expect(reply.status()).toBe(201);

    // The confirmation says what happens before anything is sent.
    await signIn(page, account);
    await page.goto('/settings/account');
    const zone = page.getByRole('region', { name: 'Danger zone' });
    await zone.getByRole('button', { name: 'Delete account', exact: true }).click();
    const form = page.getByRole('form', { name: 'Delete your account?' });
    await expect(form).toBeVisible();
    await expect(form).toContainText(/deleted for good on \d{1,2} \w+ \d{4}, 14 days from now/);
    await expect(form).toContainText('Replies from other people stay readable');
    await expect(form).toContainText('open “Cancel account deletion” on the sign-in page');

    // A wrong password leaves the form open and the session alive.
    await form.getByLabel('Current password').fill('definitely-wrong');
    const rejected = apiResponse(page, '/users/me/deletion', 'POST');
    await form.getByRole('button', { name: 'Delete my account', exact: true }).click();
    expect((await rejected).status()).toBe(400);
    await expect(form.getByText('Your current password is incorrect')).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/account$/);

    // The right one ends the session and leads to the cancellation page with the exact deadline.
    await form.getByLabel('Current password').fill(account.password);
    const requested = apiResponse(page, '/users/me/deletion', 'POST');
    await form.getByRole('button', { name: 'Delete my account', exact: true }).click();
    const response = await requested;
    expect(response.status()).toBe(200);
    const { deletionDeadline } = (await response.json()) as { deletionDeadline: string };
    expect(Date.parse(deletionDeadline)).toBeGreaterThan(Date.now());
    await expect(page).toHaveURL(/\/account-deletion\/cancel$/);
    await expect(page.getByRole('status')).toContainText('Your account deletion is scheduled.');
    // The session is gone: the profile is a 401 now.
    expect((await page.request.get(`${gatewayURL}/api/users/me`)).status()).toBe(401);

    // The thread stays readable, with no post and no author, and takes nothing new.
    expect((await guest.get(`${gatewayURL}/api/forum/posts/${slug}`)).status()).toBe(410);
    await page.goto(`/forum/${slug}`);
    await expect(
      page.getByRole('heading', { name: 'This post is no longer available' })
    ).toBeVisible();
    await expect(page.getByText('A reply that must stay readable')).toBeVisible();
    await expect(page.getByText(account.username)).toHaveCount(0);
    await expect(page.getByText(/no new comments can be added/)).toBeVisible();
    await expect(page.getByRole('textbox')).toHaveCount(0);

    // Signing in does not cancel it; the sign-in page links to the cancellation.
    await page.goto('/login');
    await page.getByLabel('Username', { exact: true }).fill(account.username);
    await page.getByLabel('Password', { exact: true }).fill(account.password);
    const login = apiResponse(page, '/auth/login', 'POST');
    await page.getByRole('button', { name: 'Sign In', exact: true }).click();
    expect((await login).status()).toBe(401);
    await page.getByRole('link', { name: 'Cancel account deletion', exact: true }).click();
    await expect(page).toHaveURL(/\/account-deletion\/cancel$/);

    // Wrong credentials are said so, without leaving the form.
    const cancelForm = page.getByRole('form', { name: 'Cancel account deletion' });
    await cancelForm.getByLabel('Username', { exact: true }).fill(account.username);
    await cancelForm.getByLabel('Password', { exact: true }).fill('definitely-wrong');
    const refused = apiResponse(page, '/auth/deletion-cancellation', 'POST');
    await cancelForm.getByRole('button', { name: 'Cancel the deletion' }).click();
    expect((await refused).status()).toBe(401);
    await expect(page.getByRole('alert')).toContainText('Invalid username or password');

    // The owner's credentials cancel it, with an explicit outcome and no sign-in.
    await cancelForm.getByLabel('Password', { exact: true }).fill(account.password);
    const cancelled = apiResponse(page, '/auth/deletion-cancellation', 'POST');
    await cancelForm.getByRole('button', { name: 'Cancel the deletion' }).click();
    expect((await cancelled).status()).toBe(204);
    await expect(page.getByRole('heading', { name: 'Deletion cancelled' })).toBeVisible();
    expect((await page.request.get(`${gatewayURL}/api/users/me`)).status()).toBe(401);

    // Nothing is pending any more, and the post is back.
    await page.getByRole('link', { name: 'Go to sign in' }).click();
    await signIn(page, account);
    expect((await guest.get(`${gatewayURL}/api/forum/posts/${slug}`)).status()).toBe(200);
    await page.goto('/account-deletion/cancel');
    const again = page.getByRole('form', { name: 'Cancel account deletion' });
    await again.getByLabel('Username', { exact: true }).fill(account.username);
    await again.getByLabel('Password', { exact: true }).fill(account.password);
    await again.getByRole('button', { name: 'Cancel the deletion' }).click();
    await expect(page.getByRole('heading', { name: 'Nothing to cancel' })).toBeVisible();
  } finally {
    await other.dispose();
    await guest.dispose();
  }
});
