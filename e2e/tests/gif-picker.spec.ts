import type { APIRequestContext, Locator, Page, Route } from '@playwright/test';
import { test, expect, gatewayURL, apiSignIn, signIn, type Identity } from '../support/fixtures.js';

// PWDRZ-232 (rework). GIPHY's developer documentation says Search and Trending are made from the
// client side and are not proxied, and that its media is neither cached nor stored. So the page asks
// api.giphy.com itself, with the key the gateway hands out at runtime; a text keeps only the GIF's
// id (the address of its page on giphy.com); and a published GIF is looked up again each time.
//
// The stack runs with the picker ON. Without a real key (the default) the specs answer GIPHY's
// requests themselves, in the shape of its API, so the page's real code, the gateway's real content
// security policy and the real post and comment API are all exercised. With a real key in the
// environment (GIPHY_API_KEY=... npm run test:e2e) the one live test runs the whole journey against
// the real provider, and the stubbed tests are skipped.

const LIVE = process.env.E2E_GIPHY_LIVE === '1';
const IDS = ['orbitone1', 'orbittwo2', 'orbitthree3'];
const GIPHY = /^https:\/\/api\.giphy\.com\//;
const MEDIA = /^https:\/\/(media\d*|i)\.giphy\.com\//;

const media = (id: string, file: string) =>
  `https://media2.giphy.com/media/${id}/${file}?cid=e2e&ep=v1_gifs_search&rid=${file}&ct=g`;
const item = (id: string) => ({
  type: 'gif',
  id,
  title: `Orbit ${id} GIF`,
  images: {
    original: { url: media(id, 'giphy.gif') },
    original_still: { url: media(id, 'giphy_s.gif') },
    downsized: { url: media(id, 'giphy-downsized.gif') },
    fixed_width: { url: media(id, '200w.gif') },
    fixed_width_still: { url: media(id, '200w_s.gif') },
  },
});
const body = (data: unknown[]) => ({
  data,
  pagination: { total_count: data.length, count: data.length, offset: 0 },
  meta: { status: 200, msg: 'OK', response_id: 'e2e' },
});
/** An animated and a still picture in the proportions of a GIF, served as what "media.giphy.com" says. */
const picture = (still: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270">` +
  `<rect width="480" height="270" fill="#dbe7ff"/>` +
  `<circle cx="240" cy="135" r="48" fill="#b4c7f5"/>` +
  `<circle cx="${still ? 330 : 240}" cy="${still ? 135 : 60}" r="14" fill="#5d79c4">` +
  (still
    ? ''
    : `<animateTransform attributeName="transform" type="rotate" from="0 240 135" to="360 240 135" dur="2s" repeatCount="indefinite"/>`) +
  `</circle></svg>`;

interface Calls {
  search: string[];
  trending: number;
  lookups: string[][];
  /** Whether any request to GIPHY carried a cookie. */
  cookies: boolean;
}

/** Answers GIPHY's API and media from the spec, in the shape of its documentation. */
async function stubGiphy(
  page: Page,
  options: { search?: number; lookup?: number; known?: string[] } = {}
): Promise<Calls> {
  const calls: Calls = { search: [], trending: 0, lookups: [], cookies: false };
  const known = options.known ?? IDS;
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  const json = (route: Route, status: number, payload: unknown) =>
    route.fulfill({ status, headers: cors, body: JSON.stringify(payload) });

  await page.route(GIPHY, (route) => {
    const request = route.request();
    if (request.headers().cookie) calls.cookies = true;
    const url = new URL(request.url());
    if (url.pathname === '/v1/gifs/search') {
      calls.search.push(url.searchParams.get('q') ?? '');
      if (options.search && options.search >= 400) return json(route, options.search, { meta: {} });
      return json(route, 200, body(IDS.map(item)));
    }
    if (url.pathname === '/v1/gifs/trending') {
      calls.trending += 1;
      if (options.search && options.search >= 400) return json(route, options.search, { meta: {} });
      return json(route, 200, body(IDS.map(item)));
    }
    if (url.pathname === '/v1/gifs') {
      const ids = (url.searchParams.get('ids') ?? '').split(',');
      calls.lookups.push(ids);
      if (options.lookup && options.lookup >= 400) return json(route, options.lookup, { meta: {} });
      return json(route, 200, body(ids.filter((id) => known.includes(id)).map(item)));
    }
    return json(route, 404, { meta: {} });
  });
  await page.route(MEDIA, (route) =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*', 'content-type': 'image/svg+xml' },
      body: picture(/_s\.gif/.test(route.request().url())),
    })
  );
  return calls;
}

