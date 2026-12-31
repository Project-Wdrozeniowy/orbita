import { randomBytes } from 'node:crypto';
import type { Browser, Page } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  csrfHeaders,
  signIn,
  signOutThroughMenu,
  type Identity,
} from '../support/fixtures.js';

// PWDRZ-251: a confirmed guest does not read `GET /api/users/me` again when the tab regains focus or
// the user moves between public pages. What still reconciles is checked against the real stack: a
// fresh page, a sign-in or sign-out in another tab, an account switch, and a revoked session.

const api = (path: string) => `${gatewayURL}/api${path}`;
const SESSION_BANNER = 'Unable to verify your session';

/** Counts the reads of the profile that the page makes, from now on. */
function countProfileReads(page: Page) {
  let reads = 0;
  page.on('request', (request) => {
    if (request.method() === 'GET' && new URL(request.url()).pathname === '/api/users/me') {
      reads += 1;
    }
  });
  return () => reads;
}

/** What the browser does when the user comes back to the tab. */
async function regainFocus(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
  // A fence, not a sleep: a request that the focus started goes out before this one is answered,
  // so by now it has been seen, if there was one.
  await page.evaluate(() =>
    fetch('/api/forum/categories', { cache: 'no-store' }).then((r) => r.text())
  );
}

const guestHeader = (page: Page) =>
  page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true });

async function newMember(browser: Browser): Promise<Identity> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const context = await browser.newContext();
  const registered = await context.request.post(api('/auth/register'), {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  await context.close();
  return identity;
}

test('a guest reads the profile once, and refocusing and moving between public pages ask nothing more', async ({
  page,
  browser,
}) => {
  const reads = countProfileReads(page);

  await page.goto('/forum');
  await expect(guestHeader(page)).toBeVisible();
  await expect.poll(reads).toBe(1);
  // The 401 settled the guest: no banner, no retry offer.
  await expect(page.getByText(SESSION_BANNER)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Retry session check' })).toHaveCount(0);

  for (let round = 0; round < 3; round += 1) await regainFocus(page);
  expect(reads()).toBe(1);

  // Ordinary navigation between public routes, with the focus coming back in between.
  for (const [link, url] of [
    ['Analytics', /\/dashboard$/],
    ['Forum', /\/forum$/],
  ] as const) {
    await page.getByRole('banner').getByRole('link', { name: link, exact: true }).first().click();
    await expect(page).toHaveURL(url);
    await regainFocus(page);
  }
  await page.getByPlaceholder(/Search posts/).fill('orbita');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/search\?q=orbita/);
  await regainFocus(page);
  await page.goto('/privacy');
  await expect.poll(reads).toBe(2); // a full page load is a fresh bootstrap: one read
  await regainFocus(page);
  expect(reads()).toBe(2);

  // The protected endpoint still says 401 to a guest.
  const guest = (await browser.newContext()).request;
  expect((await guest.get(api('/users/me'))).status()).toBe(401);
});

test('a sign-in or sign-out in another tab reconciles this one, an account switch shows only the new account, and refocusing stays quiet in between', async ({
  page,
  browser,
  account,
}) => {
  const other = await newMember(browser);
  const reads = countProfileReads(page);
  await page.goto('/forum');
  await expect(guestHeader(page)).toBeVisible();
  await expect.poll(reads).toBe(1);

  // Another tab of the same browser signs in: this tab is told, and shows the account.
  const second = await page.context().newPage();
  await signIn(second, account);
  await expect(guestHeader(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Forum', exact: true }).first().click();
  await page.goto('/profile');
  await expect(page.getByText(`@${account.username}`, { exact: true }).first()).toBeVisible();

  // It signs out again: this tab is a guest, and refocusing asks nothing.
  await signOutThroughMenu(second);
  await page.goto('/forum');
  await expect(guestHeader(page)).toBeVisible();
  const settled = reads();
  for (let round = 0; round < 3; round += 1) await regainFocus(page);
  expect(reads()).toBe(settled);

  // Another account signs in over the same browser: this tab shows that one, not the old one.
  await signIn(second, other);
  await page.goto('/profile');
  await expect(page.getByText(`@${other.username}`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`@${account.username}`, { exact: true })).toHaveCount(0);

  // This tab is on the other account's profile when that account is signed out elsewhere: the profile
  // goes at once, and the first account's own profile is what the next visit shows.
  await signOutThroughMenu(second);
  await expect(page.getByText(`@${other.username}`, { exact: true })).toHaveCount(0);
  await signIn(second, account);
  await page.goto('/profile');
  await expect(page.getByText(`@${account.username}`, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`@${other.username}`, { exact: true })).toHaveCount(0);
});

test('a revoked session is found on the next focus, the profile goes, and the guest is then left alone', async ({
  page,
  account,
}) => {
  await signIn(page, account);
  const reads = countProfileReads(page);
  await page.goto('/profile');
  await expect(page.getByText(`@${account.username}`, { exact: true }).first()).toBeVisible();
  const loaded = reads();

  // A signed-in tab keeps checking on focus (expiry, revocation), and an unchanged session is kept.
  await regainFocus(page);
  expect(reads()).toBe(loaded + 1);
  await expect(page.getByText(`@${account.username}`, { exact: true }).first()).toBeVisible();

  // The session ends on the server without this tab being told: the cookie is cleared from outside.
  const outside = page.context().request;
  const ended = await outside.post(api('/auth/logout'), { headers: await csrfHeaders(outside) });
  expect(ended.status()).toBe(204);
  await regainFocus(page);

  await expect.poll(reads).toBe(loaded + 2);
  await expect(page.getByText(`@${account.username}`, { exact: true })).toHaveCount(0);
  await page.goto('/forum');
  await expect(guestHeader(page)).toBeVisible();
  const afterReload = reads();
  for (let round = 0; round < 3; round += 1) await regainFocus(page);
  expect(reads()).toBe(afterReload);
  await expect(page.getByText(SESSION_BANNER)).toHaveCount(0);
});
