import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { getDeleteAccountError } from '@/features/delete-account/deleteAccount';
import {
  DELETE_ACCOUNT_BUTTON_LABEL,
  DELETE_ACCOUNT_CONFIRM_LABEL,
  DELETE_ACCOUNT_CONSEQUENCES,
  DELETE_ACCOUNT_KEEP_LABEL,
  DELETE_ACCOUNT_PASSWORD_HINT,
  DELETE_ACCOUNT_PASSWORD_LABEL,
  DELETE_ACCOUNT_PENDING_LABEL,
  DELETE_ACCOUNT_TITLE,
  deleteAccountCancelText,
  deleteAccountDateText,
} from '@/features/delete-account/deleteAccount.const';
import { deleteAccountSchema } from '@/features/delete-account/deleteAccount.schema';
import type { DeleteAccountFormData } from '@/features/delete-account/deleteAccount.schema';
import { useRequestAccountDeletion } from '@/shared/api/generated/orbita.api';
import { sessionRevoked } from '@/shared/auth/session';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { setSignedOutRedirect } from '@/shared/auth/signedOutRedirect';
import { CANCEL_DELETION_PATH } from '@/shared/constants/accountDeletion.const';
import {
  expectedDeletionDeadline,
  formatDeletionDay,
  type DeletionNoticeState,
} from '@/shared/lib/accountDeletion';
import { cn } from '@/shared/lib/cn';
import FormField from '@/shared/ui/FormField';
import { getFieldControlProps } from '@/shared/ui/fieldA11y';

interface DeleteAccountPanelProps {
  /** The text that stands before the action, inside the danger zone. */
  description: string;
}

const BUTTON_CLASS =
  'font-semibold text-sm px-5 py-2 rounded transition-colors aria-disabled:opacity-50 aria-disabled:cursor-not-allowed';

/**
 * `POST /users/me/deletion`. The button opens a confirmation that names the date, what happens to
 * the content and how to cancel; only the password confirms. The server ends every session, this
 * one included, so a success ends it here and in the other tabs, and leads to the cancellation
 * page, which repeats the exact deadline. A failure leaves the form as it was, so it can be sent
 * again.
 */
