# HTTP sessions (PWDRZ-99)

Spring owns authentication, persisted sessions and resource authorization. Express
serves the SPA and proxies `/api` to a fixed backend origin. The browser uses the
single generated-operation transport with cookies; REST Bearer/refresh credentials
are retired. See [execution evidence](../agent-task-backlog/pwdrz-99-execution.md)
for the PostgreSQL, browser and service verification results.

## Cookie, deadlines and revocation

`SESSION` is opaque, host-only, HttpOnly, Path=/, SameSite=Strict. Normal issuance
has no Max-Age/Expires. `COOKIE_SECURE=true` is the default; set it to false only
for an explicitly configured plain-HTTP development contour. Production uses
same-origin HTTPS. Path=/ includes the future WS handshake; it does not grant WS
authorization. Browser session restoration may retain cookies: closing a browser
is not guaranteed logout.

Spring Session JDBC enforces 60 minutes of HTTP inactivity, independently of its
expired-row cleanup. Anonymous CSRF bootstrap sessions expire after 15 minutes.
Static assets go to Express and do not touch sessions. There is no heartbeat.
The serialized minimal principal holds user ID, username, auth version and an
immutable successful authentication timestamp. Before CSRF/resource authorization,
Spring checks account existence/status, current auth version and the 12-hour
absolute deadline, and refreshes authorities from the current account role.
Reloads, CSRF renewal and application restarts do not reset the timestamp.

Independent browser sessions remain independent. Logout deletes the current
browser's session rows; password change verifies the current password under a
user row lock and increments `users.auth_version`, rejecting all prior sessions
on subsequent requests. Revocation does not roll back operations already running.
`@DynamicUpdate` prevents an unrelated stale profile update overwriting the
password/version. Login acquires the same user lock and refreshes its JPA state
before verifying credentials.

### Account deletion request and cancellation (PWDRZ-222)

POST `/users/me/deletion` verifies the current password under the user row lock,
stores one UTC `users.deletion_deadline` 14 days later, sets the account to
`DEACTIVATED`, increments `auth_version` and clears the caller's session. A repeat
never moves the deadline. All other HTTP sessions are rejected on their next
request; open WebSocket connections are closed by the periodic session check.
Sign-in fails with the usual 401 and does not cancel the request.

POST `/auth/deletion-cancellation` takes the username and password of the
signed-out owner, needs CSRF and shares the gateway's login attempt limit. It
answers 204 and does not sign in, 401 for wrong credentials or a banned account,
409 when nothing is pending and 410 from the deadline on, whether or not the
erasure has run. Sessions opened before the request stay revoked.

While a request is pending, statuses of posts and comments do not change; every
read checks the author instead, so cancellation restores the earlier state. The
profile and its analytics answer 404. The account's public posts answer 410 and
leave all lists and public analytics, for staff too; their drafts answer 404.
GET `/forum/posts/{slug}/comments` of such a public post still returns other
people's comments, but takes no new comments or votes. The account's own comments
read as deleted placeholders. Notifications leave out the name and the post title.

The permanent erasure is described in [account deletion](account-deletion.md).

## Authentication and CSRF

1. Read `GET /api/users/me` to restore presentation from an existing session.
   A 401 means guest/expired; network/5xx failures are recoverable unknown state.
   Initial page queries mount after this attempt settles, so an unknown cookie
   identity cannot populate a public cache before bootstrap. Later authentication
   transitions keep forms mounted. A focus check of an unchanged identity does
   not invalidate successful in-flight guest reads or supersede explicit login.
2. Before an unsafe operation, read `GET /api/auth/csrf`. It creates/reuses an
   anonymous session if needed and returns `{token, headerName}` with no-store.
3. Send the returned token in its named header, with cookies. This also applies
   to register, login and logout. Missing/wrong/stale CSRF returns 403 **before**
   authentication checks; a protected write with valid CSRF but no authentication
   returns 401. A safe protected request without authentication returns 401.
4. Register returns 201 and login 204, with a new session cookie and no payload.
   Spring fixation protection invalidates the old row and creates a new one;
   the context is explicitly saved. Renew CSRF after authentication, then load
   `/users/me`. A failed profile read never repeats the credential mutation.
   For a confirmed guest, a 401 from the login POST or a 409 from the registration
   POST keeps the form mounted in guest state and displays its credential or field
   error. When the prior identity is uncertain or authenticated, read the profile
   to reconcile the cookie. A network failure or failed post-login CSRF/profile
   read shows the session recovery action. Retry reads only `/users/me`.
5. Logout returns 204 and clears the cookie. To log out again as a guest, obtain
   a new CSRF token first. Cookie deletion may use Max-Age=0/expired Expires.

