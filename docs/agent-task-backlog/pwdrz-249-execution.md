# PWDRZ-249 verification record

[Jira acceptance criteria](https://project-wdrz.atlassian.net/browse/PWDRZ-249)

Verified on Windows with Node 24.15.0, Java 17.0.19, PostgreSQL 16.16, Docker Engine
29.4.3, Compose 5.1.3 and Playwright 1.64.1 (Chromium). Dependencies were installed
with npm 11.12.1. The source base was `996a7c62cf6a54198e3f0647115b600545d078c4`.
The demo implementation was committed as `dfed1c95e05c54a779111aa647887539895bdfe2`.
The live checks used the corresponding working-tree sources. The final clean-schema
test is in `27b1d8d`. The demo project and both negative-test databases were owned
by this verification.

## Ordinary start and restarts (AC 1–2)

The default `npm run dev` preflight found port 3000 occupied. The machine also
had existing infrastructure on 5432, 6379 and 8080. The browser check used the README's
full Compose path with a separate project and a test-only port override.
The override removed the PostgreSQL, Redis and backend host ports, bound Express to
`127.0.0.1:3220` and set the allowed browser origin to `http://localhost:3220`.
Spring, Flyway and the normal datasource were identical to the regular Compose path.

```powershell
docker compose -p pwdrz249-normal-verification -f docker-compose.yml -f ../normal-verification.yml up -d --build
# After the initial browser journey, run the following command twice.
docker compose -p pwdrz249-normal-verification -f docker-compose.yml -f ../normal-verification.yml restart
```

Both Express health and the forum categories route returned 200. On the first clean
start, Flyway applied 17 migrations. PostgreSQL had the seven expected slugs
(`ai`, `gaming`, `politics`, `science`, `business`, `education`, `news`),
zero users, posts, sessions and events, and one opening collection row at
`2026-12-29T15:16:48.973385Z`.

Chromium registered the disposable member through the form, signed in separately,
published to AI / Tech, and opened `pwdrz-249-normal-review-post` (ID 1). After
each restart the same credentials and publication worked. Each snapshot still had one
user, one post, seven categories, one collection row at the original timestamp, zero
demo accounts or posts, and zero events before the collection start. The only observed
events were created by intentional browser openings in the ordinary journey.

## Demo launch, exploration and numbers (AC 3–5)

```bash
npm run demo
node tools/demo-data/check.mjs --anchor 2026-12-29
```

The first invocation created the dedicated Compose volumes and database, applied
Flyway, loaded the dataset and reported readiness at `http://127.0.0.1:3200`.
Only the demo gateway published a host port. Gateway health and categories returned 200. The launcher printed the UTC anchor `2026-12-29` and dataset version 2.
After another `npm run demo -- stop`, the ordinary gateway still served the same
publication and PostgreSQL returned the same post ID, owner and collection timestamp.

The guest browser read three visible replies and a nonzero vote score in both
`demo-3-0` (Politics, Analytics and Civic data tags) and `demo-5-1` (News,
Community and Local news tags). Ana and Ben signed in in separate browser contexts.
Both opened their own daily activity, saw the other member in Following, had a
subscription to the other's featured post and added a comment to that post.
Ben opened his author-only Daily openings table in a focused follow-up browser pass.

At 390 px, the dashboard responded to keyboard selection of the 30-day period and
its table showed 30 rows, including 8 posts on Dec 26 and 0 on Dec 20. The checked
dashboard and profile renders were compared to the existing
[390 px comparison reference](https://www.figma.com/design/J2k3T1a2db6v51UckdUyEU?node-id=493-23370)
and [profile reference](https://www.figma.com/design/J2k3T1a2db6v51UckdUyEU?node-id=25-592).
The dashboard retained period selection, comparisons, dates and accessible numeric
rows. The profile reference is a desktop concept with sample counts and profile
sections. The deployed member view showed real profile data, the existing owner
activity and the Following list. This was a targeted check of existing screens.

The baseline checker passed **46 assertions**. The first demo day collected was
`2026-10-21T00:00:00Z`. The measured peak on Dec 26 was **8 posts, 7 comments,
28 openings**. Dec 20 was zero for all three. Ben's `demo-3-0` opened
**14, 13 and 13** times on Dec 26–28 respectively. Guest and non-owner requests to
the owner's opening series were refused (401 and 404). Ana's summary was public,
Ben's was private, and Cleo's published summary became unavailable again after revocation.

Observed comparison responses after replay, in posts / visible comments / openings:

| Period and window | UTC start inclusive     | UTC end exclusive       | Expected and observed |
| ----------------- | ----------------------- | ----------------------- | --------------------- |
| 7d previous       | 2026-12-16 08:35:02.241 | 2026-12-23 00:00:00     | 4 / 8 / 25            |
| 7d current        | 2026-12-23 00:00:00     | 2026-12-29 15:24:57.759 | 22 / 29 / 102         |
| 30d previous      | 2026-10-31 08:35:02.149 | 2026-11-30 00:00:00     | 64 / 73 / 207         |
| 30d current       | 2026-11-30 00:00:00     | 2026-12-29 15:24:57.851 | 63 / 80 / 234         |

## Replay and safety (AC 6)

```bash
npm run demo -- stop
npm run demo
npm run demo -- reset --confirm-reset --anchor 2026-12-29
npm run demo -- reset --confirm-reset --anchor 2026-12-29
node tools/demo-data/check.mjs --anchor 2026-12-29
```

The stop/start preserved both new comments, five browser openings, the stored
anchor and Ben's session (HTTP 200). Both explicit resets reproduced 11 accounts,
163 posts, 211 comments, 434 votes, 512 openings, four author follows and four
watched discussions. Both left zero sessions and zero orphan openings. Ben's
old cookie then returned 401. The fingerprint over stable post slugs and content,
comments and parent references, votes, opening IDs, tags, follows and watched
discussions matched across the two resets (`07a8677ca55a2002c231f7b3b54c78d7`).
Generated row IDs, reader references subject to retention and session rows were
excluded from this fingerprint.

Both refusal checks called the SQL in explicit replacement mode with the exact
target confirmation and `ON_ERROR_STOP`. They used disposable targets:

| Target and loader invocation                                                                                                                                                                                                                                                              | Expected and observed result                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Normal migrated `devpulse` on the isolated verification project. Sent `load-demo-data.sql` to `psql -X -qAt -U devpulse -d devpulse -v confirm=devpulse -v mode=replace` through Compose.                                                                                                 | Exit 3 on the demo-name guard. Before/after snapshots of users, posts, categories, sessions, events, migration history and the collection timestamp matched.                                                          |
| `pwdrz249_guard_demo`, a template copy of the owned demo database with a separately inserted `outside_demo` user. Ran `psql -X -qAt -U devpulse -d pwdrz249_guard_demo -v confirm=pwdrz249_guard_demo -v mode=replace -f /orbita-demo/load-demo-data.sql` in the demo database container. | Exit 3 on the seeded-account guard. The account, row counts, dataset fingerprint, sessions, migration history and collection timestamp matched before and after. The disposable clone was dropped after verification. |

## Regression gates and documentation (AC 7)

- `npm run check` passed lint, type checking, formatting and OpenAPI binding drift checks.
- `npm run test:tooling` passed 12 workspace and 20 E2E infrastructure tests, including
  six new argument checks. The Windows process-cancellation test passed outside the
  process sandbox, which had blocked `taskkill`.
- `node tools/workspace/backendTest.mjs` completed Maven verify on an isolated
  PostgreSQL instance. All 506 tests passed, including the fresh Flyway schema
  regression, and JaCoCo met the coverage gates.
- `npm run test:e2e` passed all 192 Chromium and HTTP journeys on its own stack
  and fixtures. Managed run `1798557375223-3719083d` exited 0 and completed cleanup.
- The root README, the user guide and the dataset guide cover the two paths,
  loopback URLs, readiness, demo roles, walkthrough, anchors, troubleshooting,
  stopping and explicit reset. The final pinned release rehearsal is tracked
  under [PWDRZ-191](https://project-wdrz.atlassian.net/browse/PWDRZ-191).

## Reviewer walkthrough recheck, 2 January 2027

The ordinary launch was repeated on `14d7b2c` from a clean copy with a new
Compose project and no port overrides. On Windows with Node 24.15.0, npm
11.12.1, Java 17 and Compose 5.1.3, `npm run bootstrap` and `npm run dev`
gave HTTP 200 on both README readiness URLs. Flyway applied migrations V1–V17.
Before any browser action, there were seven standard categories, one
`POST_VIEWED` collection start and zero users, posts, events and sessions.
Chromium registered a synthetic reviewer, signed in separately, published in
AI / Tech and opened `pwdrz-249-examiner-startup-verification` (ID 1).
Twice, the source processes were stopped, `docker compose restart` was run
and `npm run dev` was started again. The same account and post remained usable.
The seven categories, the single collection start
(`2027-01-02T11:09:34.731896Z`) and the absence of demo data were confirmed
after both restarts and after the demo resets.

On that revision, `npm run demo` started a new demo on `127.0.0.1:3200`
with version 2 and UTC anchor `2027-01-02`. The two featured discussions
were visible to a guest. Ana and Ben each checked their own activity and
commented on the other member's post. `npm run demo -- stop` followed by
`npm run demo` preserved both comments, the anchor and Ben's session.
Two runs of `npm run demo -- reset --confirm-reset --anchor 2027-01-02`
both restored 11 accounts, 163 posts, 211 comments, 434 votes, 512 openings,
four follows and four watches, with no sessions or orphan openings. The
fingerprint of content and relationships was `6c64bd167fb0d4ac7d2737230e700929`
after each reset. Both negative database checks returned exit 3 with identical
before and after snapshots. The ordinary copy was refused by the database-name
guard and the seeded demo copy with an extra account by the account guard.
Maven verify on a separate PostgreSQL passed 526 tests, including the clean
schema regression.

The revised guides were tested on `cb9927c`. With a fresh demo database,
`npm run demo` reported readiness and
`node tools/demo-data/check.mjs --anchor 2027-01-02` passed all 46 assertions
before browser interactions. Both UTC windows, the public peak (8 posts,
7 comments, 28 openings on 30 December), the quiet day (0/0/0 on 24 December)
and the author and public visibility checks matched. In Chromium, Ben's
**Profile → Following** opened Ana's profile, and **Watching** listed her
repair café discussion. On the library post, **Analytics → Expand → Data
table** under **Daily openings** showed 14, 13 and 13 on the expected days.

The full E2E run `1798889968070-3192df68` on `cb9927c` verified both
[profile activity tests](../../e2e/tests/profile-activity.spec.ts) on a UTC
window spanning December 2026 and January 2027. The managed stack was cleaned
up. The run recorded 218 passes and one skip for the live GIPHY scenario
without a key. One unrelated notification integration test was reported as
failed after a Windows worker exited unexpectedly with code `3221226505`.

A second full `npm run test:e2e -- --output-style=static` on the same revision
completed with exit 0. Managed run `1798905583705-44967e44` recorded 219 passes
and one skip for the live GIPHY scenario without a key. Both profile activity
tests and the notification integration test passed. The runner removed its
isolated stack. Together with the ordinary launch and the corrected browser
walkthrough, this verifies the reviewer instructions and evidence required by
AC 7.
