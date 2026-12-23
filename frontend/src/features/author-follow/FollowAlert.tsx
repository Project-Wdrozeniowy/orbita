import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { RETRY_LABEL } from '@/features/author-follow/follow.const';
import { cn } from '@/shared/lib/cn';
import { AlertCircleIcon } from '@/shared/ui/icons';

interface FollowAlertProps {
  children: ReactNode;
  /** The change can be tried again: the failure offers Retry. */
  onRetry?: () => void;
  /** A retry is running: Retry ignores further activations. */
  retrying?: boolean;
  /** The failure is a session that has ended: it offers the way to sign in instead of a retry. */
  link?: { to: string; label: string };
  className?: string;
}

const ACTION =
  'font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** A failure of following, in the red of the design's alerts, announced when it appears. */
export default function FollowAlert({
  children,
  onRetry,
  retrying,
  link,
  className,
}: FollowAlertProps) {
  return (
    <div
      role="alert"
      className={cn(
        // The design's tint and border; the text is the darker red (its #dc2626 is 4.47:1 on the tint).
        'flex items-start gap-3 rounded-lg border px-4 py-3 text-sm',
        'bg-red-600/5 border-red-600/60 text-red-700 dark:bg-red-500/10 dark:border-red-500/60 dark:text-red-300',
        className
      )}
    >
      <span className="mt-0.5 shrink-0">
        <AlertCircleIcon />
      </span>
      {/* The words, then the action after them; on a narrow screen the action wraps under the words. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
        <p className="wrap-anywhere">{children}</p>
        {onRetry && (
          <button
            type="button"
            onClick={() => {
              if (!retrying) onRetry();
            }}
            aria-disabled={retrying || undefined}
            className={ACTION}
          >
            {RETRY_LABEL}
          </button>
        )}
        {link && (
          <Link to={link.to} className={ACTION}>
            {link.label}
          </Link>
        )}
      </div>
    </div>
  );
}