The transport does not replay mutations or perform refresh/autologin. A 403 is
an access/CSRF failure; the next explicit action may renew CSRF. Tabs exchange
only identity-change notifications through BroadcastChannel or storage events.
A regained window focus reconciles an authenticated tab (expiry, revocation, another account) and a tab
whose session could not be verified (recovery), but **not a confirmed guest**: it has just been told there is
no session and hears a sign-in elsewhere through those notifications, so refocusing or moving between public
pages reads `/users/me` no more. Only a browser with neither BroadcastChannel nor usable storage keeps a
bounded focus check for a guest, at most once in five minutes (PWDRZ-251). A page restored from the
back/forward cache, which heard nothing while away, checks once. Overlapping checks of one session generation
(a focus, the first check, a signal) share one read. Generation checks and cancellation discard stale results
and user-bound cache work. No Web Locks dependency or browser-persisted credential
is introduced. A failed/ambiguous logout hides the old identity and offers server
reconciliation instead of claiming confirmed logout.

## Implemented endpoint/method access matrix

Paths below are relative to `/api`. GET routes also support normal MVC HEAD;
OPTIONS is safe. Unsafe operations always require CSRF. Public reads accept a
valid session where implemented (for example `myVote`); invalid sessions browse
as guests. Existing service ownership checks remain authoritative.

| Operations                                                                                                                                | Access and ownership                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| GET `/auth/csrf`; POST `/auth/register`, `/auth/login`, `/auth/logout`                                                                    | Public; unsafe operations require CSRF                                    |
| POST `/auth/deletion-cancellation`                                                                                                        | Public; CSRF and the account credentials                                  |
| POST `/users/me/deletion`                                                                                                                 | Current authenticated account only; CSRF and current password             |
| GET `/forum/categories`, `/forum/categories/{slug}`, `/forum/posts`, `/forum/posts/{slug}`, `/forum/posts/{slug}/comments`, `/forum/tags` | Public/optional authentication                                            |
| GET `/search`, `/recommendations/posts`, `/recommendations/tags`, `/analytics/trending-posts`, `/users/{username}`                        | Public; `/users/me` takes precedence over the public username matcher     |
| GET/PATCH `/users/me`; POST `/users/me/password`; GET `/users/me/subscriptions`, `/users/me/comments`                                     | Current authenticated account only                                        |
| GET/PUT/DELETE `/users/{username}/follow`; GET `/users/me/follows`                                                                        | Authenticated; current user's own follows; unsafe operations require CSRF |
| GET/PUT `/users/me/analytics-visibility`                                                                                                  | Current authenticated account only; PUT requires CSRF                     |
| GET/HEAD `/analytics/public/profiles/{username}/summary`                                                                                  | Public for active accounts with publication enabled                       |
| GET/HEAD `/privacy/data-processing`                                                                                                       | Public processing metadata                                                |
| POST `/forum/posts`                                                                                                                       | Authenticated; existing category/content validation                       |
| PATCH/DELETE `/forum/posts/{slug}`                                                                                                        | Author, ADMIN or MODERATOR via PostSecurity                               |
| PATCH `/forum/posts/{slug}/pin`                                                                                                           | ADMIN or MODERATOR                                                        |
| POST/PATCH/DELETE `/forum/categories[/{slug}]`                                                                                            | ADMIN                                                                     |
| POST `/forum/posts/{slug}/comments`; PATCH/DELETE `/forum/comments/{id}`                                                                  | Authenticated; existing author/moderation checks for mutation             |
| POST `/forum/votes`; DELETE `/forum/votes/{id}`                                                                                           | Authenticated; vote owner rules                                           |
| GET/PUT/DELETE `/forum/posts/{slug}/subscription`                                                                                         | Authenticated; current user's discussion notification state               |
| GET `/notifications`; PATCH `/notifications/read-all`, `/notifications/{id}/read`; DELETE `/notifications/{id}`                           | Authenticated recipient only                                              |
| POST `/ai/suggest-tags`; GET `/analytics/me`, `/analytics/me/activity`, `/analytics/me/posts`                                             | Authenticated; existing service validation                                |
| GET `/analytics/posts/{id}`                                                                                                               | ADMIN or MODERATOR                                                        |
| GET `/analytics/summary`, `/analytics/trends`, `/admin/ping`                                                                              | ADMIN                                                                     |

Profile analytics visibility (PWDRZ-210) defaults to private for new and existing
accounts. Authenticated owners read and replace their own `enabled` preference.
The public summary returns 7 or 30 UTC calendar days (`7d` by default) through
the current partial day. `windowStart` is inclusive and `windowEnd` equals the
exclusive `generatedAt`. Counts use creation time and current visibility.
Published and locked posts qualify. Visible authored comments qualify only when
reachable in a public thread, including replies below deleted placeholders.
Posts and comments created before opt-in can qualify. The summary includes no
private activity and has no effect on `/analytics/me`, `/analytics/me/activity` or ordinary
profile access.

Public summary success and unavailable responses have `Cache-Control: no-store`
and no validators. Private, missing and inactive profiles receive the same `404`.
An opted-in active profile with no qualifying contributions receives `200` and
two zero counts. Once an opt-out is committed, subsequent requests cannot retrieve
the summary. The frontend must also drop already displayed data on an observed
opt-out, refetch when the profile or account context changes, and remove the prior
summary on an unavailable response. Information already copied by a viewer can
remain with that viewer.

