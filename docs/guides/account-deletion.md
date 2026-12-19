# Account deletion and erasure

Deletion has two parts. The request and its cancellation are reversible and described in
[sessions](sessions.md). This guide covers the permanent erasure (PWDRZ-223).

`AccountErasureService.erase(userId)` is the only erasure operation. The scheduled run and a manual
run both have to use it. It erases an account in any state, so the caller decides whether that is
allowed. A caller that erases due requests must lock the account with `UserRepository.lockById`,
check `deletion_deadline` against the clock, and call `erase` in the same transaction. This keeps a
concurrent cancellation or a second run from interfering.

Everything happens in one transaction. An interrupted run leaves the data as it was and can be
repeated. A repeat after a successful run returns `false` and changes nothing.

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
