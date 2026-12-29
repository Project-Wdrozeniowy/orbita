import {
  DELETE_ACCOUNT_FAILED_MESSAGE,
  DELETE_ACCOUNT_FIELD_ERRORS,
} from '@/features/delete-account/deleteAccount.const';
import { apiErrorStatus } from '@/shared/api/client/apiError';

export interface DeleteAccountError {
  /** Shown under the password input. */
  password?: string;
  /** Shown for the whole form, when the password is not to blame. */
  form?: string;
}

/**
 * Turns a failed request into messages written by us; server texts are never shown. A 400 means
 * the password was empty or wrong. Everything else (403, 5xx, no network) leaves the account as
 * it was, and the form says so. A 401 never gets here: the shared client ends the session.
 */
export function getDeleteAccountError(error: unknown): DeleteAccountError {
  if (apiErrorStatus(error) === 400) return { password: DELETE_ACCOUNT_FIELD_ERRORS.incorrect };
  return { form: DELETE_ACCOUNT_FAILED_MESSAGE };
}
