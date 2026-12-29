// Compares a running instance loaded with the synthetic demo dataset to the oracle (PWDRZ-187).
//
//   node tools/demo-data/check.mjs [--base http://127.0.0.1:3200] --anchor YYYY-MM-DD
//
// --anchor is the day the dataset was loaded for (default: today in UTC). Figures are
// compared by calendar date, so the check also works on later days.
//
// It signs in as demo_ben and demo_cleo. demo_cleo publishes its analytics summary and
// withdraws it again; nothing else is written.

import { parseArgs } from 'node:util';
import {
  DAY,
  LAST_DAY,
  ownDay,
  ownPosts,
  posts,
  PROFILE_CONTROLS,
  profileSummary,
  publicBetween,
  publicDay,
} from './oracle.mjs';

const { values } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:3200' },
    anchor: { type: 'string', default: new Date().toISOString().slice(0, 10) },
  },
});

const base = new URL(values.base);
if (
  !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) ||
  !['http:', 'https:'].includes(base.protocol) ||
  base.href !== `${base.origin}/`
) {
  throw new Error('--base must be a loopback HTTP(S) origin for the synthetic demo.');
}
const anchor = Date.parse(`${values.anchor}T00:00:00Z`);
if (Number.isNaN(anchor) || new Date(anchor).toISOString().slice(0, 10) !== values.anchor) {
  console.error(`Invalid --anchor ${values.anchor}; use YYYY-MM-DD`);
  process.exit(2);
}

const all = posts();
const collectedFrom = anchor - LAST_DAY * DAY;
let failures = 0;

function expectEqual(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
  );
}

function request(path, options = {}) {
  return fetch(`${base.origin}/api${path}`, {
    ...options,
    headers: { Accept: 'application/json', ...options.headers },
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  });
}

async function get(path) {
  const response = await request(path);
  return { status: response.status, body: response.ok ? await response.json() : null };
}

for (const period of ['7d', '30d']) {
  const { status, body } = await get(`/analytics/public/activity?period=${period}`);
  expectEqual(`GET /analytics/public/activity?period=${period} status`, status, 200);
  if (!body) continue;
  const expected = body.days.map((day) => {
    const date = Date.parse(`${day.date}T00:00:00Z`);
    const measured = date >= collectedFrom;
    return {
      date: day.date,
      ...publicDay((anchor - date) / DAY, all),
      openingsMeasured: measured,
      openings: measured ? publicBetween(date - anchor, date - anchor + DAY, all).openings : null,
    };
  });
  const actual = body.days.map(({ date, posts: p, comments, openingsMeasured, openings }) => ({
    date,
    posts: p,
    comments,
    openingsMeasured,
    openings,
  }));
  expectEqual(`${period} daily rows count`, actual.length, Number.parseInt(period, 10));
  expectEqual(`${period} daily rows`, actual, expected);
  expectEqual(
    `${period} totals`,
    [body.totalPosts, body.totalComments],
    [expected.reduce((s, d) => s + d.posts, 0), expected.reduce((s, d) => s + d.comments, 0)]
  );
}

const feed = await get('/forum/posts?size=1');
expectEqual(
  'public posts in the feed',
  feed.body?.totalElements,
  all.filter((p) => p.isPublic).length
);

for (const post of [...all].sort((a, b) => b.openings - a.openings).slice(0, 3)) {
  const detail = await get(`/forum/posts/${post.slug}`);
  expectEqual(
    `${post.slug} viewCount, commentCount, voteScore`,
    [detail.body?.viewCount, detail.body?.commentCount, detail.body?.voteScore],
    [post.openings, post.comments.filter((c) => c.status !== 'DELETED').length, post.score]
  );
}

for (const status of ['DRAFT', 'DELETED']) {
  const control = all.find((p) => p.status === status);
  expectEqual(
    `${status.toLowerCase()} control ${control.slug} is hidden from guests`,
    (await get(`/forum/posts/${control.slug}`)).status,
    404
  );
}

/** Days before the anchor of a UTC day or instant. */
const before = (date) => Math.round((anchor - Date.parse(date)) / DAY);
/** A window of the API relative to the anchor, as the oracle counts it. */
const expectedIn = (window) =>
  publicBetween(Date.parse(window.start) - anchor, Date.parse(window.end) - anchor, all);

for (const period of ['7d', '30d']) {
  const { body } = await get(`/analytics/public/comparison?period=${period}`);
  if (body) {
    console.log(
      `${period} comparison UTC windows: ${body.previous.start} to ${body.previous.end}, ${body.current.start} to ${body.current.end}`
    );
    const currentLength = Date.parse(body.current.end) - Date.parse(body.current.start);
    expectEqual(
      `${period} comparison adjacent equal windows`,
      [
        Date.parse(body.previous.end),
        Date.parse(body.previous.end) - Date.parse(body.previous.start),
      ],
      [Date.parse(body.current.start), currentLength]
    );
    expectEqual(
      `${period} opening collection start`,
      Date.parse(body.openingsCollectedFrom),
      collectedFrom
    );
  }
  for (const name of ['current', 'previous']) {
    const { posts: p, comments, openings } = body?.[name] ?? {};
    // Without any coverage there is no figure to compare.
    const expected = body ? expectedIn(body[name]) : null;
    if (expected && Date.parse(body[name].end) <= collectedFrom) expected.openings = null;
    expectEqual(`${period} comparison, ${name} window`, { posts: p, comments, openings }, expected);
  }

  const distribution = (await get(`/analytics/public/categories?period=${period}`)).body;
  const newest = distribution ? before(distribution.windowEnd) + 1 : 0;
  const counted = all.filter(
    (post) => post.isPublic && post.k >= newest && post.k < newest + Number.parseInt(period, 10)
  );
  expectEqual(
    `${period} categories`,
    distribution?.categories.map((row) => [row.category?.slug ?? null, row.posts]),
    distribution?.categories.map((row) => {
      const slug = row.category?.slug ?? null;
      return [slug, counted.filter((post) => post.category === slug).length];
    })
  );
  expectEqual(`${period} categories total`, distribution?.totalPosts, counted.length);
}