/** What the browser asks the gateway for under /api/gifs: nothing but the switch. */
function gatewayGifRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/gifs')) seen.push(url.pathname);
  });
  return seen;
}

const permalink = (id: string) => `https://giphy.com/gifs/${id}`;
const toolbarOf = (scope: Locator | Page) =>
  scope.getByRole('toolbar', { name: 'Text formatting' });
const picker = (page: Page) => page.getByRole('dialog', { name: 'Choose a GIF' });

/** Search, choose by keyboard, name it, and insert: the picker's whole journey. */
async function insertGif(
  page: Page,
  toolbar: Locator,
  options: { search: string; description: string; choice: number }
) {
  await toolbar.getByRole('button', { name: 'Add a GIF' }).click();
  const panel = picker(page);
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('searchbox', { name: 'Search GIFs' })).toBeFocused();
  await expect(panel.getByText('Powered by GIPHY')).toBeVisible();
  const grid = panel.getByRole('listbox', { name: 'GIF results' });
  await expect(grid.getByRole('option').first()).toBeVisible();
  await panel.getByRole('searchbox').fill(options.search);
  // The search goes out after a short pause in typing: the list is the search's before it is used.
  await expect(panel.getByText(/^Search results/)).toBeVisible();
  await expect(grid.getByRole('option').first()).toBeVisible();
  // By keyboard: from the search box into the results, along them, and Enter chooses.
  await page.keyboard.press('Tab');
  await expect(grid.getByRole('option').first()).toBeFocused();
  for (let step = 0; step < options.choice; step += 1) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const description = panel.getByLabel('Description (alt text)');
  await description.fill(options.description);
  await panel.getByRole('button', { name: 'Insert GIF' }).click();
  await expect(panel).toHaveCount(0);
}

async function publishPost(page: Page, title: string, bodyText: string) {
  await page.goto('/forum');
  await page.getByRole('button', { name: 'Create Post', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /Create/ }).first();
  await dialog.getByRole('textbox', { name: /^Title/ }).fill(title);
  await dialog.getByRole('combobox', { name: /^Category/ }).selectOption({ label: 'AI / Tech' });
  const box = dialog.getByRole('textbox', { name: /^Body/ });
  await box.fill(bodyText);
  return { dialog, box };
}

test('the stack has the picker on, the gateway only says so, and nothing is asked of GIPHY through it', async ({
  request,
}) => {
  const config = await request.get(`${gatewayURL}/api/gifs/config`);
  expect(config.status()).toBe(200);
  expect(config.headers()['cache-control']).toBe('no-store');
  const settings = (await config.json()) as { enabled: boolean; apiKey?: string };
  expect(settings.enabled).toBe(true);
  expect(settings.apiKey).toBeTruthy();

  // No search, no trending, no media of its own: GIPHY says not to proxy.
  for (const path of ['search?q=cat', 'trending', 'media/x.gif']) {
    expect((await request.get(`${gatewayURL}/api/gifs/${path}`)).status()).toBe(404);
  }
});

test('the content security policy lets the page reach GIPHY, and no other new origin', async ({
  request,
}) => {
  const response = await request.get(`${gatewayURL}/`);
  const policy = response.headers()['content-security-policy'];
  const connect = policy.split(';').find((part) => part.trim().startsWith('connect-src'));
  expect(connect?.trim().split(/\s+/)).toEqual(['connect-src', "'self'", 'https://api.giphy.com']);
});

