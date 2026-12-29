# Account deletion and erasure

After a member confirms an account deletion request, they have 14 days to cancel it. Orbita then
processes the request at the next successful hourly run. Once erasure commits, it is irreversible.
See [sessions](sessions.md) for what happens while a request is pending.

## Schedule and operator commands

The running backend processes due requests every hour at minute 05 UTC. The schedule starts with
the backend. Use the operator commands to inspect the queue, run it immediately or handle an
authorized exceptional request.

| Command         | When to use it                                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`        | Inspect the number of due requests and how long the oldest one has been waiting. Read-only.                                                   |
| `run-due`       | Run the same processing as the hourly job now, for example after an outage. The 14-day window still applies.                                  |
| `erase-account` | Permanently erase one confirmed account under an authorized exceptional request. It can act before the deadline or without a pending request. |

### Run with Docker Compose

1. Run from the deployment directory. Use the same Compose files, project name and environment file
   you normally use for this instance. This selects the right image, database settings and network.
2. Check that PostgreSQL is running with `docker compose ps postgres`. Use the backend image from
   the deployed release after Flyway has migrated that database. The one-off command validates the
   existing schema.
3. Use your configured database name in place of `devpulse` in the examples. The repository Compose
   file takes the name from `POSTGRES_DB` and defaults to `devpulse`. Verify the PostgreSQL host and
   port in the deployment configuration too, since different instances can use the same database name.

Start with `status`. To process the due queue now, run `run-due` and check `status` again:

```bash
docker compose run --rm --no-deps backend account-erasure status devpulse
docker compose run --rm --no-deps backend account-erasure run-due devpulse
docker compose run --rm --no-deps backend account-erasure status devpulse
```

Compose starts a temporary backend container with the service's database settings and removes it
after the command exits. `--no-deps` assumes PostgreSQL is already running. The command starts
without an HTTP listener, Flyway migrations or scheduled application jobs. You can run it while the
regular backend is up.

### Erase one account under a verified exceptional request

Start from an approved support case. Before operating on a database, check that the case confirms
the requester's identity, the exact Orbita account and deployment, and authorization for immediate
erasure. The internal support process establishes those facts. An email address or username alone
is insufficient. Keep the case and verification material in the restricted support channel.

For an ordinary request, direct the user to the [self-service workflow](../user-guide.md#account-deletion-and-cancellation).
If the deadline has passed, explain that cancellation has closed, even if erasure is still pending.
For a delayed due request, check `status` and use `run-due` as needed. A request to erase an account
without waiting for the ordinary window follows the exceptional procedure below once approved.

Obtain the account's internal numeric `users.id` in the confirmed database. IDs are local to an
instance. Run `status` with the same deployment configuration first, and verify the host and port
against the case. The command checks the database name. Different PostgreSQL servers can use the
same name.

If you already have the exact verified Orbita username, an operator with authorized database access
can look up just the numeric ID. With the repository's Compose stack, open `psql` in the PostgreSQL
container:

```bash
docker compose exec postgres sh -c 'exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

At the `psql` prompt, run this read-only lookup. Use an authorized `psql` connection to the same
database if PostgreSQL is hosted separately.

```sql
\prompt 'Verified Orbita username: ' orbita_username
BEGIN READ ONLY;
SELECT id FROM users WHERE username = :'orbita_username';
COMMIT;
\q
```

Proceed only after matching the returned ID to the verified account. If the lookup returns no row,
stop and check the target with support. In Bash, enter the ID when prompted and run the command:

```bash
read -r -p 'Verified numeric account ID: ' ACCOUNT_ID
docker compose run --rm --no-deps backend account-erasure erase-account devpulse "$ACCOUNT_ID" --confirm-erasure
```

In PowerShell, use `$ACCOUNT_ID = Read-Host 'Verified numeric account ID'` followed by the same
`docker compose run` line. `--confirm-erasure` explicitly confirms this irreversible operation on
the ID you supplied. The command reports `Account erased.` or `Account already absent.`. The latter
means no account with that ID was present when the command ran.

### Run with a standalone backend JAR

Use the packaged backend JAR from the deployed release, Java 17 and a host that can reach the same
PostgreSQL server. Supply the connection settings in the command's environment through the same
deployment configuration or secret store used by the backend:

| Environment variable         | Value                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| `SPRING_DATASOURCE_URL`      | Explicit PostgreSQL JDBC URL, for example `jdbc:postgresql://db.example.net:5432/devpulse`. |
| `SPRING_DATASOURCE_USERNAME` | The backend's PostgreSQL role.                                                              |
| `SPRING_DATASOURCE_PASSWORD` | That role's password, supplied separately from the URL.                                     |

Replace `app.jar` with the path to the deployed JAR. Use the same database name as in the JDBC URL.