/** Signs in to a synthetic account; returns requests that carry its session. */
async function signIn(username) {
  const cookies = new Map();
  const send = async (path, options = {}) => {
    const response = await request(path, {
      ...options,
      headers: {
        Accept: 'application/json',
        Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        ...options.headers,
      },
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie);
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    const text = await response.text();
    return { status: response.status, body: response.ok && text ? JSON.parse(text) : null };
  };
  const write = async (method, path, json) => {
    const csrf = (await send('/auth/csrf')).body;
    return send(path, {
      method,
      headers: { 'Content-Type': 'application/json', [csrf.headerName]: csrf.token },
      body: json && JSON.stringify(json),
    });
  };
  const login = await write('POST', '/auth/login', { username, password: 'orbita-demo-only' });
  expectEqual(`sign-in as ${username}`, login.status, 204);
  if (login.status !== 204)
    throw new Error(`Cannot check member data without the ${username} demo session.`);
  return { read: (path) => send(path), write };
}

// The summary of demo_ben is private, which must not affect the own figures.
const ben = await signIn('demo_ben');
const featured = all.find((post) => post.slug === 'demo-3-0');
const featuredId = (await get(`/forum/posts/${featured.slug}`)).body?.id;
if (!featuredId) throw new Error(`Cannot find the public demo post ${featured.slug}.`);
const openingPath = `/analytics/me/posts/${featuredId}/openings?period=30d`;
expectEqual('guest cannot read owner openings', (await get(openingPath)).status, 401);
const trend = await ben.read(openingPath);
expectEqual('Ben can read his post openings', trend.status, 200);
if (trend.body) {
  const report = trend.body;
  expectEqual(
    'owner openings post and collection start',
    [report.postId, Date.parse(report.collectedFrom)],
    [featuredId, collectedFrom]
  );
  const start = Date.parse(report.windowStart);
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = start + index * DAY;
    const measured = date >= collectedFrom;
    const openings = featured.openingTimes.filter(
      (at) => at >= date - anchor && at < date - anchor + DAY
    ).length;
    return {
      date: new Date(date).toISOString().slice(0, 10),
      measured,
      openings: measured ? openings : null,
    };
  });
  expectEqual('Ben daily openings (date, coverage and count)', report.days, days);
  expectEqual(
    'Ben total openings for the window',
    report.totalOpenings,
    days.reduce((sum, day) => sum + (day.openings ?? 0), 0)
  );
}
for (const period of ['7d', '30d']) {
  const days = Number.parseInt(period, 10);
  const series = (await ben.read(`/analytics/me/activity?period=${period}`)).body;
  expectEqual(
    `demo_ben own activity, ${period}`,
    series?.days.map(({ date, posts: p, comments }) => ({ date, posts: p, comments })),
    series?.days.map(({ date }) => ({ date, ...ownDay(2, before(date), all) }))
  );

  const report = (await ben.read(`/analytics/me/posts?period=${period}&size=50`)).body;
  const oldest = report ? before(report.windowStart) + 1 : days;
  expectEqual(
    `demo_ben own posts, ${period}`,
    report?.posts.content.map((post) =>
      Object.fromEntries(Object.keys(ownPosts(2, days, all)[0]).map((key) => [key, post[key]]))
    ),
    ownPosts(2, oldest, all)
  );
}

const [[, published], [, unpublished], [, revoked]] = PROFILE_CONTROLS;
async function expectSummary(label, member, username, period) {
  const { body } = await get(`/analytics/public/profiles/${username}/summary?period=${period}`);
  const oldest = body ? before(body.windowStart) + 1 : 0;
  expectEqual(
    label,
    { posts: body?.postCount, comments: body?.commentCount },
    profileSummary(member, oldest, all)
  );
}
const summaryStatus = async (username) =>
  (await get(`/analytics/public/profiles/${username}/summary`)).status;

await expectSummary(`${published} published summary, 7d`, 1, published, '7d');
await expectSummary(`${published} published summary, 30d`, 1, published, '30d');
expectEqual(`${unpublished} private summary`, await summaryStatus(unpublished), 404);

const cleo = await signIn(revoked);
expectEqual(
  'another member cannot read Ben’s openings',
  (await cleo.read(openingPath)).status,
  404
);
const visibility = '/users/me/analytics-visibility';
const initialVisibility = await summaryStatus(revoked);
expectEqual(`${revoked} summary before publishing`, initialVisibility, 404);
if (initialVisibility === 404) {
  try {
    expectEqual(
      'publish Cleo’s summary',
      (await cleo.write('PUT', visibility, { enabled: true })).status,
      200
    );
    await expectSummary(`${revoked} summary while published, 30d`, 3, revoked, '30d');
  } finally {
    expectEqual(
      'revoke Cleo’s summary',
      (await cleo.write('PUT', visibility, { enabled: false })).status,
      200
    );
  }
  expectEqual(`${revoked} summary after revoking`, await summaryStatus(revoked), 404);
}

console.log(failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
