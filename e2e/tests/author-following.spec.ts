import { randomBytes } from 'node:crypto';
import type { APIRequestContext, Browser, Locator, Page } from '@playwright/test';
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

// PWDRZ-228: a member follows an author from the author's public page and finds the author again in
// the "Following" section of their own profile (Figma "Author following"). Reader B and author A act
// on the real stack. What the page shows is compared with the API's own answers
// (`GET /users/{username}/follow`, `GET /users/me/follows`), and following is shown to be separate
// from watching a discussion (`GET /users/me/subscriptions`).

const api = (path: string) => `${gatewayURL}/api${path}`;
const FOLLOW = (username: string) => `Follow ${username}`;
const FOLLOWING = (username: string) => `Following ${username}, press to unfollow`;

async function newMember(
  browser: Browser
): Promise<{ identity: Identity; api: APIRequestContext; headers: Record<string, string> }> {
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const identity = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  const context = await browser.newContext();
  const registered = await context.request.post(api('/auth/register'), {
    headers: await csrfHeaders(context.request),
    data: identity,
  });
  expect(registered.status()).toBe(201);
  const headers = await apiSignIn(context.request, identity);
  return { identity, api: context.request, headers };
}

async function followsOf(client: APIRequestContext): Promise<string[]> {
  const response = await client.get(api('/users/me/follows?size=50'));
  expect(response.status()).toBe(200);
  return ((await response.json()) as { content: { username: string }[] }).content.map(
    (entry) => entry.username
  );
}
async function followingState(client: APIRequestContext, username: string): Promise<boolean> {
  const response = await client.get(api(`/users/${username}/follow`));
  expect(response.status()).toBe(200);
  return ((await response.json()) as { following: boolean }).following;
}
async function watchedSlugs(client: APIRequestContext): Promise<string[]> {
  const response = await client.get(api('/users/me/subscriptions?size=50'));
  expect(response.status()).toBe(200);
  return ((await response.json()) as { content: { slug: string }[] }).content.map(
    (entry) => entry.slug
  );
}

/** The card at the top of the public page: the control is part of it. */
const card = (page: Page) => page.getByRole('region', { name: 'Profile' });
const followButton = (page: Page, name: string) =>
  card(page).getByRole('button', { name, exact: true });
const followingSection = (page: Page) => page.getByRole('region', { name: 'Authors you follow' });

async function publish(request: APIRequestContext, owner: Identity, title: string) {
  const headers = await apiSignIn(request, owner);
  const categories = await (await request.get(api('/forum/categories'))).json();
  const created = await request.post(api('/forum/posts'), {
    headers,
    data: { title, content: 'A post by an author.', categoryId: categories[0].id },
  });
  expect(created.status()).toBe(201);
  const body = (await created.json()) as { slug: string; id: number };
  return { slug: body.slug, id: body.id };
}