export default function DeleteAccountPanel({ description }: DeleteAccountPanelProps) {
  const navigate = useNavigate();
  const { mutateAsync, isPending } = useRequestAccountDeletion({
    request: { skipErrorToast: true },
  });
  const [open, setOpen] = useState(false);
  // The date a request made when the form was opened would get; the exact one comes in the answer.
  const [expectedDay, setExpectedDay] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const headingId = useId();
  const detailsId = useId();

  const {
    register,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<DeleteAccountFormData>({
    resolver: zodResolver(deleteAccountSchema),
    defaultValues: { currentPassword: '' },
  });

  // The warning is read first: the focus goes to its heading, not to the password input.
  useEffect(() => {
    if (open) heading.current?.focus();
  }, [open]);

  // Closing the form returns the focus to the button that opened it.
  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    openButton.current?.focus();
  }, [open]);

  // Keyboard and screen reader users must land on the problem, not on the page body.
  useEffect(() => {
    if (formError) alertRef.current?.focus();
  }, [formError]);

  function openForm() {
    setExpectedDay(formatDeletionDay(expectedDeletionDeadline(new Date())));
    setFormError(null);
    setOpen(true);
  }

  function closeForm() {
    if (isPending) return;
    reset();
    setFormError(null);
    restoreFocus.current = true;
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    closeForm();
  }

  async function requestDeletion(values: DeleteAccountFormData) {
    if (isPending) return;
    const generation = sessionEvents.current();
    setFormError(null);
    let deadline: string;
    try {
      ({ deletionDeadline: deadline } = await mutateAsync({ data: values }));
    } catch (error: unknown) {
      // The session changed while the request was out: this form is no longer the user's.
      if (generation !== sessionEvents.current()) return;
      const { password, form } = getDeleteAccountError(error);
      if (password) {
        setError('currentPassword', { type: 'server', message: password });
        setFocus('currentPassword');
      }
      setFormError(form ?? null);
      return;
    }
    // No session check here, unlike for a failure: the deletion is done on the server whatever
    // this tab has seen since. The server ended the session, and it can end here before the new
    // page is on screen; the sign-in guard of the settings would then send the user to /login and
    // replace the page that tells the deadline and how to cancel. So the guard is told where to
    // go; the cancellation page withdraws that when it is shown.
    const state: DeletionNoticeState = { deletionDeadline: deadline };
    setSignedOutRedirect({ path: CANCEL_DELETION_PATH, state });
    try {
      await navigate(CANCEL_DELETION_PATH, { replace: true, state });
      // This clears the cached profile and tells the other tabs, which then read the session
      // again and find none. It is safe when the session has already ended.
      sessionRevoked();
    } catch (error: unknown) {
      setSignedOutRedirect(null);
      throw error;
    }
  }

  if (!open) {
    return (
      <>
        <p id={detailsId} className="text-fg-subtle text-sm">
          {description}
        </p>
        <button
          ref={openButton}
          type="button"
          aria-describedby={detailsId}
          onClick={openForm}
          className={cn(BUTTON_CLASS, 'self-start bg-red-600 hover:bg-red-700 text-white')}
        >
          {DELETE_ACCOUNT_BUTTON_LABEL}
        </button>
      </>
    );
  }

  return (
    <form
      onSubmit={handleSubmit(requestDeletion)}
      onKeyDown={handleKeyDown}
      noValidate
      aria-labelledby={headingId}
      className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-lg p-4 flex flex-col gap-4"
    >
      <h3
        ref={heading}
        id={headingId}
        tabIndex={-1}
        className="text-red-800 dark:text-red-200 font-semibold text-base focus:outline-none"
      >
        {DELETE_ACCOUNT_TITLE}
      </h3>

      <div className="flex flex-col gap-2 text-sm text-red-900 dark:text-red-100">
        <p className="font-semibold">{deleteAccountDateText(expectedDay)}</p>
        <ul className="list-disc pl-5 flex flex-col gap-1">
          {DELETE_ACCOUNT_CONSEQUENCES.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <p>{deleteAccountCancelText(expectedDay)}</p>
      </div>

      {formError && (
        <div
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="bg-surface border border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 text-sm px-4 py-3 rounded focus:outline-none"
        >
          {formError}
        </div>
      )}

      <FormField
        label={DELETE_ACCOUNT_PASSWORD_LABEL}
        id="delete-account-password"
        hint={DELETE_ACCOUNT_PASSWORD_HINT}
        error={errors.currentPassword?.message}
      >
        <input
          {...register('currentPassword')}
          {...getFieldControlProps({
            id: 'delete-account-password',
            hasHint: true,
            hasError: Boolean(errors.currentPassword),
          })}
          type="password"
          autoComplete="current-password"
          readOnly={isPending}
          className={cn('input', errors.currentPassword && 'ring-2 ring-red-500')}
        />
      </FormField>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          // aria-disabled (not disabled) while sending: the button keeps keyboard focus.
          aria-disabled={isPending}
          onClick={(event) => {
            if (isPending) event.preventDefault();
          }}
          className={cn(BUTTON_CLASS, 'bg-red-600 hover:bg-red-700 text-white')}
        >
          {isPending ? DELETE_ACCOUNT_PENDING_LABEL : DELETE_ACCOUNT_CONFIRM_LABEL}
        </button>
        <button
          type="button"
          aria-disabled={isPending}
          onClick={closeForm}
          className={cn(BUTTON_CLASS, 'text-fg-muted hover:text-fg px-3')}
        >
          {DELETE_ACCOUNT_KEEP_LABEL}
        </button>
      </div>
    </form>
  );
}
