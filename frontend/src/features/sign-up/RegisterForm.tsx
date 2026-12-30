import { useId } from 'react';
import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import InterestsPicker from '@/features/sign-up/InterestsPicker';
import { REGISTER_FIELDS } from '@/features/sign-up/register.const';
import type { RegisterError } from '@/features/sign-up/register';
import { registerSchema } from '@/features/sign-up/register.schema';
import type { RegisterFormData } from '@/features/sign-up/register.schema';
import { useSignUp } from '@/features/sign-up/useSignUp';
import { DATA_PAGE_PATH, DATA_PAGE_PUBLIC_LABEL } from '@/shared/constants/dataPage.const';
import {
  PRIVACY_POLICY_LABEL,
  PRIVACY_POLICY_PATH,
  TERMS_LABEL,
  TERMS_PATH,
} from '@/shared/constants/legalDocuments.const';
import { cn } from '@/shared/lib/cn';
import SocialSignInNotice from '@/shared/ui/SocialSignInNotice';
import FormField from '@/shared/ui/FormField';

/**
 * Underlined: colour alone does not tell a link from the words around it. Darker (light theme) and
 * lighter (dark theme) than the accent, which is below 4.5:1 on the agreement's grey and red tints.
 */
const DOCUMENT_LINK =
  'text-blue-700 hover:text-blue-800 dark:text-blue-300 dark:hover:text-blue-200 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export default function RegisterForm() {
  // Read with each document link, which has no room for "(opens in a new tab)" in its name.
  const documentsHintId = useId();
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
  });

  // The form keeps everything the user typed; only the rejected fields are marked.
  function markRejectedFields(fields: RegisterError['fields']) {
    const rejected = REGISTER_FIELDS.filter((field) => fields[field]);
    for (const field of rejected) setError(field, { type: 'server', message: fields[field] });
    if (rejected.length > 0) setFocus(rejected[0]);
  }

  const { signUp, serverError } = useSignUp(markRejectedFields);

  return (
    <form
      onSubmit={handleSubmit(signUp)}
      className="bg-surface rounded-xl p-8 flex flex-col gap-5 border border-line"
    >
      {serverError && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-sm px-4 py-3 rounded"
        >
          {serverError}
        </div>
      )}

      <FormField
        label="Username"
        error={errors.username?.message}
        hint="Your unique handle, 3 to 50 characters"
        id="username"
      >
        <input
          {...register('username')}
          id="username"
          type="text"
          placeholder="Choose a unique username"
          autoComplete="username"
          className={cn('input', errors.username && 'ring-2 ring-red-500')}
        />
      </FormField>

      <FormField
        label="Display Name"
        hint="Shown instead of your username. Leave it empty to use your username."
        error={errors.displayName?.message}
        id="displayName"
      >
        <input
          {...register('displayName')}
          id="displayName"
          type="text"
          placeholder="Your full name or nickname"
          autoComplete="name"
          className={cn('input', errors.displayName && 'ring-2 ring-red-500')}
        />
      </FormField>

      <FormField label="Email" error={errors.email?.message} id="email">
        <input
          {...register('email')}
          id="email"
          type="email"
          placeholder="your.email@example.com"
          autoComplete="email"
          className={cn('input', errors.email && 'ring-2 ring-red-500')}
        />
      </FormField>

      <FormField
        label="Password"
        error={errors.password?.message}
        hint="Minimum 8 characters with letters and numbers"
        id="password"
      >
        <input
          {...register('password')}
          id="password"
          type="password"
          placeholder="Create a strong password"
          autoComplete="new-password"
          className={cn('input', errors.password && 'ring-2 ring-red-500')}
        />
      </FormField>

      <FormField
        label="Confirm Password"
        error={errors.confirmPassword?.message}
        id="confirmPassword"
      >
        <input
          {...register('confirmPassword')}
          id="confirmPassword"
          type="password"
          placeholder="Re-enter your password"
          autoComplete="new-password"
          className={cn('input', errors.confirmPassword && 'ring-2 ring-red-500')}
        />
      </FormField>

      <InterestsPicker />

      <div className="flex flex-col gap-1.5">
        <label
          className={cn(
            'flex items-center gap-3 rounded-lg px-4 py-3 cursor-pointer',
            errors.terms ? 'bg-red-50 dark:bg-red-500/10' : 'bg-raised'
          )}
        >
          <input
            {...register('terms')}
            type="checkbox"
            className="w-4 h-4 rounded accent-blue-600"
          />
          <span className="text-fg font-semibold text-sm">
            I agree to the{' '}
            <Link
              to={TERMS_PATH}
              target="_blank"
              rel="noopener"
              aria-describedby={documentsHintId}
              className={DOCUMENT_LINK}
            >
              {TERMS_LABEL}
            </Link>{' '}
            and{' '}
            <Link
              to={PRIVACY_POLICY_PATH}
              target="_blank"
              rel="noopener"
              aria-describedby={documentsHintId}
              className={DOCUMENT_LINK}
            >
              {PRIVACY_POLICY_LABEL}
            </Link>
          </span>
        </label>
        {errors.terms && (
          <p role="alert" className="text-danger text-xs">
            {errors.terms.message}
          </p>
        )}
        <p id={documentsHintId} className="px-4 text-xs text-fg-subtle">
          Both documents open in a new tab, so what you typed stays here.
        </p>
        {/* A new tab, so what was typed in the form is not lost. */}
        <Link
          to={DATA_PAGE_PATH}
          target="_blank"
          rel="noopener"
          className="self-start px-4 text-sm text-accent hover:text-accent-hover underline"
        >
          {DATA_PAGE_PUBLIC_LABEL} (opens in a new tab)
        </Link>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold text-sm py-2.5 rounded transition-colors"
      >
        {isSubmitting ? 'Creating account…' : 'Create Account'}
      </button>

      <SocialSignInNotice />

      <p className="text-fg-subtle text-sm text-center">
        Already have an account?{' '}
        <Link to="/login" className="text-accent hover:underline font-semibold">
          Sign In
        </Link>
      </p>
    </form>
  );
}
