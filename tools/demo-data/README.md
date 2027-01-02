# Synthetic analytics demo dataset

This local demo contains a fictional community and 69 UTC days of activity for the Orbita defence.
All accounts, discussions, votes and openings are synthetic. E2E uses its own separate fixtures.

## Start, stop and reset

Follow the [root setup](../../README.md#getting-started), then run `npm run demo`.
Open [Orbita Demo](http://127.0.0.1:3200) after the command prints its readiness result and UTC
anchor. The gateway and forum readiness URLs and the guest/member walkthrough are in the
[root README](../../README.md#optional-demo-for-the-defence).

| Command                                                     | Effect                                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run demo`                                              | On first use, creates the demo database, migrates it and seeds today's UTC anchor. On later runs, starts the existing data and prints the saved anchor. |
| `npm run demo -- start --anchor YYYY-MM-DD`                 | Choose an anchor on the first load. An existing demo with a different anchor requires an explicit reset.                                                |
| `npm run demo -- stop`                                      | Stops the demo services and retains the data and sessions in PostgreSQL.                                                                                |
| `npm run demo -- reset --confirm-reset`                     | Replaces the demo dataset at its saved anchor, restores default categories and clears all demo sessions.                                                |
| `npm run demo -- reset --confirm-reset --anchor YYYY-MM-DD` | Performs the same replacement with the requested anchor.                                                                                                |

The launcher uses the `orbita-demo` Compose project and the `orbita_demo` database on its
own volume. Only its gateway is published, on loopback. It reads `.env` for standard
settings and selects the demo database internally. Stop the demo and use the normal
`localhost` URL to return to regular use. Either stack can run independently.

The transaction in `load-demo-data.sql` checks the database name, exact target
confirmation, successful Flyway V15 migration, the marker provisioned when the demo
volume was first created, and the IDs and synthetic addresses of the seeded accounts.
The reset mode is explicit, and the launcher pauses backend writes during loading.
An existing volume without the marker, an unexpected account, or an account-erasure
placeholder causes a refusal rather than data replacement. Keep any volume whose
contents you need. The launcher retains volumes. If the demo state is
disposable, archive or remove only the positively identified demo volume before
starting again. Leave the normal volume in place.

## What to explore

- `demo_ana` and `demo_ben` are members. `demo_cleo` is the member used for the
  publish/revoke check, and `demo_admin` is the optional administrator. Other members
  are `demo_dan`, `demo_eva`, `demo_finn`, `demo_gia`, `demo_hugo`, `demo_iris`
  and `demo_jon`. All use the demo-only password `orbita-demo-only`. Addresses
  use the reserved domain `demo.orbita.invalid`.
- Post titles begin with `[Demo]` and display names end with `(synthetic)`. Posts
  cover seven categories and uncategorized topics with topical tags. Ana and Ben
  appear in each other's **Profile → Following** list. Their **Watching** tabs
  list the featured discussions they watch.
- `demo-3-0` is Ben’s library budget post with replies about access and measurement.
  `demo-5-1` is Ana’s repair café post with a conversation about the volunteer queue.
  As Ben on `demo-3-0`, select **Analytics**, **Expand** in **Author insights**,
  then **Data table** under **Daily openings**.
- Draft and deleted posts and invisible comments provide visibility controls.
  Locked posts still count as public. Ana's profile summary is public, while Ben's
  and Cleo's are private by default.

## Verify the baseline

Run the printed command before browsing publications or voting or commenting:

```bash
node tools/demo-data/check.mjs --anchor YYYY-MM-DD
```

Substitute the launcher's exact UTC date. The checker uses real public and owner REST
responses through the loopback gateway. It verifies activity and opening coverage,
the returned comparison intervals, category counts, the feed and visibility controls,
Ben's own activity and publication metrics, and the author-only daily openings of
`demo-3-0`. It also signs in as Cleo and, if her summary starts private, publishes and
revokes it, returning it to private. Any mismatch exits nonzero. Browser navigation to
a publication can record a new opening, so run this check before the interactive walkthrough.

On `anchor−3` the public table shows **8 posts, 7 comments and 28 openings**.
On `anchor−9` all three are zero. Ben's library post has **40** baseline
openings across `anchor−3`, `anchor−2` and `anchor−1` (**14, 13, 13**).
Choose the 30-day window to see the quiet day. Older anchors can place some of this
history outside the visible dashboard, even though the baseline is reproducible.
To bring it forward, explicitly reset with today's UTC date.

## Expected figures

Run `node tools/demo-data/oracle.mjs` to print the independently calculated baseline.
Day 0 is the anchor. Public figures include published and locked posts and visible
comments on them.

| Rows   | Accounts | Posts | Comments | Votes | Openings |
| ------ | -------: | ----: | -------: | ----: | -------: |
| Loaded |       11 |   163 |      211 |   434 |      512 |

| Controls         | Count |
| ---------------- | ----: |
| Published posts  |   146 |
| Locked posts     |     6 |
| Draft posts      |     5 |
| Deleted posts    |     6 |
| Visible comments |   184 |
| Hidden comments  |    18 |
| Deleted comments |     9 |

| Window (UTC days, anchor day = 0) | Public posts | Visible comments on public posts |
| --------------------------------- | -----------: | -------------------------------: |
| Last 7 days (0-6)                 |           22 |                               29 |
| Last 30 days (0-29)               |           63 |                               80 |
| Previous 30 days (30-59)          |           66 |                               73 |

| Day before anchor | Public posts | Visible comments |
| ----------------: | -----------: | ---------------: |
|                 0 |            0 |                0 |
|                 1 |            4 |                5 |
|                 2 |            2 |                4 |
|                 3 |            8 |                7 |
|                 4 |            1 |                2 |
|                 5 |            4 |                7 |
|                 6 |            3 |                4 |
|                 7 |            2 |                2 |
|                 8 |            1 |                0 |
|                 9 |            0 |                0 |
|                10 |            0 |                0 |
|                11 |            0 |                0 |
|                12 |            1 |                2 |
|                13 |            4 |                4 |
|                14 |            3 |                4 |

| Category, last 30 days | Public posts |
| ---------------------- | -----------: |
| (uncategorized)        |            5 |
| ai                     |           11 |
| gaming                 |            6 |
| politics               |           10 |
| science                |            6 |
| business               |           10 |
| education              |            5 |
| news                   |           10 |

| Most opened posts | Openings (`viewCount`) |
| ----------------- | ---------------------: |
| `demo-3-0`        |                     40 |
| `demo-34-0`       |                     25 |
| `demo-3-1`        |                      5 |

| Opening comparison       | Openings of public posts |
| ------------------------ | -----------------------: |
| Last 7 days (0-6)        |                      102 |
| Previous 7 days (7-13)   |                       25 |
| Last 30 days (0-29)      |                      234 |
| Previous 30 days (30-59) |                      207 |

| Account     | Own posts, 7 / 30 days | Own comments, 7 / 30 days | Public summary, 30 days (posts / comments) |
| ----------- | ---------------------: | ------------------------: | -----------------------------------------: |
| `demo_ana`  |                  3 / 9 |                     2 / 6 |                                      9 / 6 |
| `demo_ben`  |                  2 / 7 |                    6 / 13 |                                     7 / 13 |
| `demo_cleo` |                 3 / 10 |                    6 / 10 |                                    10 / 10 |

| Own posts of `demo_ben`, 30 days | Status    | Openings, window / total | Comments, window / total | Votes up / down |
| -------------------------------- | --------- | -----------------------: | -----------------------: | --------------: |
| `demo-3-8`                       | DRAFT     |                    0 / 0 |                    0 / 0 |           0 / 0 |
| `demo-3-0`                       | PUBLISHED |                  40 / 40 |                    3 / 3 |           2 / 1 |
| `demo-5-2`                       | PUBLISHED |                    3 / 3 |                    3 / 3 |           2 / 0 |
| `demo-13-2`                      | PUBLISHED |                    1 / 1 |                    2 / 2 |           3 / 1 |
| `demo-19-0`                      | PUBLISHED |                    5 / 5 |                    3 / 3 |           2 / 1 |
| `demo-21-2`                      | PUBLISHED |                    4 / 4 |                    3 / 3 |           2 / 1 |
| `demo-27-0`                      | PUBLISHED |                    3 / 3 |                    2 / 2 |           2 / 1 |
| `demo-29-2`                      | PUBLISHED |                    2 / 2 |                    3 / 3 |           2 / 0 |
| `demo-34-3`                      | PUBLISHED |                    0 / 3 |                    0 / 2 |           2 / 1 |
| `demo-35-0`                      | PUBLISHED |                    0 / 1 |                    0 / 3 |           2 / 1 |

The own-post table shows the ten newest entries. Own activity counts visible comments
on any post. The public profile summary counts visible comments only on public posts.

The baseline tables use whole UTC days. The real comparison ends at the response's
read time. Its equal-length previous window may begin partway through a day. The
checker prints the actual boundaries and computes the expectations for those windows.

Opening collection begins at 00:00 UTC on the first seeded day. The backend clears
reader references on detailed opening events after the configured retention period
(30 days by default). This preserves the opening totals. Staff unique-reader counts
can change as old reader references are cleared.

See the [PWDRZ-249 verification record](../../docs/agent-task-backlog/pwdrz-249-execution.md)
for the checked revision, commands and observed results.
