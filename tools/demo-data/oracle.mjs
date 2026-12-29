// Expected figures of the synthetic demo dataset (PWDRZ-187).
//
// An independent re-implementation of the rules in load-demo-data.sql, used
// as the oracle: `check.mjs` compares the running API with it, and
// `node tools/demo-data/oracle.mjs` prints the tables in the README.

import { pathToFileURL } from 'node:url';

export const FIRST_DAY = 1;
export const LAST_DAY = 69;
export const QUIET_DAYS = new Set([9, 10, 11, 25, 41, 42, 55]);
export const CATEGORIES = ['ai', 'gaming', 'politics', 'science', 'business', 'education', 'news'];
export const MEMBERS = 10;
export const ACCOUNTS = MEMBERS + 1;

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const postsOn = (k) => {
  if (QUIET_DAYS.has(k)) return 0;
  if (k === 3) return 9;
  if (k === 34) return 7;
  return 1 + ((k * 7) % 4);
};

const statusOf = (k, j) => {
  if ((k * 5 + j) % 23 === 0) return 'DRAFT';
  if ((k * 5 + j) % 23 === 11) return 'DELETED';
  if ((k * 5 + j) % 29 === 7) return 'LOCKED';
  return 'PUBLISHED';
};

const openingsOf = (k, j) => {
  if (k === 3 && j === 0) return 40;
  if (k === 34 && j === 0) return 25;
  return 1 + ((k + j) % 5);
};

/** Member numbers and names of the profile summary controls: published, private, published and revoked. */
export const PROFILE_CONTROLS = [
  [1, 'demo_ana'],
  [2, 'demo_ben'],
  [3, 'demo_cleo'],
];

// Extra messages in the authored discussion fixtures, as day, member and UTC hour.
const EDITORIAL_COMMENTS = new Map([
  ['demo-3-0', [[3, 2, 17]]],
  [
    'demo-5-1',
    [
      [5, 2, 16],
      [5, 3, 18],
      [5, 1, 19],
    ],
  ],
]);

/**
 * Every post with what the loader derives from it; `k` is days before the anchor.
 * `at` and `openingTimes` are milliseconds after 00:00 UTC of the anchor day, so they are negative.
 */
export function posts() {
  const result = [];
  for (let k = FIRST_DAY; k <= LAST_DAY; k++) {
    for (let j = 0; j < postsOn(k); j++) {
      const status = statusOf(k, j);
      const isPublic = status === 'PUBLISHED' || status === 'LOCKED';
      const author = 1 + ((k * 3 + j) % 8);
      const category = (k + 2 * j) % 8;
      const slug = `demo-${k}-${j}`;
      const comments = [];
      const openingTimes = [];
      if (status !== 'DRAFT') {
        for (let i = 0; i < (k + 3 * j) % 4; i++) {
          const day = k - i;
          if (day < FIRST_DAY || QUIET_DAYS.has(day)) continue;
          const n = k + j + i;
          comments.push({
            day,
            author: 1 + ((n + 4) % 10),
            at: -day * DAY + 15 * HOUR + (i * 13 + j * 3) * MINUTE,
            status: n % 13 === 0 ? 'HIDDEN' : n % 17 === 5 ? 'DELETED' : 'VISIBLE',
          });
        }
      }
      for (const [day, member, hour] of EDITORIAL_COMMENTS.get(slug) ?? []) {
        comments.push({ day, author: member, at: -day * DAY + hour * HOUR, status: 'VISIBLE' });
      }
      let votes = 0;
      let score = 0;
      if (isPublic) {
        for (let v = 1; v <= MEMBERS; v++) {
          if (v === author || (k * j + v) % 3 !== 0) continue;
          votes++;
          score += (k + v) % 4 === 0 ? -1 : 1;
        }
        for (let t = 0; t < openingsOf(k, j); t++) {
          const day = k - (t % 3);
          if (day >= FIRST_DAY) openingTimes.push(-day * DAY + 16 * HOUR + t * MINUTE);
        }
      }
      result.push({
        k,
        j,
        slug,
        status,
        isPublic,
        author,
        at: -k * DAY + 6 * HOUR + j * 47 * MINUTE,
        category: category === 0 ? null : CATEGORIES[category - 1],
        comments,
        votes,
        score,
        openings: openingTimes.length,
        openingTimes,
      });
    }
  }
  return result;
}

