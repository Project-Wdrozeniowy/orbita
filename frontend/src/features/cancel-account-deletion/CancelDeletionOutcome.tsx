import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import {
  CANCEL_DELETION_OUTCOMES,
  CANCEL_DELETION_SIGN_IN_LABEL,
  CANCEL_DELETION_SUPPORT_LABEL,
} from '@/features/cancel-account-deletion/cancelDeletion.const';
import type { CancelDeletionFinalOutcome } from '@/features/cancel-account-deletion/cancelDeletion.const';
import { DELETION_SUPPORT_PATH } from '@/shared/constants/accountDeletion.const';

interface CancelDeletionOutcomeProps {
  outcome: CancelDeletionFinalOutcome;
}

const LINK_CLASS =
  'text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500';

/** The explicit end of a cancellation: what happened, and the next step. Focus lands on it. */
export default function CancelDeletionOutcome({ outcome }: CancelDeletionOutcomeProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { title, text } = CANCEL_DELETION_OUTCOMES[outcome];

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section
      aria-labelledby="cancel-deletion-outcome"
      className="bg-surface rounded-xl p-8 flex flex-col gap-4 border border-line"
    >
      <h2
        ref={heading}
        id="cancel-deletion-outcome"
        tabIndex={-1}
        className="text-fg font-semibold text-xl focus:outline-none"
      >
        {title}
      </h2>
      <p role="status" className="text-fg-muted text-sm">
        {text}
      </p>
      <div className="flex flex-col items-start gap-2">
        <Link to="/login" className={LINK_CLASS}>
          {CANCEL_DELETION_SIGN_IN_LABEL}
        </Link>
        {outcome === 'final' && (
          <Link to={DELETION_SUPPORT_PATH} className={LINK_CLASS}>
            {CANCEL_DELETION_SUPPORT_LABEL}
          </Link>
        )}
      </div>
    </section>
  );
}
