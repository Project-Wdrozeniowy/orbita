import { randomBytes } from 'node:crypto';
import { request as apiRequest, type APIRequestContext, type Page } from '@playwright/test';
import {
  apiSignIn,
  csrfHeaders,
  expect,
  gatewayURL,
  signIn,
  signOutThroughMenu,
  test,
  type Identity,
} from '../support/fixtures.js';

const vite = process.env.E2E_MODE === 'vite';
const port = vite ? 3001 : Number(process.env.E2E_GATEWAY_PORT);
const hosts = vite ? ['localhost', '127.0.0.1'] : ['localhost', '127.0.0.1', 'orbita.localhost'];

function observeStream(page: Page) {
  const observation = { ready: false, notificationId: 0 };
  page.on('websocket', (socket) => {
    if (!new URL(socket.url()).pathname.startsWith('/ws/')) return;
    socket.on('framereceived', ({ payload }) => {
      const body = payload.toString();
      if (body.includes('stream.ready')) observation.ready = true;
      const notification = /\\?"notificationId\\?":(\d+)/.exec(body);
      if (notification) observation.notificationId = Number(notification[1]);
    });
  });
  return observation;
}

async function prepareReply(request: APIRequestContext, account: Identity) {
  const headers = await apiSignIn(request, account);
  const post = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `Realtime ${account.username}`,
      content: 'Notification acceptance.',
      categoryId: 1,
    },
  });
  expect(post.status()).toBe(201);
  const { slug } = await post.json();
  const comments = `${gatewayURL}/api/forum/posts/${slug}/comments`;
  const parent = await request.post(comments, { headers, data: { content: 'Reply to me.' } });
  expect(parent.status()).toBe(201);
  const { id: parentId } = await parent.json();

  const context = await apiRequest.newContext();
  const username = `e2e_${randomBytes(10).toString('hex')}`;
  const actor = { username, email: `${username}@example.test`, password: 'E2ePassword123!' };
  try {
    const registered = await context.post(`${gatewayURL}/api/auth/register`, {
      headers: await csrfHeaders(context),
      data: actor,
    });
    expect(registered.status()).toBe(201);
    const actorHeaders = await apiSignIn(context, actor);
    return {
      username,
      actor,
      async send() {
        const reply = await context.post(comments, {
          headers: actorHeaders,
          data: { content: 'A real notification from a persisted reply.', parentId },
        });
        expect(reply.status()).toBe(201);
      },
      close: () => context.dispose(),
    };
  } catch (error) {
    await context.dispose();
    throw error;
  }
}

for (const host of hosts) {
  const origin = `http://${host}:${port}`;
  test.describe(`${vite ? 'Vite' : 'built Gateway'} at ${origin}`, () => {
    test.use({ baseURL: origin });

    test('local origin: signs in, reaches readiness and receives a real reply', async ({
      page,
      request,
      account,
    }, testInfo) => {
      const reply = await prepareReply(request, account);
      try {
        await signIn(page, account);
        const stream = observeStream(page);
        await page.goto('/notifications');
        await expect(page.getByText('You have no notifications yet.')).toBeVisible();
        await expect.poll(() => stream.ready).toBe(true);
        await reply.send();
        await expect.poll(() => stream.notificationId).toBeGreaterThan(0);
        await expect(
          page.getByRole('listitem').filter({ hasText: `${reply.username} replied` })
        ).toHaveCount(1);
        await expect(page.getByRole('link', { name: 'Notifications, 1 unread' })).toBeVisible();
        const saved = await request.get(`${gatewayURL}/api/notifications`);
        expect((await saved.json()).content.map((item: { id: number }) => item.id)).toEqual([
          stream.notificationId,
        ]);
        await testInfo.attach('local-origin-delivery.json', {
          body: JSON.stringify({ origin, mode: vite ? 'vite' : 'gateway', ...stream }),
          contentType: 'application/json',
        });
      } finally {
        await reply.close();
      }
    });
  });
}

