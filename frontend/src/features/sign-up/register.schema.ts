import { z } from 'zod';
import { PRIVACY_POLICY_LABEL, TERMS_LABEL } from '@/shared/constants/legalDocuments.const';
import { PASSWORD_LENGTH_ERRORS, PASSWORD_MIN_LENGTH } from '@/shared/constants/password.const';
import { fitsPasswordLimit } from '@/shared/lib/passwordLength';
// The email, password and display name limits mirror backend RegisterRequest. The username
// character rule and the password letter/number rule are UI-only and stricter than the API.

export const registerSchema = z
  .object({
    username: z
      .string()
      .min(1, 'Username is required')
      .min(3, 'Username must be at least 3 characters')
      .max(50, 'Username must be at most 50 characters')
      .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'),
    email: z
      .string()
      .min(1, 'Email is required')
      .max(100, 'Email must be at most 100 characters')
      .email('Please enter a valid email address'),
    password: z
      .string()
      .min(1, 'Password is required')
      .min(PASSWORD_MIN_LENGTH, PASSWORD_LENGTH_ERRORS.tooShort)
      .refine(fitsPasswordLimit, PASSWORD_LENGTH_ERRORS.tooLong)
      .regex(/[a-zA-Z]/, 'Password must contain at least one letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
    // Optional, as in the API: empty means "show my username". Trimmed, so a blank value is empty.
    displayName: z.string().trim().max(100, 'Display name must be at most 100 characters'),
    terms: z.literal(true, `You must agree to the ${TERMS_LABEL} and ${PRIVACY_POLICY_LABEL}`),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type RegisterFormData = z.infer<typeof registerSchema>;
