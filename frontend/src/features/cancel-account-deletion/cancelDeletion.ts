import {
  CANCEL_DELETION_FAILED_MESSAGE,
  CANCEL_DELETION_INVALID_MESSAGE,
  CANCEL_DELETION_THROTTLED_MESSAGE,
} from '@/features/cancel-account-deletion/cancelDeletion.const';
import type { CancelDeletionFinalOutcome } from '@/features/cancel-account-deletion/cancelDeletion.const';
import { apiErrorStatus } from '@/shared/api/client/apiError';

export type CancelDeletionResult =
  /** The request ended the way the page can say for sure: nothing left to retry. */
  | { kind: 'done'; outcome: CancelDeletionFinalOutcome }
  /** The form stays, with this message above it; a wrong name or password also clears the password. */
  | { kind: 'retry'; message: string; wrongCredentials: boolean };

/**
 * What a failed `POST /auth/deletion-cancellation` means, in our words (server text is never
 * shown). 409 means nothing is pending and 410 means the deadline has passed. These are reported
 * only for correct credentials, so they say nothing to someone who does not own the account.
 * 401 is a wrong name or password, or a banned account; the API does not tell them apart.
 */
export function getCancelDeletionResult(error: unknown): CancelDeletionResult {
  switch (apiErrorStatus(error)) {
    case 409:
      return { kind: 'done', outcome: 'nothingPending' };
    case 410:
      return { kind: 'done', outcome: 'final' };
    case 401:
      return { kind: 'retry', message: CANCEL_DELETION_INVALID_MESSAGE, wrongCredentials: true };
    case 429:
      return { kind: 'retry', message: CANCEL_DELETION_THROTTLED_MESSAGE, wrongCredentials: false };
    default:
      return { kind: 'retry', message: CANCEL_DELETION_FAILED_MESSAGE, wrongCredentials: false };
  }
}