```bash
java -jar app.jar account-erasure status devpulse
java -jar app.jar account-erasure run-due devpulse
java -jar app.jar account-erasure erase-account devpulse "$ACCOUNT_ID" --confirm-erasure
```

### Check the outcome and retry

- `status` prints `due` and `oldestAgeSeconds`. `due=0 oldestAgeSeconds=0` means there is no request
  whose deadline has arrived. A newly due request can wait for the next hourly run.
- `run-due` prints the cycle totals, including `erased`, `skipped`, `failed` and `due`. If `failed`
  is nonzero, those attempts can be retried. Requests that became due during the cycle may appear in
  the remaining `due` count.
- Exit `0` means the command succeeded, including an `erase-account` target that was already absent.
  Exit `1` means processing or startup failed. Exit `2` means invalid arguments, a missing explicit
  connection URL or a mismatch with the connected database name. Read the exit code immediately with
  `echo $?` in Bash or `$LASTEXITCODE` in PowerShell.

If the oldest request has been due for more than an hour, inspect recent backend logs or the
equivalent logs in your hosting platform. For Compose:

```bash
docker compose logs --since 2h backend
```

Look for `Account erasure cycle finished`, a failed count or a missing completion after a start.
Check database availability and deployment settings. After addressing the cause, run `run-due` or
wait for the next hourly cycle, then check `status` again. The logs show totals without account
identifiers. To retry a failed exceptional operation, verify the same target and authorization
before repeating `erase-account`.

### Verify an exceptional erasure

To rehearse the procedure, use an isolated deployment and two synthetic accounts. Sign in as the
target account and publish a post. Have the other account reply. Keep the original post link and
both browser sessions. Have a second team member follow the approved-case, lookup and operator
steps above for the target account.

After the command exits, repeat the read-only lookup in the same database. The target username
should have no matching row. Check that the target's old session no longer has account access.
Open the old public post link as a guest or the other member. The neutral discussion should still
show the other member's reply, with the original title, body and attribution cleared. Check that
the other account still works. A repeat on the same synthetic ID should report `Account already
absent.` with exit code `0`.

For a real case, use an authorized read-only check for the original target ID and verify affected public
content where applicable. Record the deployment, release, time, command result and checks against
the case reference. Treat `Account already absent.` as an observation and reconcile the target and
any previous outcome before confirming erasure. After verification, support replies through the
approved channel with the outcome. On failure or uncertainty, keep the case open for investigation.
Keep case details, credentials and personal data out of repository evidence and shared logs.

### Backups and recovery

Scheduled database backups are outside the MVP plan. The Compose `postgres_data` volume is live
storage. Before using database backups for a deployment, establish their actual retention period,
access rules, expiry process and the source of truth for erasures made after a recovery point.
Include any backups or snapshots supplied by the hosting provider.

Restore older copies in isolation with the erasure schedule paused and user traffic blocked.
Determine which completed manual and scheduled erasures the restored database already includes.
Use a trusted record covering the time since the recovery point to verify each remaining target and
repeat confirmed erasures through the same command. Reconcile cancellations before resuming the
schedule. Verify that erased accounts and cleared data are absent before reopening the service.
Keep the restored database isolated when the record is incomplete or a target is ambiguous. A
support inbox covers manual cases, and the scheduler's aggregate counts cannot identify accounts.

### Pause and resume the schedule

The cron setting is `app.account-erasure.cron` and defaults to `0 5 * * * *` in UTC. Set
`APP_ACCOUNT_ERASURE_CRON=-` in the backend service environment and redeploy or recreate the backend
to pause automatic runs. With Compose, add to the backend service environment in your deployment's
override file:

```yaml
services:
  backend:
    environment:
      APP_ACCOUNT_ERASURE_CRON: '-'
```

For example, save the override as `compose.erasure-paused.yml` alongside `docker-compose.yml` and
run this from the deployment directory. Keep any other Compose files and options your deployment
normally uses.

```bash
docker compose -f docker-compose.yml -f compose.erasure-paused.yml up -d --no-deps backend
```

To resume, remove this override from the deployment command or restore the hourly cron, then
redeploy the backend. `status` and both manual operations remain available while the schedule is
paused. Cancellation still closes at the stored deadline. The next successful scheduled cycle
picks up requests that became due during the pause.

## Implementation notes

`AccountErasureService.erase(userId)` is the shared erasure operation. For a due request,
`AccountErasureAttempt` locks the account with `UserRepository.lockById`, checks `deletion_deadline`
against the clock and calls `erase` in the same transaction. Emergency erasure takes the same
account row lock through `erase`. If a transaction fails or is interrupted before commit, the
account remains eligible for retry. Earlier successful commits in the same cycle are durable.
The test profile disables the cron so tests can invoke the job directly.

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