Post engagement boundaries (PWDRZ-167): GET/HEAD `/analytics/public/posts/{id}`
is public for PUBLISHED/LOCKED posts only (404 for DRAFT/DELETED/missing, even
to the author). GET `/analytics/me/posts/{id}` is author-only, including their
draft: guest 401, another member or staff 404, deleted/missing 404. The existing
staff `/analytics/posts/{id}` policy is unchanged. See [post engagement](post-engagement.md)
for fields, metric definitions and publication privacy.

Unknown safe API paths return MVC 404, wrong methods return 405, with
ProblemDetail rather than SPA HTML; unsafe requests still undergo CSRF first.
Known private paths require authentication even when their particular resource
does not exist. Hidden 501 placeholders retain their owning tasks and are not
published as implemented contracts. Swagger is development-only and disabled by
default. Session-store failures outside MVC are masked as ProblemDetail 503;
unexpected filter failures become 500. Query strings/credentials are excluded
from Gateway error and access logs.

## Concurrency and persistence decisions

V8 adds the standard Spring Session tables and `auth_version`; V9 drops only the
legacy refresh-token table. Historical migrations stay immutable. The standard
repository uses the application transaction manager and immediate flush so auth
state is written inside the authentication transaction before success is returned.

Repository interleaving tests demonstrate that `changeSessionId` on an existing
row can be undone by another loaded request's late save. Standard Spring
`SessionFixationProtectionStrategy` creates a new row instead. Deleted rows are
not reinserted by an ordinary late save. A small PostgreSQL transaction advisory
lock serializes authentication/logout transitions for a browser lineage stored
in the existing principal-name index. It prevents a logout that already loaded
the old session from missing a concurrently committed replacement. Normal
requests are not serialized; no extra lifecycle table, token registry or custom
session repository exists. A request whose old session was already removed fails
with 403 and must explicitly bootstrap again. PostgreSQL lock/transaction
verification results are recorded in the [execution notes](../agent-task-backlog/pwdrz-99-execution.md).

## One-release cutover

Use one coordinated release of backend, Gateway and SPA. Stop serving the old
versions; apply forward-only V8/V9 through Flyway; start the new stack and perform
the migrated-schema/session acceptance checks before exposing it. V9 permanently
removes old refresh credentials. No rollback to the JWT backend is promised.
Keep the deployment's normal database backup/recovery procedure; do not delete
users, hashes or product data. Clear `refreshToken` using `COOKIE_PATH` (the old
path, default `/api/auth`). Existing users sign in again. Neither Gateway nor backend requires `JWT_SECRET` after PWDRZ-104.

## Ownership and extension points

PWDRZ-104 implements the [notification transport](realtime-notifications.md): SESSION principal,
CONNECT CSRF, exact origins, recipient authorization and established-connection expiry/revocation.
SockJS uses a separate authenticated HTTP security chain. Its read-only JDBC access and session-ID
resolver keep framework metadata, heartbeats and polling from extending HTTP inactivity.
The legacy WS JWT verifier is retired; private delivery uses the same current account/session policy.

PWDRZ-161 may evaluate Spring RememberMeServices with a separate, revocable
persistent credential. Successful restoration must call the same establishment
lifecycle to create a **fresh limited session**, check account-wide revocation
and renew CSRF. PWDRZ-99 adds no remember-me filter, flag, UI, credential table,
cookie, restoration endpoint or dormant implementation. The profile-state
consolidation (PWDRZ-150) is done: see "Who is signed in" below.

## Who is signed in (PWDRZ-150)

The signed-in user's profile (`GET /users/me`) has **one** client copy: the TanStack Query entry
`currentUserQueryKey` (`frontend/src/shared/api/profile/currentUser.ts`). Nothing mirrors it in
Zustand, so nothing is synchronised by hand.

- **Written by** `shared/auth/session.ts` when the server confirms a session (page load, sign-in,
  registration, a focus check or another tab's change), and by a profile save with the server's
  answer. `AuthProvider` binds the app's `QueryClient` to the session code while it is mounted; a
  session change with no cache bound fails loudly.
- **Read by** the header, the sidebar, the guards, the comment form, the create-post button and the
  profile and settings pages, through `useCurrentUser()` (no request of its own) and `useMyProfile()`
  (read from the server when a page opens). A refetch or a save reaches all of them.
- **The store keeps only the lifecycle**: `sessionStatus` (`checking`, `authenticated`, `guest`,
  `error`), with `isAuthenticated` (only `authenticated`) and `isInitialized` (the first check has
  ended). Readers check `isAuthenticated` first, so a guest never sees a profile that is still in
  the cache. Their meaning is written in `authSlice.ts`.
- **Account isolation.** When the session is confirmed for a different user id than the cached one,
  the session code clears the whole cache before writing the new profile. When the session ends or is
  being re-checked (sign-out, expiry, another tab), `QueryProvider` clears the cache. One account's
  data is never shown to the next.
- **Guards.** `RoleGuard` waits for the lifecycle and for the role: signed in without a profile in
  the cache yet is a loader, never a redirect.
