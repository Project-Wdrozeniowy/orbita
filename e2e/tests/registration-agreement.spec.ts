import type { Locator, Page } from '@playwright/test';
import { test, expect, apiResponse } from '../support/fixtures.js';

// PWDRZ-248: the registration form requires "I agree to the Terms of Service and Privacy Policy", and
// both documents are reachable from the form before the agreement is given, by mouse and by keyboard,
// without losing what was typed. The general data explanation keeps its own, accurate label.
// The two documents are drafts until the project owner approves them, and say so.

const TERMS = { path: '/terms', title: 'Terms of Service' };
const POLICY = { path: '/privacy-policy', title: 'Privacy Policy' };
const DATA = { path: '/privacy', title: 'My data and privacy' };

async function fillForm(
  page: Page,
  identity: { username: string; email: string; password: string }
) {
  await page.getByLabel('Username', { exact: true }).fill(identity.username);
  await page.getByLabel('Display Name', { exact: true }).fill('E2E User');
  await page.getByLabel('Email', { exact: true }).fill(identity.email);
  await page.getByLabel('Password', { exact: true }).fill(identity.password);
  await page.getByLabel('Confirm Password', { exact: true }).fill(identity.password);
}

async function expectKept(
  page: Page,
  identity: { username: string; email: string; password: string }
) {
  await expect(page.getByLabel('Username', { exact: true })).toHaveValue(identity.username);
  await expect(page.getByLabel('Display Name', { exact: true })).toHaveValue('E2E User');
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue(identity.email);
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue(identity.password);
  await expect(page.getByLabel('Confirm Password', { exact: true })).toHaveValue(identity.password);
}

/** A colour property of an element against what is behind it, as a contrast ratio. */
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

test('every document the agreement names opens from the form, by mouse and by keyboard, and the form keeps what was typed', async ({
  page,
  identity,
}, testInfo) => {
  await page.goto('/register');
  await fillForm(page, identity);
  const checkbox = page.getByRole('checkbox', {
    name: 'I agree to the Terms of Service and Privacy Policy',
  });
  await expect(checkbox).not.toBeChecked();
  await testInfo.attach('1-form.png', { body: await page.screenshot(), contentType: 'image/png' });

  // Mouse: the Terms open in a new tab, which says what it is; this tab is untouched.
  const form = page.getByRole('main');
  const termsLink = form.getByRole('link', { name: 'Terms of Service', exact: true });
  const [termsTab] = await Promise.all([page.waitForEvent('popup'), termsLink.click()]);
  await expect(termsTab).toHaveURL(new RegExp(`${TERMS.path}$`));
  await expect(termsTab.getByRole('heading', { level: 1, name: TERMS.title })).toBeVisible();
  await expect(termsTab.getByRole('note', { name: 'Status of this document' })).toContainText(
    /draft/i
  );
  expect(await termsTab.title()).toBe('Terms of Service · Orbita');
  await testInfo.attach('2-terms.png', {
    body: await termsTab.screenshot(),
    contentType: 'image/png',
  });
  await termsTab.close();
  await expectKept(page, identity);
  await expect(checkbox).not.toBeChecked();

  // Keyboard: from the box, Tab reaches each link, and Enter opens it.
  await checkbox.focus();
  await page.keyboard.press('Tab');
  await expect(termsLink).toBeFocused();
  await page.keyboard.press('Tab');
  const policyLink = form.getByRole('link', { name: 'Privacy Policy', exact: true });
  await expect(policyLink).toBeFocused();
  const [policyTab] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('Enter')]);
  await expect(policyTab).toHaveURL(new RegExp(`${POLICY.path}$`));
  await expect(policyTab.getByRole('heading', { level: 1, name: POLICY.title })).toBeVisible();
  await testInfo.attach('3-policy.png', {
    body: await policyTab.screenshot(),
    contentType: 'image/png',
  });
  await policyTab.close();
  // Back in the form, the focus is where it was, and so is everything typed.
  await expect(policyLink).toBeFocused();
  await expectKept(page, identity);

  // The data explanation is its own thing, labelled as such, and opens the same way.
  await page.keyboard.press('Tab');
  const dataLink = form.getByRole('link', {
    name: 'How Orbita uses your data (opens in a new tab)',
  });
  await expect(dataLink).toBeFocused();
  const [dataTab] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('Enter')]);
  await expect(dataTab).toHaveURL(new RegExp(`${DATA.path}$`));
  await expect(dataTab.getByRole('heading', { level: 1, name: DATA.title })).toBeVisible();
  await dataTab.close();
  await expectKept(page, identity);

  // Following a document link does not give the agreement.
  await expect(checkbox).not.toBeChecked();
});

