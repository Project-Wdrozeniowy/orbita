import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import CancelDeletionForm from '@/features/cancel-account-deletion/CancelDeletionForm';
import {
  CANCEL_DELETION_BACK_LABEL,
  CANCEL_DELETION_INTRO,
  CANCEL_DELETION_SUPPORT_LABEL,
  CANCEL_DELETION_TITLE,
  pendingDeadlineText,
} from '@/features/cancel-account-deletion/cancelDeletion.const';
import { DELETION_SUPPORT_PATH } from '@/shared/constants/accountDeletion.const';
import { deadlineFromState, formatDeletionMoment } from '@/shared/lib/accountDeletion';
import { setSignedOutRedirect } from '@/shared/auth/signedOutRedirect';
import OrbitaLogo from '@/shared/ui/OrbitaLogo';

const LINK_CLASS =
  'text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500';

/**
 * Cancels a pending account deletion, signed out. Right after a request the exact deadline comes
 * with the navigation; anyone else (a bookmark, the link on the sign-in page) sees the form alone.
 */
export default function CancelDeletionPage() {
  const { state } = useLocation();

  // The page the sign-in guard was told to lead to is on screen: the redirect has done its job.
  useEffect(() => {
    setSignedOutRedirect(null);
  }, []);

  const deadline = deadlineFromState(state);
  const moment = deadline ? formatDeletionMoment(deadline) : null;

  return (
    <div className="w-full max-w-md flex flex-col gap-5">
      <div className="flex flex-col items-center gap-2">
        <OrbitaLogo size={64} />
        <h1 className="text-fg font-bold text-3xl text-center mt-2">{CANCEL_DELETION_TITLE}</h1>
      </div>

      {moment && (
        <div
          role="status"
          className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200 text-sm px-4 py-3 rounded"
        >
          <p className="font-semibold">Your account deletion is scheduled.</p>
          <p>{pendingDeadlineText(moment)}</p>
        </div>
      )}

      <p className="text-fg-subtle text-sm text-center">{CANCEL_DELETION_INTRO}</p>

      <CancelDeletionForm />

      <div className="flex flex-col items-center gap-2">
        <Link to="/login" className={LINK_CLASS}>
          {CANCEL_DELETION_BACK_LABEL}
        </Link>
        <Link to={DELETION_SUPPORT_PATH} className={LINK_CLASS}>
          {CANCEL_DELETION_SUPPORT_LABEL}
        </Link>
      </div>
    </div>
  );
}
