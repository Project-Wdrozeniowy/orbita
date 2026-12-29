import { PASSWORD_MAX_BYTES } from '@/shared/constants/password.const';

/** Whether the server can hash the password: it counts bytes in UTF-8, not characters. */
export function fitsPasswordLimit(password: string): boolean {
  return new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES;
}
