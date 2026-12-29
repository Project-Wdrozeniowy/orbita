import { z } from 'zod';
import { CANCEL_DELETION_FIELD_ERRORS } from '@/features/cancel-account-deletion/cancelDeletion.const';

/** The API validates only that both are present; passwords are never trimmed. */
export const cancelDeletionSchema = z.object({
  username: z.string().trim().min(1, CANCEL_DELETION_FIELD_ERRORS.usernameRequired),
  password: z.string().min(1, CANCEL_DELETION_FIELD_ERRORS.passwordRequired),
});

export type CancelDeletionFormData = z.infer<typeof cancelDeletionSchema>;