test('registration still needs the agreement, and works once it is given', async ({
  page,
  identity,
}) => {
  await page.goto('/register');
  await fillForm(page, identity);

  // Without the agreement: the field error names both documents, nothing is sent, nothing is lost.
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/auth/register')) sent += 1;
  });
  await page.getByRole('button', { name: 'Create Account', exact: true }).click();
  await expect(
    page.getByText('You must agree to the Terms of Service and Privacy Policy', { exact: true })
  ).toBeVisible();
  await expect(page.getByRole('checkbox')).toBeFocused();
  expect(sent).toBe(0);
  await expectKept(page, identity);
  // The documents can be read from the error, too.
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Terms of Service', exact: true })
  ).toBeVisible();

  // With it: the account is created, and the request carries only the API's fields.
  await page.getByRole('checkbox').check();
  const registration = apiResponse(page, '/auth/register', 'POST');
  await page.getByRole('button', { name: 'Create Account', exact: true }).click();
  const registered = await registration;
  expect(registered.status()).toBe(201);
  expect(JSON.parse(registered.request().postData() ?? '{}')).toEqual({
    username: identity.username,
    email: identity.email,
    password: identity.password,
    displayName: 'E2E User',
  });
});

test('the documents are readable pages: sections, anchors, links between them, and a way in from every footer', async ({
  page,
}) => {
  for (const document of [TERMS, POLICY]) {
    await page.goto(document.path);
    await expect(page.getByRole('heading', { level: 1, name: document.title })).toBeVisible();
    const sections = page.getByRole('article').getByRole('heading', { level: 2 });
    expect(await sections.count()).toBeGreaterThanOrEqual(10);
    // The table of contents reaches every section.
    const toc = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
    expect(await toc.count()).toBe(await sections.count());
    const last = toc.last();
    const lastName = (await last.textContent())!;
    await last.click();
    await expect(page).toHaveURL(/#/);
    await expect(sections.filter({ hasText: lastName })).toBeInViewport();
  }

  // A link from one document into a section of the other lands on that section.
  await page.goto(TERMS.path);
  await page.getByRole('article').getByRole('link', { name: 'Privacy Policy' }).first().click();
  await expect(page).toHaveURL(new RegExp(`${POLICY.path}`));
  await page.goto(`${POLICY.path}#9-deleting-your-account`);
  await expect(
    page.getByRole('heading', { level: 2, name: '9. Deleting your account' })
  ).toBeInViewport();

  // Every footer leads to both documents: the main one, and the one of the sign-in and registration pages.
  for (const path of ['/forum', '/login', '/register']) {
    await page.goto(path);
    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
      'href',
      TERMS.path
    );
    await expect(footer.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
      'href',
      POLICY.path
    );
  }
});

test('the form and the documents fit 1280, 390 and 320 px in both themes, are readable, and show where the focus is', async ({
  page,
}, testInfo) => {
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  const theme = (value: string) =>
    page.evaluate((v) => document.documentElement.setAttribute('data-theme', v), value);
  const fits = async (what: string, width: number) =>
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `${what} ${width}`
    ).toBe(true);

  for (const value of ['light', 'dark']) {
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });

      // The form: the two links, the line about the new tab, the data link.
      await page.goto('/register');
      await theme(value);
      await fits('register', width);
      for (const link of ['Terms of Service', 'Privacy Policy']) {
        const target = page.getByRole('main').getByRole('link', { name: link, exact: true });
        await target.scrollIntoViewIfNeeded();
        const box = (await target.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(await contrastOf(target), `${link} ${value} ${width}`).toBeGreaterThanOrEqual(4.5);
        await target.focus();
        await page.keyboard.press('Shift');
        const ring = await target.evaluate((element) => {
          const style = getComputedStyle(element);
          return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
        });
        expect(ring.style, `${link} ring ${value} ${width}`).not.toBe('none');
        expect(ring.width).toBeGreaterThanOrEqual(2);
        expect(
          await contrastOf(target, 'outlineColor'),
          `${link} ring ${value} ${width}`
        ).toBeGreaterThanOrEqual(3);
      }
      const hint = page.getByText(
        'Both documents open in a new tab, so what you typed stays here.'
      );
      expect(await contrastOf(hint), `hint ${value} ${width}`).toBeGreaterThanOrEqual(4.5);
      await page.getByRole('checkbox').scrollIntoViewIfNeeded();
      await testInfo.attach(`form-${value}-${width}.png`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });

      // The documents: no sideways scroll, readable text, links and the draft note.
      for (const document of [TERMS, POLICY]) {
        await page.goto(document.path);
        await theme(value);
        await fits(document.path, width);
        const article = page.getByRole('article');
        expect(
          await contrastOf(article.locator('p').first()),
          `${document.path} text ${value} ${width}`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          await contrastOf(article.getByRole('link').first()),
          `${document.path} link ${value} ${width}`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          await contrastOf(
            page.getByRole('note', { name: 'Status of this document' }).locator('p')
          ),
          `${document.path} note ${value} ${width}`
        ).toBeGreaterThanOrEqual(4.5);
        const toc = page
          .getByRole('navigation', { name: 'On this page' })
          .getByRole('link')
          .first();
        expect(
          await contrastOf(toc),
          `${document.path} contents ${value} ${width}`
        ).toBeGreaterThanOrEqual(4.5);
        await toc.focus();
        await page.keyboard.press('Shift');
        expect(
          await contrastOf(toc, 'outlineColor'),
          `${document.path} contents ring ${value} ${width}`
        ).toBeGreaterThanOrEqual(3);
        await testInfo.attach(`${document.path.slice(1)}-${value}-${width}.png`, {
          body: await page.screenshot(),
          contentType: 'image/png',
        });
      }
    }
  }
});
