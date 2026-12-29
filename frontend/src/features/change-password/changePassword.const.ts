import { PASSWORD_LENGTH_ERRORS } from '@/shared/constants/password.const';

export const PASSWORD_FIELDS = ['currentPassword', 'newPassword'] as const;
export type PasswordField = (typeof PASSWORD_FIELDS)[number];

export const PASSWORD_CHANGE_ERROR_MESSAGE = 'We could not change your password. Please try again.';
export const PASSWORD_CHANGED_MESSAGE = 'Password changed. Please sign in again.';

/** What the user is told before the change, because it ends every session. */
export const PASSWORD_CONFIRM_TITLE = 'Change your password and sign out?';
export const PASSWORD_CONFIRM_TEXT =
  'Changing your password signs you out on all devices, including this one. You will need to sign in again with the new password.';

/** One wording per rule, used by the form validation and the mapping of server errors. */
export const PASSWORD_FIELD_ERRORS = {
  currentRequired: 'Enter your current password',
  currentIncorrect: 'Your current password is incorrect',
  newRequired: 'Enter a new password',
  newRejected: PASSWORD_LENGTH_ERRORS.rejected,
  newTooShort: PASSWORD_LENGTH_ERRORS.tooShort,
  newTooLong: PASSWORD_LENGTH_ERRORS.tooLong,
  confirmRequired: 'Repeat the new password',
  confirmMismatch: 'Passwords do not match',
} as const;