/** Public posts and visible comments on them for the day `k` days before the anchor (172's rules). */
export function publicDay(k, all = posts()) {
  let postCount = 0;
  let commentCount = 0;
  for (const post of all) {
    if (!post.isPublic) continue;
    if (post.k === k) postCount++;
    commentCount += post.comments.filter((c) => c.day === k && c.status === 'VISIBLE').length;
  }
  return { posts: postCount, comments: commentCount };
}

/** Totals of the window of `days` days that ends `endsBefore` days before the anchor, inclusive. */
export function windowTotals(days, endsBefore = 0, all = posts()) {
  const totals = { posts: 0, comments: 0 };
  for (let k = endsBefore; k < endsBefore + days; k++) {
    const day = publicDay(k, all);
    totals.posts += day.posts;
    totals.comments += day.comments;
  }
  return totals;
}

/** Public posts per category created in the window, with uncategorized posts under `null`. */
export function categoryCounts(days, all = posts()) {
  const counts = new Map([[null, 0], ...CATEGORIES.map((slug) => [slug, 0])]);
  for (const post of all) {
    if (post.isPublic && post.k < days) counts.set(post.category, counts.get(post.category) + 1);
  }
  return counts;
}

const visible = (comment) => comment.status === 'VISIBLE';

/** Public posts, visible comments on them and their openings from `start` (inclusive) to `end`. */
export function publicBetween(start, end, all = posts()) {
  const inside = (at) => at >= start && at < end;
  const shown = all.filter((post) => post.isPublic);
  return {
    posts: shown.filter((post) => inside(post.at)).length,
    comments: shown.flatMap((post) => post.comments).filter((c) => visible(c) && inside(c.at))
      .length,
    openings: shown.flatMap((post) => post.openingTimes).filter(inside).length,
  };
}

/** A member's own activity on a day: public posts, and visible comments on any post (204's rules). */
export function ownDay(member, k, all = posts()) {
  return {
    posts: all.filter((post) => post.isPublic && post.author === member && post.k === k).length,
    comments: all
      .flatMap((post) => post.comments)
      .filter((c) => visible(c) && c.author === member && c.day === k).length,
  };
}

/** A member's public summary of the last `days` days; unlike 204's, only comments on public posts. */
export function profileSummary(member, days, all = posts()) {
  const shown = all.filter((post) => post.isPublic);
  return {
    posts: shown.filter((post) => post.author === member && post.k < days).length,
    comments: shown
      .flatMap((post) => post.comments)
      .filter((c) => visible(c) && c.author === member && c.day < days).length,
  };
}

/** A member's posts with the response in the last `days` days (205's rules), newest first. */
export function ownPosts(member, days, all = posts()) {
  return all
    .filter((post) => post.author === member && post.status !== 'DELETED')
    .sort((a, b) => b.at - a.at)
    .map((post) => ({
      slug: post.slug,
      status: post.status,
      openingsInWindow: post.openingTimes.filter((at) => at >= -(days - 1) * DAY).length,
      commentsInWindow: post.comments.filter((c) => visible(c) && c.day < days).length,
      currentVoteScore: post.score,
      currentUpvotes: (post.votes + post.score) / 2,
      currentDownvotes: (post.votes - post.score) / 2,
      totalOpenings: post.openings,
      totalComments: post.comments.filter(visible).length,
    }));
}

/** Expected row counts immediately after loading. */
export function loadedRows(all = posts()) {
  return {
    accounts: ACCOUNTS,
    posts: all.length,
    comments: all.reduce((sum, post) => sum + post.comments.length, 0),
    votes: all.reduce((sum, post) => sum + post.votes, 0),
    openings: all.reduce((sum, post) => sum + post.openings, 0),
  };
}

