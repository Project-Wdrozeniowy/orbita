import { DELETION_GRACE_DAYS } from '@/shared/constants/accountDeletion.const';

export const DELETE_ACCOUNT_BUTTON_LABEL = 'Delete account';
export const DELETE_ACCOUNT_CONFIRM_LABEL = 'Delete my account';
export const DELETE_ACCOUNT_PENDING_LABEL = 'Deleting…';
export const DELETE_ACCOUNT_KEEP_LABEL = 'Keep my account';

export const DELETE_ACCOUNT_TITLE = 'Delete your account?';

/** What happens to the account and its content; follows docs/guides/account-deletion.md. */
export const DELETE_ACCOUNT_CONSEQUENCES = [
  'You are signed out on every device right away, and your profile and statistics are hidden.',
  'Your posts and comments leave the forum now. Replies from other people stay readable, without your name.',
  'When the time is up, your email, password, votes, subscriptions and the text of your posts and comments are erased for good.',
  'Signing in again does not cancel the deletion.',
] as const;

export const DELETE_ACCOUNT_PASSWORD_LABEL = 'Current password';
export const DELETE_ACCOUNT_PASSWORD_HINT = 'Enter your password to confirm.';

export function deleteAccountDateText(day: string | null): string {
  return day
    ? `If you confirm now, your account is deleted for good on ${day}, ${DELETION_GRACE_DAYS} days from now.`
    : `If you confirm now, your account is deleted for good in ${DELETION_GRACE_DAYS} days.`;
}

export function deleteAccountCancelText(day: string | null): string {
  const until = day ? `before ${day}` : `within ${DELETION_GRACE_DAYS} days`;
  return `To cancel ${until}, open “Cancel account deletion” on the sign-in page and enter your username and password. After that the deletion cannot be undone.`;
}

export const DELETE_ACCOUNT_FIELD_ERRORS = {
  required: 'Enter your current password',
  incorrect: 'Your current password is incorrect',
} as const;

export const DELETE_ACCOUNT_FAILED_MESSAGE =
  'We could not start the deletion, so your account has not changed. Please try again.';