test('realtime: stops opaque failures, keeps REST usable and reconnects by keyboard', async ({
  page,
  request,
  account,
}, testInfo) => {
  const reply = await prepareReply(request, account);
  try {
    await signIn(page, account);
    const stream = observeStream(page);
    let disrupted = true;
    let attempts = 0;
    // Break only live transport requests. The server and all REST notifications stay real.
    await page.route(
      (url) => url.pathname === '/ws/info',
      (route) => {
        if (!disrupted) return route.continue();
        if (new URL(route.request().url()).searchParams.has('t')) attempts++;
        return route.abort();
      }
    );
    await page.goto('/notifications');
    const retry = page.getByRole('button', { name: 'Retry live updates' });
    await expect(retry).toBeVisible({ timeout: 20000 });
    expect(attempts).toBe(4);
    await expect(page.getByRole('button', { name: 'Account menu' })).toBeVisible();
    await reply.send();
    const persisted = await request.get(`${gatewayURL}/api/notifications`);
    const [saved] = (await persisted.json()).content;
    expect(saved.read).toBe(false);
    await page.getByRole('link', { name: 'Unread', exact: true }).click();
    const item = page.getByRole('listitem').filter({ hasText: `${reply.username} replied` });
    await expect(item).toHaveCount(1);
    await item.getByRole('button', { name: 'Mark as read', exact: true }).click();
    await expect(item).toHaveCount(0);
    await page.getByRole('link', { name: 'All', exact: true }).click();
    await expect(item).toHaveCount(1);
    expect(attempts).toBe(4);
    for (const [layout, width] of [
      ['desktop', 1129],
      ['mobile', 390],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(retry).toBeVisible();
        await testInfo.attach(`notifications-live-unavailable-${layout}-${theme}.png`, {
          body: await page.screenshot(),
          contentType: 'image/png',
        });
      }
    }

    disrupted = false;
    await retry.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => stream.ready).toBe(true);
    await expect(retry).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Notifications', exact: true })).toBeFocused();
    await expect(item).toHaveCount(1);
    await reply.send();
    await expect.poll(() => stream.notificationId).toBeGreaterThan(saved.id);
    await expect(item).toHaveCount(2);
  } finally {
    await reply.close();
  }
});

test('realtime: cancels a closing stream during account replacement', async ({
  page,
  request,
  account,
}) => {
  const reply = await prepareReply(request, account);
  let releaseProbe!: () => void;
  const heldProbe = new Promise<void>((resolve) => {
    releaseProbe = resolve;
  });
  try {
    await reply.send();
    await signIn(page, account);
    let interrupted = true;
    let oldProbe = false;
    let aborted = false;
    page.on('requestfailed', (call) => {
      const url = new URL(call.url());
      if (url.pathname === '/ws/info' && !url.search) aborted = true;
    });
    await page.route(
      (url) => url.pathname === '/ws/info',
      async (route) => {
        if (!interrupted) return route.continue();
        if (new URL(route.request().url()).search) return route.abort();
        oldProbe = true;
        await heldProbe;
        if (!aborted) await route.continue();
      }
    );
    await page.goto('/notifications');
    await expect(
      page.getByRole('listitem').filter({ hasText: `${reply.username} replied` })
    ).toHaveCount(1);
    await expect.poll(() => oldProbe).toBe(true);
    await signOutThroughMenu(page);
    await expect.poll(() => aborted).toBe(true);
    interrupted = false;
    releaseProbe();
    await signIn(page, reply.actor);
    const stream = observeStream(page);
    await page.goto('/notifications');
    await expect.poll(() => stream.ready).toBe(true);
    await expect(page.getByText('You have no notifications yet.')).toBeVisible();
    expect(stream.notificationId).toBe(0);
  } finally {
    releaseProbe();
    await reply.close();
  }
});
