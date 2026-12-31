## 1. Who we are

Orbita is a forum and analytics platform. It is run by the **Orbita Project Contributors**, who decide why and how your personal data is used (the "controller" in data protection law). **[Owner to confirm: the legal form and the postal address of the controller.]**

You can reach us about anything in this policy at **orbita.support.team@gmail.com**.

Orbita is currently an educational project with possible future commercial use. This policy describes what the software does today. If that changes, we will update this policy before the change takes effect.

## 2. What this policy covers

This policy explains which personal data Orbita processes, why, for how long, who else receives it, and what you can do about it. It applies to everyone who uses Orbita, with or without an account.

Two other pages go with it:

- The [Terms of Service](/terms) are the rules for using Orbita.
- [How Orbita uses your data](/privacy) is a live page. It lists the data categories as the system describes them, and for a signed-in account it shows your own values and the controls that belong to them. It is an explanation, and this policy is the document you agree to.

## 3. The data we process, and why

**Your account.** When you register, you give a username, an email address and a password, and optionally a display name. Orbita also keeps your role, account status and registration date. You may add an avatar link and a bio to your profile. We use this to create and secure your account, to sign you in and to show your profile. We store your password only as a hash, never as readable text. Your email address is visible to you and is not part of your public profile.

**What you publish.** Posts (titles, text, category, tags, status), comments and replies, with their author and time. Published posts and their comments are public. A draft or a withdrawn post can be seen by its author and by administrators. A GIF you add to a post is stored as a link and a description, not as a file.

**What you do on Orbita.** Votes, discussions you watch or mute, authors you follow, and the notifications you receive and have read. Vote totals are public. Your own watches, follows and notifications are visible to you only.

**Analytics.** Orbita counts when a post is intentionally opened, so it can show view counts, engagement and rankings. An opening record holds the post, the time, a retry identifier and, if you are signed in, your account ID. Authors see daily opening counts for their own posts. Public figures are aggregates. By default your own activity summary is private. If you choose to publish it in **Settings → Privacy**, anyone can see counts of your public posts and comments for 7 or 30 days. You can turn this off at any time.

**Tag suggestions.** If you ask for tag suggestions while writing a post, Orbita processes the title and text of that post to suggest tags. When an outside provider is configured for this, the provider also receives the title, the first part of the text and the candidate tags. Nothing is sent unless you ask for suggestions. **[Owner to confirm: the provider used on the public deployment, its location and its retention.]**

**GIFs.** If the GIF button is available, your browser sends the words you type to search straight to GIPHY (api.giphy.com), so GIPHY receives them together with your network address and your browser's technical details. Orbita sends no cookie and no account identifier with them. A post or comment that contains a GIF keeps only the GIF's identifier (the address of its page on giphy.com) and the description its author wrote, never a copy of the file. When that text is shown, your browser asks GIPHY for the GIF by its identifier and loads it from GIPHY's servers, so GIPHY sees your address then too. What GIPHY does with it is governed by GIPHY's own privacy policy.

**Technical operation.** To deliver the site and protect it, Orbita's gateway uses your network address for rate limiting and forwarding, and writes logs with the request method, path, status, size and timing.

**Browser storage and cookies.** See section 8.

## 4. Why we may use your data (legal bases)

**[Owner to confirm this section; it is a draft of the legal bases.]**

- **To provide the service you asked for** (account, publishing, discussions, notifications, your own analytics): performance of a contract with you, Article 6(1)(b) of the GDPR.
- **To keep Orbita secure and working, and to measure engagement in an aggregate way** (sessions, rate limiting, logs, opening counts, public statistics): our legitimate interests, Article 6(1)(f). You can object, see section 10.
- **Optional browser storage** (theme and recent searches), **tag suggestions** and **GIF search**: your choice. For storage that is your consent, Article 6(1)(a), and you can withdraw it at any time without affecting what came before.
- **To meet legal obligations**, where a law requires us to keep or hand over data: Article 6(1)(c).

## 5. How long we keep it

- **Your account, profile and publications:** until you delete your account (see section 9). Orbita has no automatic expiry for them.
- **Sessions:** a session ends after 60 minutes without activity or 12 hours after you signed in, whichever comes first. Signing out ends it at once. A short anonymous session used only to protect forms expires after 15 minutes.
- **Opening records:** cleanup clears your account ID and any older address or technical fields from them. The remaining rows keep the post, the type and the times, which is what preserves view counts. Orbita has no automatic expiry for those remaining rows and counts. **[Owner to confirm: whether the scheduled cleanup is on in the public deployment and its threshold.]**
- **Votes, watches and follows:** until you withdraw them. Removing a vote, unwatching or unfollowing removes the active record.
- **Notifications:** until your account is erased. Muting a discussion does not delete earlier notifications.
- **Server logs:** kept for as long as the deployment sets. **[Owner to confirm: the log retention period.]**
- **Your storage choice in the browser:** 180 days, then Orbita asks again.

