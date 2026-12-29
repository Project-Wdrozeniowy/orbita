/** The length of a new password, as in the API: registration and password change share it. */
export const PASSWORD_MIN_LENGTH = 8;
/** In UTF-8 bytes, because the server cannot hash more. For plain Latin text it equals characters. */
export const PASSWORD_MAX_BYTES = 72;

const NON_LATIN_NOTE = 'Accented or non-Latin letters and emoji count as 2 or more.';

export const PASSWORD_LENGTH_ERRORS = {
  tooShort: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  tooLong: `Password must be at most ${PASSWORD_MAX_BYTES} characters. ${NON_LATIN_NOTE}`,
  rejected: `Password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_BYTES} characters. ${NON_LATIN_NOTE}`,
} as const;
