import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser, Page } from '@playwright/test';
import {
  test,
  expect,
  gatewayURL,
  apiSignIn,
  csrfHeaders,
  signIn,
  signOutThroughMenu,
  type Identity,
} from '../support/fixtures.js';

// PWDRZ-245: a draft or a withdrawn post is private to its author. When the viewer's session ends or
// changes while the page is open, the page must stop showing it without a reload: the title, the
// body, the author's name and the tab title. Author A, another member B and a guest act on the real
// stack; what the page shows is compared with the API's own answers (200 for A, 404 for the rest).

const api = (path: string) => `${gatewayURL}/api${path}`;
const NOT_FOUND = 'Post not found';
const BODY = 'The private body that only the author may read.';

async function newMember(
  browser: Browser
): Promise<{ identity: Identity; api: APIRequestContext }> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const context = await browser.newContext();
  const registered = await context.request.post(api('/auth/register'), {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  return { identity, api: context.request };
}

/** A returning visitor who already answered the storage banner, in a browser of its own. */
async function newPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem(
      'orbita.consent',
      JSON.stringify({
        version: 2,
        decidedAt: Date.now(),
        permissions: { theme: false, recentSearches: false },
      })
    );
  });
  return context.newPage();
}

async function publish(
  request: APIRequestContext,
  owner: Identity,
  title: string,
  status: 'DRAFT' | 'PUBLISHED'
) {
  const headers = await apiSignIn(request, owner);
  const categories = await (await request.get(api('/forum/categories'))).json();
  const created = await request.post(api('/forum/posts'), {
    headers,
    data: { title, content: BODY, categoryId: categories[0].id },
  });
  expect(created.status()).toBe(201);
  const post = (await created.json()) as { slug: string };
  if (status === 'DRAFT') {
    const patched = await request.patch(api(`/forum/posts/${post.slug}`), {
      headers,
      data: { status: 'DRAFT' },
    });
    expect(patched.status()).toBe(200);
  }
  return post.slug;
}

const heading = (page: Page, title: string) => page.getByRole('heading', { level: 1, name: title });

/** Nothing of the private post is on the page, in its text or in the tab. */
async function expectNothingPrivate(page: Page, title: string, authorName: string) {
  await expect(heading(page, NOT_FOUND)).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
  await expect(page.getByText(BODY)).toHaveCount(0);
  await expect(page.getByRole('link', { name: authorName, exact: true })).toHaveCount(0);
  await expect(page.getByText('draft', { exact: true })).toHaveCount(0);
  expect(await page.title()).not.toContain(title);
}

/** A mark that a reload would erase: the page below was never reloaded. */
const markPage = (page: Page) => page.evaluate(() => ((window as any).__neverReloaded = true));
const wasNotReloaded = (page: Page) =>
  page.evaluate(() => (window as any).__neverReloaded === true);

test('the author signs out on an open draft: the draft, the author and the tab title go at once, without a reload', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  const title = `Draft ${account.username}`;
  const slug = await publish(request, account, title, 'DRAFT');
  const b = await newMember(browser);

  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  await expect(heading(page, title)).toBeVisible();
  await expect(page.getByText(BODY)).toBeVisible();
  await expect(page.getByText('draft', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: account.username, exact: true })).toBeVisible();
  expect(await page.title()).toContain(title);
  await testInfo.attach('1-draft-open.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await markPage(page);

  await signOutThroughMenu(page);

  // No reload, no navigation: the page itself lets go of the draft.
  await expectNothingPrivate(page, title, account.username);
  expect(await wasNotReloaded(page)).toBe(true);
  // The guest navigation is there: the page is a guest's, not a half-signed-out one.
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true })
  ).toBeVisible();
  await testInfo.attach('2-after-sign-out.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // A reload says the same, and so do the API's answers for a guest and for another member.
  await page.reload();
  await expectNothingPrivate(page, title, account.username);
  // (`request` is the author's own API session; a guest is a browser with no cookie.)
  const guest = (await browser.newContext()).request;
  expect((await guest.get(api(`/forum/posts/${slug}`))).status()).toBe(404);
  await apiSignIn(b.api, b.identity);
  expect((await b.api.get(api(`/forum/posts/${slug}`))).status()).toBe(404);

  // The author signs in again and opens the draft.
  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  await expect(heading(page, title)).toBeVisible();
  await expect(page.getByText(BODY)).toBeVisible();
});