## 6. Who receives your data

- **Other people on Orbita** see what you make public: your profile fields, your published posts and comments, vote totals and, only if you enable it, the activity summary.
- **Orbita staff** with a moderator or administrator role can see what the role requires, for example drafts, hidden comments and aggregate statistics.
- **Service providers** that run Orbita for us (hosting and operations). **[Owner to confirm: the hosting provider and the processing agreement.]**
- **GIPHY**, for GIF search and for the GIFs themselves, as described in section 3.
- **The tag suggestion provider**, only when you ask for suggestions and one is configured.
- **Authorities**, only where the law requires it.

We do not sell your personal data. We do not use it for automated decisions that have legal or similarly significant effects on you.

## 7. Transfers outside the European Economic Area

GIPHY and some tag suggestion providers are based outside the EEA. When data goes to them, it is protected by the safeguards that the GDPR requires, such as the European Commission's standard contractual clauses. **[Owner to confirm: the safeguard for each provider actually used.]**

## 8. Cookies and similar storage

**Cookies that Orbita needs:**

- `SESSION` keeps you signed in. It is HttpOnly (scripts cannot read it), SameSite=Strict and sent only to Orbita. It has no fixed expiry date and ends when the server ends the session or you sign out.
- A short anonymous session carries the token that protects forms from forged requests (CSRF).

These are needed to give you the service, so they are set without asking.

**Optional storage in your browser,** only if you allow it in the storage banner or in **Storage settings** (in the page footer):

- your **theme** (light or dark), and
- up to five of your **recent searches**.

You choose each one separately and can withdraw either at any time in **Storage settings**. Without your permission Orbita does not save them. Orbita also keeps your scroll position in the current tab for as long as the tab is open.

Orbita does not use advertising or third-party tracking cookies.

## 9. Deleting your account

You can delete your account in **Settings → Account**, after confirming your password.

1. Orbita signs you out everywhere and hides your profile, your public analytics summary and your content.
2. You have **14 days** to cancel. To cancel, use "Cancel account deletion" on the sign-in page with your username and password.
3. After the 14 days, cancellation closes. Permanent erasure follows at the next scheduled run, normally within the hour. Once it is done, it cannot be reversed.

When an account is erased:

- your account, profile, email address and password hash are deleted, and the username and email can be registered again;
- your sessions are deleted on every device;
- your drafts and deleted posts are deleted;
- the title, text, category and tags of your published posts are cleared. The post stays as an empty row with its status, counts, times and other people's comments, and its old link opens a neutral page;
- the text of your comments is cleared. Comments that a moderator had hidden stay hidden, so the replies below them stay hidden;
- your votes, your watches and your follows are deleted, and the scores are corrected;
- your own notifications are deleted, and other people's notifications that named you or one of your posts lose the sender and the text;
- the account ID, address and technical fields of your opening records are cleared. The rows stay, so view counts do not change.

What stays belongs to one shared placeholder account with the username `-`, which nobody can sign in with, so the remaining rows of one person are not linked to each other. Other people's replies in a discussion you started stay readable, and the discussion is closed to new comments and votes.

If you need help with an account deletion, write to **orbita.support.team@gmail.com**. Backups are outside this process. **[Owner to confirm: whether backups exist and how long they are kept.]**

## 10. Your rights

Under the GDPR you have the right to:

- **access** your data. The page [How Orbita uses your data](/privacy) shows your account, your counts, your watches and follows, and your choices. A full export file is not available in the app yet; ask us by email and we will provide your data;
- **correct** it (edit your profile and email in **Settings**);
- **have it erased** (delete your account, section 9);
- **restrict** or **object to** processing based on our legitimate interests;
- **receive** the data you gave us in a common format;
- **withdraw consent** at any time, for example for browser storage.

To use a right, write to **orbita.support.team@gmail.com**. We may need to check that you are the account holder before we act. We will answer within one month.

You may also complain to the supervisory authority. In Poland this is the **President of the Personal Data Protection Office** (Prezes Urzędu Ochrony Danych Osobowych, UODO).

## 11. Children

You must be at least **16 years old** to create an account. **[Owner to confirm the minimum age.]** If we learn that an account belongs to someone younger, we may remove it.

## 12. Security

Orbita protects your data with measures that include hashed passwords, sessions that the browser's scripts cannot read, protection against forged requests, limits on repeated sign-in attempts, and access to staff features by role. No system is perfectly secure. If a personal data breach affects you in a way the law says we must report, we will tell you.

## 13. Changes to this policy

We will change this policy when the service changes. The version and the date are at the top of the page. For a material change we will tell signed-in users before it takes effect, for example with a notice in Orbita.
