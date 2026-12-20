import { z } from 'zod';
import { DELETE_ACCOUNT_FIELD_ERRORS } from '@/features/delete-account/deleteAccount.const';

/** Passwords are never trimmed: spaces are part of a password. */
export const deleteAccountSchema = z.object({
  currentPassword: z.string().min(1, DELETE_ACCOUNT_FIELD_ERRORS.required),
});

export type DeleteAccountFormData = z.infer<typeof deleteAccountSchema>;
