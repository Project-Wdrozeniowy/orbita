# Terms of Service and Privacy Policy (PWDRZ-248)

The registration form requires "I agree to the Terms of Service and Privacy Policy". Both documents are
pages of Orbita, open to everyone and linked from the form and from the footers:

| Document         | Address           | Text                                                   | Page code                              |
| ---------------- | ----------------- | ------------------------------------------------------ | -------------------------------------- |
| Terms of Service | `/terms`          | `frontend/src/pages/legal/content/terms-of-service.md` | `pages/legal/ui/TermsPage.tsx`         |
| Privacy Policy   | `/privacy-policy` | `frontend/src/pages/legal/content/privacy-policy.md`   | `pages/legal/ui/PrivacyPolicyPage.tsx` |

**Status: draft.** The texts were drafted from how the system behaves today (the sources are in the table
below), and have **not** been approved by the project owner or checked by a lawyer. Until they are,
every page says so in a note under the title, and nothing in them claims legal compliance. The two
documents are not the same as the data page (`/privacy`, "How Orbita uses your data", PWDRZ-218), which
explains how the system handles data, shows own values and says it is not a privacy policy.

## What the owner has to do

1. Read both texts, and change the wording where it is not right for the project.
2. Settle each point marked `[Owner to confirm: …]` in the texts, and remove the mark. They are:

   | Where             | Point                                                                                          |
   | ----------------- | ---------------------------------------------------------------------------------------------- |
   | Both              | The legal form and postal address of the controller / operator ("Orbita Project Contributors") |
   | Both              | The minimum age (drafted as 16)                                                                |
   | Terms             | The governing law and the competent court (drafted as Polish law, consumer law preserved)      |
   | Privacy Policy §3 | The tag suggestion provider on the public deployment, its location and retention               |
   | Privacy Policy §4 | The legal bases (the whole section is a draft)                                                 |
   | Privacy Policy §5 | Whether scheduled cleanup of opening details is on in the public deployment, and its threshold |
   | Privacy Policy §5 | The retention period of server and gateway logs                                                |
   | Privacy Policy §6 | The hosting provider and the processing agreement                                              |
   | Privacy Policy §7 | The transfer safeguard for each provider used (GIPHY, the tag suggestion provider)             |
   | Privacy Policy §9 | Whether backups exist and how long they are kept                                               |

3. Decide whether the line under the card in the sign-up design ("By signing up, you agree to our
   community guidelines and content policy") is wanted. The community rules and the content policy are
   section 4 of the Terms, so the checkbox already covers them, and the line was not added: it would be a
   second agreement beside the checkbox.
4. Decide whether the agreement should be recorded. The register request has only `username`, `email`,
   `password` and `displayName` (the checkbox is form-only), so the system keeps no record of who accepted
   which version. That is a backend and legal question, out of scope of PWDRZ-248.
5. Approve: in `pages/legal/config/legal.const.ts` set `approved: true` and update `version` and `date`.
   The draft note disappears from both pages. A change to the texts after that gets a new version and
   date, and a notice to signed-in users (the texts promise one for a material change).

## Where each statement comes from

The texts say only what the code and the docs support. When one of these changes, the text must change
with it (the unit tests keep the numbers in step with the code constants).

| Statement                                                                                                                    | Source                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Data categories, purposes, audiences, retention, controls, the tag provider                                                  | `DataProcessingOverviewService` (the server's own words, shown live on `/privacy`)     |
| Session ends after 60 minutes idle or 12 hours; the anonymous session 15 minutes; cookie `SESSION` HttpOnly, SameSite=Strict | [sessions.md](sessions.md)                                                             |
| 14 days to cancel a deletion, then erasure at the next hourly run; what is cleared and what stays                            | [account-deletion.md](account-deletion.md) ("What happens to the data")                |
| Storage choice lasts 180 days; theme and up to five recent searches                                                          | `shared/lib/storageConsent.ts` (`CONSENT_LIFETIME_MS`), `shared/lib/recentSearches.ts` |
| The browser asks GIPHY directly for GIF search and for the GIFs of a text; a text keeps only the GIF's id                    | [frontend guide, GIF picker](frontend/README.md#gif-picker-pwdrz-232-reworked)         |
| The support address                                                                                                          | the footer of every page (`shared/ui/SupportContact.tsx`)                              |
| Sign-in attempts are rate limited                                                                                            | [gateway README](../../gateway/README.md)                                              |
| Owner-only drafts, moderator and administrator roles, hidden comments                                                        | the API (`openapi.json`: `Role`, post and comment statuses)                            |

## Code

- The pages render the Markdown with `pages/legal/lib/legalMarkdown.tsx`: no raw HTML, headings get ids
  (`9. Deleting your account` is `#9-deleting-your-account`), internal links use the router, a script link is
  never followed. A table of contents is built from the `##` headings.
- The form's links open in a new tab (`rel="noopener"`), so what was typed stays; the form says so in a line
  under the checkbox. The footers (main and sign-in/registration) link both documents in the same tab.
- Tests: `pages/legal/**/__tests__`, `features/sign-up/__tests__/RegisterForm.test.tsx` and, on the real
  stack, `e2e/tests/registration-agreement.spec.ts`.