test('a member follows an author, sees it after a reload, finds the author in the profile, and another account sees its own relation', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  await publish(request, account, `By ${account.username}`);
  const b = await newMember(browser);
  const c = await newMember(browser);

  await signIn(page, b.identity);
  await page.goto(`/users/${account.username}`);

  // Not following: the outline button, and the server agrees.
  await expect(followButton(page, FOLLOW(account.username))).toBeVisible();
  expect(await followingState(b.api, account.username)).toBe(false);
  await testInfo.attach('1-not-following.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // Follow: one PUT, the button says Following, focus stays, the outcome is read out.
  await followButton(page, FOLLOW(account.username)).click();
  await expect(followButton(page, FOLLOWING(account.username))).toBeVisible();
  await expect(followButton(page, FOLLOWING(account.username))).toBeFocused();
  await expect(
    page.getByRole('status').filter({ hasText: `You now follow ${account.username}.` })
  ).toHaveCount(1);
  expect(await followingState(b.api, account.username)).toBe(true);
  await testInfo.attach('2-following.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // A reload shows the server's truth.
  await page.reload();
  await expect(followButton(page, FOLLOWING(account.username))).toBeVisible();

  // The author is in the Following section of the profile, with a link to their page.
  await page.goto('/profile?tab=following');
  const section = followingSection(page);
  await expect(section.getByRole('heading', { name: 'Authors you follow' })).toBeVisible();
  await expect(
    section.getByText('Following an author does not change your discussion notifications.')
  ).toBeVisible();
  await expect(section.getByRole('button', { name: `Unfollow ${account.username}` })).toBeVisible();
  await testInfo.attach('3-list.png', { body: await page.screenshot(), contentType: 'image/png' });
  await section.getByRole('link', { name: account.username, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/users/${account.username}$`));
  await expect(followButton(page, FOLLOWING(account.username))).toBeVisible();

  // Another account, in the same browser: its own relation, never the previous one's.
  await signOutThroughMenu(page);
  await signIn(page, c.identity);
  await page.goto(`/users/${account.username}`);
  await expect(followButton(page, FOLLOW(account.username))).toBeVisible();
  await expect(followButton(page, FOLLOWING(account.username))).toHaveCount(0);
  await page.goto('/profile?tab=following');
  await expect(
    followingSection(page).getByText('You are not following anyone yet. Find authors in the forum.')
  ).toBeVisible();
  expect(await followsOf(c.api)).toEqual([]);
  expect(await followsOf(b.api)).toEqual([account.username]);

  // Back as B: the author is still followed. Unfollow from the profile, with the way back.
  await signOutThroughMenu(page);
  await signIn(page, b.identity);
  await page.goto('/profile?tab=following');
  const list = followingSection(page);
  await list.getByRole('button', { name: `Unfollow ${account.username}` }).click();
  await expect(list.getByRole('link', { name: account.username, exact: true })).toHaveCount(0);
  await expect(list.getByText(`Stopped following ${account.username}`)).toBeVisible();
  // No next author: the focus goes to the heading.
  await expect(list.getByRole('heading', { name: 'Authors you follow' })).toBeFocused();
  expect(await followsOf(b.api)).toEqual([]);
  await testInfo.attach('4-unfollowed.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await list.getByRole('button', { name: 'Undo' }).click();
  await expect(list.getByRole('link', { name: account.username, exact: true })).toBeVisible();
  expect(await followsOf(b.api)).toEqual([account.username]);

  // On the author's page it reads Following again, and Unfollow there is the same relation.
  await page.goto(`/users/${account.username}`);
  await followButton(page, FOLLOWING(account.username)).click();
  await expect(followButton(page, FOLLOW(account.username))).toBeVisible();
  expect(await followsOf(b.api)).toEqual([]);
});

test('following is not watching: activity in a thread never follows its author, and watched threads are not in the Following list', async ({
  page,
  request,
  account,
  browser,
}) => {
  const title = `Thread ${account.username}`;
  const { slug, id } = await publish(request, account, title);
  const b = await newMember(browser);

  // B comments and upvotes in A's thread: the server makes B a watcher of the thread, never a follower of A.
  expect(
    (
      await b.api.post(api(`/forum/posts/${slug}/comments`), {
        headers: b.headers,
        data: { content: 'A comment by B.' },
      })
    ).status()
  ).toBe(201);
  expect(
    (
      await b.api.post(api('/forum/votes'), {
        headers: b.headers,
        data: { entityId: id, entityType: 'POST', voteType: 'UP' },
      })
    ).status()
  ).toBeLessThan(300);
  expect(await watchedSlugs(b.api)).toEqual([slug]);
  expect(await followsOf(b.api)).toEqual([]);
  expect(await followingState(b.api, account.username)).toBe(false);

  await signIn(page, b.identity);
  await page.goto('/profile?tab=following');
  await expect(
    followingSection(page).getByText('You are not following anyone yet. Find authors in the forum.')
  ).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);

  // The Watching section lists the thread and no author.
  await page.goto('/profile?tab=subscriptions');
  const watching = page.getByRole('region', { name: 'Discussions you’re watching' });
  await expect(watching.getByRole('link', { name: title, exact: true })).toBeVisible();
  await expect(watching.getByRole('link', { name: account.username, exact: true })).toHaveCount(0);

  // Following A changes nothing about the thread's notifications, and muting it changes nothing about the follow.
  await page.goto(`/users/${account.username}`);
  await followButton(page, FOLLOW(account.username)).click();
  await expect(followButton(page, FOLLOWING(account.username))).toBeVisible();
  expect(await watchedSlugs(b.api)).toEqual([slug]);
  expect(
    (await b.api.delete(api(`/forum/posts/${slug}/subscription`), { headers: b.headers })).status()
  ).toBe(204);
  expect(await watchedSlugs(b.api)).toEqual([]);
  expect(await followsOf(b.api)).toEqual([account.username]);

  await page.goto('/profile?tab=following');
  await expect(
    followingSection(page).getByRole('link', { name: account.username, exact: true })
  ).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);

  // And the other way round: unfollowing A leaves the notifications of a thread as they are.
  const readded = await b.api.put(api(`/forum/posts/${slug}/subscription`), { headers: b.headers });
  expect(readded.status()).toBe(204);
  await followingSection(page)
    .getByRole('button', { name: `Unfollow ${account.username}` })
    .click();
  await expect(
    followingSection(page).getByText(`Stopped following ${account.username}`)
  ).toBeVisible();
  expect(await watchedSlugs(b.api)).toEqual([slug]);
});

test('a guest is asked to sign in, the own page has no control, and a failing gateway leaves the relation as it was', async ({
  page,
  request,
  account,
  browser,
}) => {
  await publish(request, account, `Guarded ${account.username}`);
  const calls: string[] = [];
  page.on('request', (call) => {
    if (new URL(call.url()).pathname.endsWith('/follow')) calls.push(call.method());
  });

  // A guest: the button, the prompt, and not one request about the relation.
  await page.goto(`/users/${account.username}`);
  const guest = followButton(page, FOLLOW(account.username));
  await expect(guest).toBeVisible();
  await expect(guest).toHaveAttribute('aria-expanded', 'false');
  await guest.click();
  const prompt = page.getByRole('group', { name: 'Sign in to follow authors' });
  await expect(prompt.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  await expect(guest).toBeFocused();
  expect(calls).toEqual([]);

  // The author on their own page: no control, and no question about the relation.
  await signIn(page, account);
  await page.goto(`/users/${account.username}`);
  await expect(page.getByRole('link', { name: 'Open your profile' })).toBeVisible();
  await expect(card(page).getByRole('button', { name: /Follow/ })).toHaveCount(0);
  expect(calls).toEqual([]);
  await signOutThroughMenu(page);

  // A failing gateway: fixed words, the relation as it was, focus on the button; Retry works.
  const b = await newMember(browser);
  await signIn(page, b.identity);
  await page.goto(`/users/${account.username}`);
  const route = `**/api/users/${account.username}/follow`;
  await page.route(route, (call) =>
    call.request().method() === 'PUT'
      ? call.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ status: 500, detail: 'PSQLException secret-host:5432' }),
        })
      : call.continue()
  );
  await followButton(page, FOLLOW(account.username)).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(`Could not follow ${account.username}. Try again.`);
  await expect(page.locator('body')).not.toContainText('PSQLException');
  await expect(followButton(page, FOLLOW(account.username))).toBeFocused();
  expect(await followingState(b.api, account.username)).toBe(false);
  await page.unroute(route);
  await alert.getByRole('button', { name: 'Retry' }).click();
  await expect(followButton(page, FOLLOWING(account.username))).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await followingState(b.api, account.username)).toBe(true);

  // A failing unfollow in the list: the row stays, the words are fixed, and Retry works.
  await page.goto('/profile?tab=following');
  const unfollowRoute = `**/api/users/${account.username}/follow`;
  await page.route(unfollowRoute, (call) =>
    call.request().method() === 'DELETE'
      ? call.fulfill({ status: 500, body: '{}' })
      : call.continue()
  );
  const list = followingSection(page);
  await list.getByRole('button', { name: `Unfollow ${account.username}` }).click();
  await expect(list.getByRole('alert')).toContainText(
    `Could not unfollow ${account.username}. Try again.`
  );
  await expect(list.getByRole('link', { name: account.username, exact: true })).toBeVisible();
  expect(await followsOf(b.api)).toEqual([account.username]);
  await page.unroute(unfollowRoute);
  await list.getByRole('alert').getByRole('button', { name: 'Retry' }).click();
  await expect(list.getByRole('link', { name: account.username, exact: true })).toHaveCount(0);
  expect(await followsOf(b.api)).toEqual([]);
});

/** A colour property of an element against the first opaque background above it, as a ratio. */
async function contrastOf(locator: Locator, property: 'color' | 'outlineColor' = 'color') {
  return locator.evaluate((element, prop) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgba = (value: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = '#000';
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return { rgb: [r, g, b], alpha: a };
    };
    // For an outline the background is what is around the element, not the element's own fill.
    const chain: HTMLElement[] = [];
    const start = prop === 'outlineColor' ? (element as HTMLElement).parentElement : element;
    for (let node = start as HTMLElement | null; node; node = node.parentElement) chain.push(node);
    let background = [255, 255, 255];
    for (const node of chain.reverse()) {
      const painted = rgba(getComputedStyle(node).backgroundColor);
      if (painted.alpha === 0) continue;
      const a = painted.alpha / 255;
      background = background.map((channel, index) =>
        Math.round(painted.rgb[index] * a + channel * (1 - a))
      );
    }
    const text = rgba(getComputedStyle(element)[prop]).rgb;
    const luminance = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const [high, low] = [luminance(text), luminance(background)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  }, property);
}

test('the control, the list and their messages fit 1280, 390 and 320 px in both themes, are readable, and show a visible focus', async ({
  page,
  request,
  account,
  browser,
}, testInfo) => {
  // A long name and a long username must not push the page sideways.
  await publish(request, account, `Narrow ${account.username}`);
  const b = await newMember(browser);
  await signIn(page, b.identity);
  await page.goto(`/users/${account.username}`);
  await expect(followButton(page, FOLLOW(account.username))).toBeVisible();
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

  const fits = async (width: number, what: string) => {
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${what} ${width}`
    ).toBe(true);
  };
  const theme = (value: string) =>
    page.evaluate((v) => document.documentElement.setAttribute('data-theme', v), value);

  for (const state of ['follow', 'following'] as const) {
    if (state === 'following') {
      await followButton(page, FOLLOW(account.username)).click();
      await expect(followButton(page, FOLLOWING(account.username))).toBeVisible();
    }
    const button = followButton(
      page,
      state === 'follow' ? FOLLOW(account.username) : FOLLOWING(account.username)
    );
    for (const value of ['light', 'dark']) {
      await theme(value);
      for (const width of [1280, 640, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await fits(width, `${state} ${value}`);
        const box = (await button.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.height).toBeGreaterThanOrEqual(24);
        await page.mouse.move(0, 0);
        expect(await contrastOf(button), `${state} ${value} ${width}`).toBeGreaterThanOrEqual(4.5);
        await testInfo.attach(`${state}-${value}-${width}.png`, {
          body: await card(page).screenshot(),
          contentType: 'image/png',
        });
      }
      // Hovered, and focused with the keyboard: Unfollow shows, still readable, and the ring is drawn.
      if (state === 'following') {
        await page.setViewportSize({ width: 1280, height: 900 });
        await button.hover();
        await expect(button).toContainText('Unfollow');
        expect(await contrastOf(button), `hover ${value}`).toBeGreaterThanOrEqual(4.5);
        await page.mouse.move(0, 0);
      }
      await button.focus();
      await page.keyboard.press('Shift');
      const ring = await button.evaluate((element) => {
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
      });
      expect(ring.style, `${state} ${value} ring`).not.toBe('none');
      expect(ring.width).toBeGreaterThanOrEqual(2);
      expect(
        await contrastOf(button, 'outlineColor'),
        `${state} ${value} ring`
      ).toBeGreaterThanOrEqual(3);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    }
  }

  // The failure alert and the guest-style bars are readable in both themes.
  await page.setViewportSize({ width: 390, height: 900 });
  const route = `**/api/users/${account.username}/follow`;
  await page.route(route, (call) =>
    call.request().method() === 'DELETE'
      ? call.fulfill({ status: 500, body: '{}' })
      : call.continue()
  );
  await followButton(page, FOLLOWING(account.username)).click();
  for (const value of ['light', 'dark']) {
    await theme(value);
    const alert = page
      .getByRole('alert')
      .getByText(`Could not unfollow ${account.username}. Try again.`);
    expect(await contrastOf(alert), `alert ${value}`).toBeGreaterThanOrEqual(4.5);
    await testInfo.attach(`unfollow-failed-${value}-390.png`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }
  await page.unroute(route);

  // The list: rows of a long name, in both themes at every width, readable, with the focus ring on its links and buttons.
  await page.goto('/profile?tab=following');
  const list = followingSection(page);
  await expect(list.getByRole('link', { name: account.username, exact: true })).toBeVisible();
  for (const value of ['light', 'dark']) {
    await theme(value);
    for (const width of [1280, 640, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await fits(width, `list ${value}`);
      const unfollow = list.getByRole('button', { name: `Unfollow ${account.username}` });
      const box = (await unfollow.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.height).toBeGreaterThanOrEqual(24);
      for (const text of [
        list.getByRole('heading', { name: 'Authors you follow' }),
        list.getByText('Following an author does not change your discussion notifications.'),
        list.getByRole('link', { name: account.username, exact: true }),
        list.getByText(`@${account.username}`),
        unfollow,
      ]) {
        expect(await contrastOf(text), `list ${value} ${width}`).toBeGreaterThanOrEqual(4.5);
      }
      await testInfo.attach(`list-${value}-${width}.png`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
    }
    for (const target of [
      list.getByRole('link', { name: account.username, exact: true }),
      list.getByRole('button', { name: `Unfollow ${account.username}` }),
    ]) {
      await target.focus();
      await page.keyboard.press('Shift');
      const ring = await target.evaluate((element) => {
        const style = getComputedStyle(element);
        return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
      });
      expect(ring.style, `list ring ${value}`).not.toBe('none');
      expect(ring.width).toBeGreaterThanOrEqual(2);
      expect(await contrastOf(target, 'outlineColor'), `list ring ${value}`).toBeGreaterThanOrEqual(
        3
      );
    }
  }
});