test.describe('with GIPHY answered by the spec', () => {
  test.skip(LIVE, 'a real key is set: the live journey runs instead');

  test('an author finds a GIF by keyboard and publishes it in a post and in a comment; it survives a reload as a reference, and no copy is stored', async ({
    page,
    request,
    account,
  }, testInfo) => {
    const calls = await stubGiphy(page);
    const gateway = gatewayGifRequests(page);
    await signIn(page, account);
    const title = `GIF post ${account.username}`;

    // The post editor: the trending list first, then a search, then the choice.
    const { dialog, box } = await publishPost(page, title, 'Before the GIF.');
    await insertGif(page, toolbarOf(dialog), {
      search: 'orbit',
      description: 'A spinning orbit',
      choice: 1,
    });
    await expect(box).toHaveValue(`Before the GIF.![A spinning orbit](${permalink(IDS[1])})`);
    expect(calls.trending).toBeGreaterThanOrEqual(1);
    expect(calls.search).toContain('orbit');
    // The page asked GIPHY, not our gateway; with no cookie.
    expect(calls.cookies).toBe(false);

    // The preview shows it, looked up by its id.
    await dialog.getByRole('button', { name: 'Preview' }).click();
    const preview = dialog.getByRole('region', { name: 'Preview' });
    await expect(preview.getByRole('img', { name: 'A spinning orbit' })).toHaveAttribute(
      'src',
      media(IDS[1], 'giphy-downsized.gif')
    );
    expect(calls.lookups.flat()).toContain(IDS[1]);
    await testInfo.attach('1-preview.png', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    // Publish; the post page shows the card, with its description and a Pause button.
    const published = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/forum/posts' &&
        response.request().method() === 'POST'
    );
    await dialog.getByRole('button', { name: 'Publish post', exact: true }).click();
    const created = (await (await published).json()) as { slug: string; content: string };
    expect(created.content).toContain(permalink(IDS[1]));
    await page.goto(`/forum/${created.slug}`);
    const article = page.getByRole('article', { name: title });
    const gif = article.getByRole('img', { name: 'A spinning orbit' });
    await expect(gif).toHaveAttribute('src', media(IDS[1], 'giphy-downsized.gif'));
    await expect(article.getByRole('button', { name: 'Pause A spinning orbit' })).toBeVisible();
    await testInfo.attach('2-post.png', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    // What the server keeps is the reference: no media address, no file.
    const stored = (await (
      await request.get(`${gatewayURL}/api/forum/posts/${created.slug}`)
    ).json()) as {
      content: string;
    };
    expect(stored.content).toContain(permalink(IDS[1]));
    expect(stored.content).not.toMatch(/media\d*\.giphy\.com|giphy\.gif/);

    // The comment editor does the same journey.
    const comment = page.getByLabel('Add a comment');
    await comment.fill('A reaction: ');
    await insertGif(page, toolbarOf(page.locator('main')).last(), {
      search: 'orbit',
      description: 'Another orbit',
      choice: 2,
    });
    await expect(comment).toHaveValue(`A reaction: ![Another orbit](${permalink(IDS[2])})`);
    await page.getByRole('button', { name: 'Post comment' }).click();
    await expect(page.getByRole('img', { name: 'Another orbit' })).toBeVisible();

    // After a reload both are looked up again and shown, and the lookups were by id.
    calls.lookups.length = 0;
    await page.reload();
    await expect(page.getByRole('img', { name: 'A spinning orbit' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Another orbit' })).toBeVisible();
    // Each GIF was asked for once (the post's and the comment's arrive at different moments).
    expect(calls.lookups.flat().sort()).toEqual([IDS[1], IDS[2]].sort());

    // And only the switch was asked of the gateway.
    expect(gateway.every((path) => path === '/api/gifs/config')).toBe(true);
  });

  test('a published GIF can be paused and played, starts paused for someone who asked for less motion, and says what it is', async ({
    page,
    request,
    account,
  }, testInfo) => {
    await stubGiphy(page);
    await signIn(page, account);
    const slug = await createPostWithGif(request, account, IDS[0], 'Orbit loop');

    await page.goto(`/forum/${slug}`);
    const gif = page.getByRole('img', { name: 'Orbit loop' });
    await expect(gif).toHaveAttribute('src', media(IDS[0], 'giphy-downsized.gif'));
    const pause = page.getByRole('button', { name: 'Pause Orbit loop' });
    await pause.focus();
    await page.keyboard.press('Enter');
    await expect(gif).toHaveAttribute('src', media(IDS[0], 'giphy_s.gif'));
    await expect(page.getByRole('button', { name: 'Play Orbit loop' })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(gif).toHaveAttribute('src', media(IDS[0], 'giphy-downsized.gif'));

    // Reduced motion: the still picture first, and Play.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload();
    await expect(page.getByRole('img', { name: 'Orbit loop' })).toHaveAttribute(
      'src',
      media(IDS[0], 'giphy_s.gif')
    );
    await expect(page.getByRole('button', { name: 'Play Orbit loop' })).toBeVisible();
    await testInfo.attach('reduced-motion.png', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  });

  test('when GIPHY refuses or is gone, the draft and the editor are untouched, and a published text still reads', async ({
    page,
    request,
    account,
  }) => {
    const calls = await stubGiphy(page, { search: 429, lookup: 500 });
    await signIn(page, account);

    const { dialog, box } = await publishPost(page, `GIF down ${account.username}`, 'My draft.');
    await toolbarOf(dialog).getByRole('button', { name: 'Add a GIF' }).click();
    const panel = picker(page);
    await expect(panel.getByRole('alert')).toContainText(
      'GIFs are unavailable right now. You can keep editing your draft.'
    );
    await expect(panel.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    // Escape closed only the picker; the dialog and the draft are as they were, and typing goes on.
    await expect(dialog).toBeVisible();
    await expect(box).toHaveValue('My draft.');
    await box.press('End');
    await box.pressSequentially(' Still writing.');
    await expect(box).toHaveValue('My draft. Still writing.');
    expect(calls.cookies).toBe(false);

    // A published text with a GIF that cannot be looked up still reads, with a link to its page.
    const slug = await createPostWithGif(request, account, IDS[0], 'Orbit loop');
    await page.goto(`/forum/${slug}`);
    await expect(page.getByText('Could not load this GIF')).toBeVisible();
    await expect(page.getByRole('link', { name: 'GIF: Orbit loop' })).toHaveAttribute(
      'href',
      permalink(IDS[0])
    );
    await expect(page.getByText('A post with a GIF.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  test('a refusal or a used-up quota is said as such, and a failed lookup can be tried again', async ({
    page,
    request,
    account,
  }) => {
    await stubGiphy(page, { lookup: 429 });
    await signIn(page, account);
    const slug = await createPostWithGif(request, account, IDS[0], 'Orbit loop');

    await page.goto(`/forum/${slug}`);
    await expect(page.getByText('GIFs are unavailable right now')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'GIF: Orbit loop' })).toBeVisible();

    // GIPHY answers again (a new hour, a restart): Retry shows the GIF without a reload.
    await page.unroute(GIPHY);
    await stubGiphy(page, { lookup: 500 });
    await page.reload();
    await expect(page.getByText('Could not load this GIF')).toBeVisible();
    await page.unroute(GIPHY);
    await stubGiphy(page);
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('img', { name: 'Orbit loop' })).toBeVisible();
  });

  test('a GIF that GIPHY no longer has is said to be gone', async ({ page, request, account }) => {
    await stubGiphy(page, { known: [] });
    await signIn(page, account);
    const slug = await createPostWithGif(request, account, IDS[0], 'Orbit loop');

    await page.goto(`/forum/${slug}`);

    await expect(page.getByText('GIF unavailable')).toBeVisible();
    await expect(page.getByRole('link', { name: 'GIF: Orbit loop' })).toBeVisible();
  });

  for (const theme of ['light', 'dark']) {
    test(`the picker and the card fit 1280, 390 and 320 px in the ${theme} theme, are readable, and show where the focus is`, async ({
      page,
      request,
      account,
    }, testInfo) => {
      await stubGiphy(page);
      await signIn(page, account);
      const slug = await createPostWithGif(request, account, IDS[0], 'Orbit loop');
      await page.addStyleTag({
        content: '*, *::before, *::after { transition: none !important; }',
      });

      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`/forum/${slug}`);
        await page.evaluate(
          (value) => document.documentElement.setAttribute('data-theme', value),
          theme
        );

        // The card.
        const card = page.getByRole('article').locator('figure');
        await expect(card).toBeVisible();
        expect(await noSideScroll(page), `card ${width}`).toBe(true);
        const toggle = card.getByRole('button', { name: /^Pause / });
        expect((await toggle.boundingBox())!.height, `toggle ${width}`).toBeGreaterThanOrEqual(44);
        expect(await contrast(card.locator('figcaption span'))).toBeGreaterThanOrEqual(4.5);
        expect(await contrast(toggle)).toBeGreaterThanOrEqual(4.5);
        await toggle.focus();
        await page.keyboard.press('Shift');
        const ring = await toggle.evaluate((element) => {
          const style = getComputedStyle(element);
          return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
        });
        expect(ring.style).not.toBe('none');
        expect(ring.width).toBeGreaterThanOrEqual(2);
        expect(await contrast(toggle, 'outlineColor'), `ring ${width}`).toBeGreaterThanOrEqual(3);
        await testInfo.attach(`card-${theme}-${width}.png`, {
          body: await page.screenshot(),
          contentType: 'image/png',
        });

        // The picker, opened from the comment editor.
        await page.getByLabel('Add a comment').scrollIntoViewIfNeeded();
        await toolbarOf(page.locator('main'))
          .last()
          .getByRole('button', { name: 'Add a GIF' })
          .click();
        const panel = picker(page);
        await expect(panel.getByRole('option').first()).toBeVisible();
        expect(await noSideScroll(page), `picker ${width}`).toBe(true);
        const box = (await panel.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(await contrast(panel.getByText('Powered by GIPHY'))).toBeGreaterThanOrEqual(4.5);
        await testInfo.attach(`picker-${theme}-${width}.png`, {
          body: await page.screenshot(),
          contentType: 'image/png',
        });
        await page.keyboard.press('Escape');
        await expect(panel).toHaveCount(0);
      }
    });
  }
});

test.describe('with the real GIPHY', () => {
  test.skip(!LIVE, 'set GIPHY_API_KEY to run the live journey');

  test('search, choose, insert, publish and read again in a post and in a comment, against the real provider', async ({
    page,
    request,
    account,
  }, testInfo) => {
    test.setTimeout(120_000);
    const asked: { url: string; cookie: boolean }[] = [];
    page.on('request', (call) => {
      if (GIPHY.test(call.url()))
        asked.push({ url: call.url(), cookie: Boolean(call.headers().cookie) });
    });
    const gateway = gatewayGifRequests(page);
    await signIn(page, account);
    const title = `Live GIF ${account.username}`;

    const { dialog } = await publishPost(page, title, 'Live: ');
    await insertGif(page, toolbarOf(dialog), { search: 'cat', description: 'A cat', choice: 0 });
    const published = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/forum/posts' &&
        response.request().method() === 'POST'
    );
    await dialog.getByRole('button', { name: 'Publish post', exact: true }).click();
    const created = (await (await published).json()) as { slug: string; content: string };
    expect(created.content).toMatch(/\]\(https:\/\/giphy\.com\/gifs\/[A-Za-z0-9]+\)/);
    expect(created.content).not.toMatch(/media\d*\.giphy\.com/);

    await page.goto(`/forum/${created.slug}`);
    const gif = page.getByRole('article', { name: title }).getByRole('img', { name: 'A cat' });
    await expect(gif).toBeVisible();
    await expect
      .poll(() => gif.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    expect(new URL((await gif.getAttribute('src'))!).hostname).toMatch(
      /^(media\d*|i)\.giphy\.com$/
    );

    await page.getByLabel('Add a comment').fill('Live reaction: ');
    await insertGif(page, toolbarOf(page.locator('main')).last(), {
      search: 'dog',
      description: 'A dog',
      choice: 0,
    });
    await page.getByRole('button', { name: 'Post comment' }).click();
    await expect(page.getByRole('img', { name: 'A dog' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('img', { name: 'A cat' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'A dog' })).toBeVisible();
    await testInfo.attach('live.png', { body: await page.screenshot(), contentType: 'image/png' });

    // Directly from the page, with no cookie, and nothing through the gateway but the switch.
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((call) => !call.cookie)).toBe(true);
    expect(asked.some((call) => /\/v1\/gifs\/(search|trending)/.test(call.url))).toBe(true);
    expect(gateway.every((path) => path === '/api/gifs/config')).toBe(true);
    const stored = (await (
      await request.get(`${gatewayURL}/api/forum/posts/${created.slug}`)
    ).json()) as {
      content: string;
    };
    expect(stored.content).not.toMatch(/media\d*\.giphy\.com/);
  });
});

async function createPostWithGif(
  request: APIRequestContext,
  account: Identity,
  id: string,
  description: string
): Promise<string> {
  const headers = await apiSignIn(request, account);
  const categories = await (await request.get(`${gatewayURL}/api/forum/categories`)).json();
  const created = await request.post(`${gatewayURL}/api/forum/posts`, {
    headers,
    data: {
      title: `GIF ${account.username} ${id}`,
      content: `A post with a GIF.\n\n![${description}](${permalink(id)})`,
      categoryId: categories[0].id,
    },
  });
  expect(created.status()).toBe(201);
  return ((await created.json()) as { slug: string }).slug;
}

async function noSideScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
}

/** A colour property of an element against what is behind it, as a contrast ratio. */
async function contrast(locator: Locator, property: 'color' | 'outlineColor' = 'color') {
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