function markdown() {
  const all = posts();
  const lines = [];
  const rows = loadedRows(all);
  lines.push(
    '| Rows | Accounts | Posts | Comments | Votes | Openings |',
    '| --- | ---: | ---: | ---: | ---: | ---: |'
  );
  lines.push(
    `| Loaded | ${rows.accounts} | ${rows.posts} | ${rows.comments} | ${rows.votes} | ${rows.openings} |`,
    ''
  );

  const count = (status) => all.filter((p) => p.status === status).length;
  const commentCount = (status) =>
    all.flatMap((p) => p.comments).filter((c) => c.status === status).length;
  lines.push('| Controls | Count |', '| --- | ---: |');
  lines.push(
    `| Published posts | ${count('PUBLISHED')} |`,
    `| Locked posts | ${count('LOCKED')} |`
  );
  lines.push(`| Draft posts | ${count('DRAFT')} |`, `| Deleted posts | ${count('DELETED')} |`);
  lines.push(
    `| Visible comments | ${commentCount('VISIBLE')} |`,
    `| Hidden comments | ${commentCount('HIDDEN')} |`
  );
  lines.push(`| Deleted comments | ${commentCount('DELETED')} |`, '');

  lines.push(
    '| Window (UTC days, anchor day = 0) | Public posts | Visible comments on public posts |'
  );
  lines.push('| --- | ---: | ---: |');
  for (const [label, days, end] of [
    ['Last 7 days (0-6)', 7, 0],
    ['Last 30 days (0-29)', 30, 0],
    ['Previous 30 days (30-59)', 30, 30],
  ]) {
    const totals = windowTotals(days, end, all);
    lines.push(`| ${label} | ${totals.posts} | ${totals.comments} |`);
  }
  lines.push('');

  lines.push('| Day before anchor | Public posts | Visible comments |', '| ---: | ---: | ---: |');
  for (let k = 0; k <= 14; k++) {
    const day = publicDay(k, all);
    lines.push(`| ${k} | ${day.posts} | ${day.comments} |`);
  }
  lines.push('');

  lines.push('| Category, last 30 days | Public posts |', '| --- | ---: |');
  for (const [slug, n] of categoryCounts(30, all))
    lines.push(`| ${slug ?? '(uncategorized)'} | ${n} |`);
  lines.push('');

  lines.push('| Most opened posts | Openings (`viewCount`) |', '| --- | ---: |');
  for (const post of [...all].sort((a, b) => b.openings - a.openings).slice(0, 3)) {
    lines.push(`| \`${post.slug}\` | ${post.openings} |`);
  }
  lines.push('');

  lines.push(
    '| Opening comparison | Openings of public posts |',
    '| --- | ---: |',
    `| Last 7 days (0-6) | ${publicBetween(-6 * DAY, DAY, all).openings} |`,
    `| Previous 7 days (7-13) | ${publicBetween(-13 * DAY, -6 * DAY, all).openings} |`,
    `| Last 30 days (0-29) | ${publicBetween(-29 * DAY, DAY, all).openings} |`,
    `| Previous 30 days (30-59) | ${publicBetween(-59 * DAY, -29 * DAY, all).openings} |`,
    ''
  );

  lines.push(
    '| Account | Own posts, 7 / 30 days | Own comments, 7 / 30 days | Public summary, 30 days (posts / comments) |',
    '| --- | ---: | ---: | ---: |'
  );
  for (const [member, name] of PROFILE_CONTROLS) {
    const own = (days) =>
      Array.from({ length: days }, (_, k) => ownDay(member, k, all)).reduce((sum, day) => ({
        posts: sum.posts + day.posts,
        comments: sum.comments + day.comments,
      }));
    const summary = profileSummary(member, 30, all);
    lines.push(
      `| \`${name}\` | ${own(7).posts} / ${own(30).posts} | ${own(7).comments} / ${own(30).comments} | ` +
        `${summary.posts} / ${summary.comments} |`
    );
  }
  lines.push('');

  lines.push(
    '| Own posts of `demo_ben`, 30 days | Status | Openings, window / total | Comments, window / total | Votes up / down |',
    '| --- | --- | ---: | ---: | ---: |'
  );
  for (const post of ownPosts(2, 30, all).slice(0, 10)) {
    lines.push(
      `| \`${post.slug}\` | ${post.status} | ${post.openingsInWindow} / ${post.totalOpenings} | ` +
        `${post.commentsInWindow} / ${post.totalComments} | ${post.currentUpvotes} / ${post.currentDownvotes} |`
    );
  }
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(markdown());
}
