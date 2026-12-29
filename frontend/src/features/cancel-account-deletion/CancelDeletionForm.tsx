import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import CancelDeletionOutcome from '@/features/cancel-account-deletion/CancelDeletionOutcome';
import { getCancelDeletionResult } from '@/features/cancel-account-deletion/cancelDeletion';
import {
  CANCEL_DELETION_PENDING_LABEL,
  CANCEL_DELETION_SUBMIT_LABEL,
  CANCEL_DELETION_TITLE,
} from '@/features/cancel-account-deletion/cancelDeletion.const';
import type { CancelDeletionFinalOutcome } from '@/features/cancel-account-deletion/cancelDeletion.const';
import { cancelDeletionSchema } from '@/features/cancel-account-deletion/cancelDeletion.schema';
import type { CancelDeletionFormData } from '@/features/cancel-account-deletion/cancelDeletion.schema';
import { useCancelAccountDeletion } from '@/shared/api/generated/orbita.api';
import { cn } from '@/shared/lib/cn';
import FormField from '@/shared/ui/FormField';
import { getFieldControlProps } from '@/shared/ui/fieldA11y';

/**
 * `POST /auth/deletion-cancellation`, for the signed-out owner. It needs the account's own
 * credentials and does not sign in. Every way it can end is said: restored, nothing pending, or
 * final. A wrong password or a failure keeps the form, with the password cleared only when it was
 * wrong.
 */
export default function CancelDeletionForm() {
  const { mutateAsync, isPending } = useCancelAccountDeletion({
    request: { skipErrorToast: true },
  });
  const [outcome, setOutcome] = useState<CancelDeletionFinalOutcome | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const {
    register,
    handleSubmit,
    resetField,
    formState: { errors },
  } = useForm<CancelDeletionFormData>({
    resolver: zodResolver(cancelDeletionSchema),
    defaultValues: { username: '', password: '' },
  });

  // Keyboard and screen reader users must land on the problem, not on the page body.
  useEffect(() => {
    if (formError) alertRef.current?.focus();
  }, [formError]);

  async function cancelDeletion(values: CancelDeletionFormData) {
    if (isPending) return;
    setFormError(null);
    try {
      await mutateAsync({ data: values });
    } catch (error: unknown) {
      const result = getCancelDeletionResult(error);
      if (result.kind === 'done') {
        setOutcome(result.outcome);
        return;
      }
      setFormError(result.message);
      if (result.wrongCredentials) resetField('password');
      return;
    }
    setOutcome('cancelled');
  }

  if (outcome) return <CancelDeletionOutcome outcome={outcome} />;

  return (
    <form
      onSubmit={handleSubmit(cancelDeletion)}
      noValidate
      aria-label={CANCEL_DELETION_TITLE}
      className="bg-surface rounded-xl p-8 flex flex-col gap-5 border border-line"
    >
      {formError && (
        <div
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-sm px-4 py-3 rounded focus:outline-none"
        >
          {formError}
        </div>
      )}

      <FormField label="Username" id="cancel-deletion-username" error={errors.username?.message}>
        <input
          {...register('username')}
          {...getFieldControlProps({
            id: 'cancel-deletion-username',
            hasError: Boolean(errors.username),
          })}
          type="text"
          autoComplete="username"
          readOnly={isPending}
          className={cn('input', errors.username && 'ring-2 ring-red-500')}
        />
      </FormField>

      <FormField label="Password" id="cancel-deletion-password" error={errors.password?.message}>
        <input
          {...register('password')}
          {...getFieldControlProps({
            id: 'cancel-deletion-password',
            hasError: Boolean(errors.password),
          })}
          type="password"
          autoComplete="current-password"
          readOnly={isPending}
          className={cn('input', errors.password && 'ring-2 ring-red-500')}
        />
      </FormField>

      <button
        type="submit"
        aria-disabled={isPending}
        onClick={(event) => {
          if (isPending) event.preventDefault();
        }}
        className="w-full bg-blue-600 hover:bg-blue-700 aria-disabled:opacity-60 aria-disabled:cursor-not-allowed text-white font-semibold text-sm py-2.5 rounded transition-colors"
      >
        {isPending ? CANCEL_DELETION_PENDING_LABEL : CANCEL_DELETION_SUBMIT_LABEL}
      </button>
    </form>
  );
}
