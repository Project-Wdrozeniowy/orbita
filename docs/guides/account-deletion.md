# Account deletion and erasure

Deletion has two parts. The request and its cancellation are reversible and described in
[sessions](sessions.md). This guide covers permanent erasure (PWDRZ-223) and running it (PWDRZ-224).

`AccountErasureService.erase(userId)` is the shared erasure operation. For a due request,
`AccountErasureAttempt` locks the account with `UserRepository.lockById`, checks `deletion_deadline`
against the clock and calls `erase` in the same transaction. Emergency erasure takes the same account
row lock through `erase` and can remove an account in any state. Use it only after confirming the
target and authorization through the support procedure (PWDRZ-226).

Each account is erased in one transaction. If an attempt is interrupted before commit, it leaves the
account eligible for retry. Earlier successful commits in the same cycle are durable. A repeat after
a successful commit finds the account absent and changes no account data.

## Schedule and operator commands

The job runs every hour at minute 05 UTC. The default cron is `0 5 * * * *` in
`app.account-erasure.cron`. Set `APP_ACCOUNT_ERASURE_CRON=-` in the backend process environment to
pause automatic runs. With Compose, pass it in the backend service environment, for example through
a Compose override. The test profile disables the cron and can invoke the same job directly.
Re-enabling the job processes requests that became due while it was disabled. The stored deadline
still governs cancellation, and completed erasure is irreversible.

Use the backend image from the same release as the target database. Select the intended deployment
and confirm its configured PostgreSQL server before running any command. The command requires an
explicit `SPRING_DATASOURCE_URL` and compares its database argument to PostgreSQL's actual database
name before taking action. The existing Compose backend supplies the connection settings. For the
default local Compose database, with PostgreSQL already running:

```bash
docker compose run --rm --no-deps backend account-erasure status devpulse
docker compose run --rm --no-deps backend account-erasure run-due devpulse
```

To erase one account under an already verified exceptional request, obtain and confirm the internal
numeric user ID through the authorized support procedure. Replace the sample argument with that ID:

```bash
docker compose run --rm --no-deps backend account-erasure erase-account devpulse "$ACCOUNT_ID" --confirm-erasure
```

The same arguments follow `java -jar app.jar` when executing outside Compose. Use the actual database
name in place of `devpulse` when it differs. The one-off process uses the migrated schema and starts
without an HTTP listener, Flyway migrations or scheduled application jobs. Exit `0` indicates success,
including an already absent target. Exit `1` indicates a failed operation or a cycle that could not
finish successfully. Exit `2` indicates invalid arguments, missing explicit connection settings or a
database name mismatch.

Each run reports erased, skipped, failed and still-due counts plus the age of the oldest due request.
A due request whose age exceeds one cycle warrants inspection of the backend's cycle logs, including
failed or missing completions. A failure after a five-second lock wait is eligible for retry, just
like other transaction failures. After recovering database connectivity or resolving the cause, invoke
`run-due` or wait for the next cycle, then check `status`. The job's logs and `status` use aggregate
values. Access to deployment logs and exceptional support records follows the operator's access rules.

## What happens to the data

| Data                                  | Result                                                                                                                                 |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Account row, profile, email, password | Deleted. The username and the email can be registered again.                                                                           |
| Sessions                              | Deleted on all devices.                                                                                                                |
| Published and locked posts            | Title, text, category, tags and pin are cleared. The row, its status, counters, times and other people's comments stay.                |
| Drafts and deleted posts              | Deleted. If other people commented, the cleared row stays with the status `DELETED` and cannot be opened.                              |
| Comments                              | Text is cleared and the status becomes `DELETED`. Comments hidden by a moderator stay `HIDDEN`, so the replies below them stay hidden. |
| Votes                                 | Deleted, and the scores of the posts and comments are corrected. Votes of other people stay.                                           |
| Post subscriptions                    | Deleted.                                                                                                                               |
| Notifications                         | The account's own are deleted. Other people's lose the sender and the text when they name the account or one of its posts.             |
| Activity events                       | The account ID, IP address and metadata are cleared. The rows stay, so opening counts do not change.                                   |

Posts and comments that stay belong to one shared placeholder account with the username `-`. The
first erasure creates it. Nobody can register this name or sign in with it, it has no profile, and
statistics do not count it. Because it is shared, the remaining rows of one person are not linked
to each other.

Tables that reference `users` with `ON DELETE CASCADE` need no extra step. Any other new reference
to an account or copy of its data needs one in `AccountErasureRepository`.

## Old links

An old post link repeats the title, so the post gets a neutral slug, `deleted-<uuid>`. Only the
SHA-256 of the old slug stays in `posts.erased_slug_hash`. It can confirm a guessed slug but does
not reveal it. Both the old and the neutral link work:

- `GET /forum/posts/{slug}` answers 410 without the title or the author.
- `GET /forum/posts/{slug}/comments` returns the discussion. The thread takes no new comments or votes.

Posts that were not public answer 404 for everyone. A new post never gets the old slug of an erased one.

A notification about a comment of the erased account still leads to its discussion:
`destination.available` is true and `commentId` is null.

Files are not stored by Orbita. Images in posts and avatars are links, which are cleared with the
text. Backups are outside this operation.