test('a newly withdrawn post is private too: signing out hides it, and the author can restore it afterwards', async ({
  page,
  request,
  account,
  browser,
}) => {
  const title = `Withdrawn ${account.username}`;
  const slug = await publish(request, account, title, 'PUBLISHED');
  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  await expect(heading(page, title)).toBeVisible();

  const article = page.getByRole('article');
  await article.getByRole('button', { name: 'Withdraw post' }).click();
  await page
    .getByRole('alertdialog', { name: 'Withdraw this post?' })
    .getByRole('button', { name: 'Withdraw', exact: true })
    .click();
  await expect(article.getByRole('button', { name: 'Restore publication' })).toBeVisible();
  await markPage(page);

  await signOutThroughMenu(page);

  await expectNothingPrivate(page, title, account.username);
  expect(await wasNotReloaded(page)).toBe(true);

  // The author returns and restores it: the post is public again, and a guest reads it.
  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  await page.getByRole('button', { name: 'Restore publication' }).click();
  await page
    .getByRole('alertdialog', { name: 'Publish this post again?' })
    .getByRole('button', { name: 'Publish again' })
    .click();
  await expect(page.getByRole('button', { name: 'Withdraw post' })).toBeVisible();
  const asGuest = await (await browser.newContext()).request.get(api(`/forum/posts/${slug}`));
  expect(asGuest.status()).toBe(200);
});

test('a public post stays readable when its reader signs out', async ({
  page,
  request,
  account,
  browser,
}) => {
  const title = `Public ${account.username}`;
  const slug = await publish(request, account, title, 'PUBLISHED');
  const b = await newMember(browser);
  await signIn(page, b.identity);
  await page.goto(`/forum/${slug}`);
  await expect(heading(page, title)).toBeVisible();

  await signOutThroughMenu(page);

  await expect(heading(page, title)).toBeVisible();
  await expect(page.getByText(BODY)).toBeVisible();
  expect(await page.title()).toContain(title);
});

test('the session ends in another tab, or another member takes over it: the open draft goes', async ({
  browser,
  request,
  account,
}) => {
  const title = `Shared ${account.username}`;
  const slug = await publish(request, account, title, 'DRAFT');
  const b = await newMember(browser);

  // One browser, two tabs: the author's draft is open in the first, the session changes in the second.
  const first = await newPage(browser);
  await signIn(first, account);
  await first.goto(`/forum/${slug}`);
  await expect(heading(first, title)).toBeVisible();
  const second = await first.context().newPage();
  await second.goto('/forum');
  await signOutThroughMenu(second);
  await expectNothingPrivate(first, title, account.username);

  // The author signs in again; then another member takes over the same browser from the second tab.
  await signIn(second, account);
  await first.reload();
  await expect(heading(first, title)).toBeVisible();
  await signOutThroughMenu(second);
  await signIn(second, b.identity);
  await expectNothingPrivate(first, title, account.username);
});

test('an answer of the previous session that arrives late cannot bring the draft back', async ({
  page,
  request,
  account,
}) => {
  const title = `Late ${account.username}`;
  const slug = await publish(request, account, title, 'DRAFT');
  await signIn(page, account);
  await page.goto(`/forum/${slug}`);
  await expect(heading(page, title)).toBeVisible();

  // The next read of the post is the author's, and its answer is held back on the way.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let arrived!: () => void;
  const requested = new Promise<void>((resolve) => (arrived = resolve));
  let first = true;
  await page.route(`**/api/forum/posts/${slug}`, async (route) => {
    if (route.request().method() !== 'GET' || !first) return route.continue();
    first = false;
    // The answer is the author's: it is taken now, and delivered after the sign-out.
    const response = await route.fetch();
    arrived();
    await held;
    await route.fulfill({ response });
  });
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  );
  await requested;

  await signOutThroughMenu(page);
  release();

  await expectNothingPrivate(page, title, account.username);
  // Long enough for the late answer to have been delivered.
  await page.waitForTimeout(500);
  await expectNothingPrivate(page, title, account.username);
});
