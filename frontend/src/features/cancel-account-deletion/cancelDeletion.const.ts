import { DELETION_GRACE_DAYS } from '@/shared/constants/accountDeletion.const';

export const CANCEL_DELETION_TITLE = 'Cancel account deletion';
export const CANCEL_DELETION_INTRO = `Asked to delete your account? You can change your mind for ${DELETION_GRACE_DAYS} days. Enter your username and password to restore the account. This does not sign you in.`;
export const CANCEL_DELETION_SUBMIT_LABEL = 'Cancel the deletion';
export const CANCEL_DELETION_PENDING_LABEL = 'Cancelling…';

export function pendingDeadlineText(moment: string): string {
  return `Your account will be deleted for good on ${moment}. Until then, you can cancel the deletion below.`;
}

export const CANCEL_DELETION_FIELD_ERRORS = {
  usernameRequired: 'Username is required',
  passwordRequired: 'Password is required',
} as const;

/** One outcome per way the request can end; each has its own wording and next step. */
export const CANCEL_DELETION_OUTCOMES = {
  cancelled: {
    title: 'Deletion cancelled',
    text: 'Your account is restored as it was before the request. You can sign in now.',
  },
  nothingPending: {
    title: 'Nothing to cancel',
    text: 'No deletion is pending for this account. You can sign in as usual.',
  },
  final: {
    title: 'The deletion is final',
    text: `The ${DELETION_GRACE_DAYS} days to cancel have passed, so this account can no longer be restored. Its data is erased or about to be. You can register again with the same username and email.`,
  },
} as const;
export type CancelDeletionFinalOutcome = keyof typeof CANCEL_DELETION_OUTCOMES;

export const CANCEL_DELETION_INVALID_MESSAGE = 'Invalid username or password';
export const CANCEL_DELETION_THROTTLED_MESSAGE =
  'Too many attempts. Wait a few minutes and try again.';
export const CANCEL_DELETION_FAILED_MESSAGE =
  'We could not cancel the deletion, so nothing has changed. Please try again.';

export const CANCEL_DELETION_SIGN_IN_LABEL = 'Go to sign in';
export const CANCEL_DELETION_SUPPORT_LABEL = 'Questions about your data? Read about privacy';
export const CANCEL_DELETION_BACK_LABEL = 'Back to sign in';
