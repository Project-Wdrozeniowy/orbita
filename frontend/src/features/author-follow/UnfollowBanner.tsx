import { useEffect, useState } from 'react';
import FollowAlert from '@/features/author-follow/FollowAlert';
import {
  UNDO_LABEL,
  SESSION_EXPIRED,
  SIGN_IN_AGAIN_LABEL,
  UNDO_MS,
  authorGone,
  followError,
  stoppedFollowing,
} from '@/features/author-follow/follow.const';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import { isStaleAnswer } from '@/shared/api/forum/useSetSubscription';
import { useSetFollow } from '@/shared/api/profile/useSetFollow';
import { CheckIcon } from '@/shared/ui/icons';

interface UnfollowBannerProps {
  username: string;
  /**
   * The banner has done its work: the way back was used, or its time is over. It must keep its
   * identity between renders, or every render of the screen would start the five seconds again.
   */
  onDone: (username: string) => void;
}

/** "Stopped following <username>. Undo": offered for five seconds after an unfollow. */
export default function UnfollowBanner({ username, onDone }: UnfollowBannerProps) {
  const { mutateAsync, isPending } = useSetFollow(username);
  const [failure, setFailure] = useState<'change' | 'session' | 'gone' | null>(null);

  // A failed Undo keeps the banner, so its message is not taken away by the clock.
  useEffect(() => {
    if (failure) return;
    const timer = setTimeout(() => onDone(username), UNDO_MS);
    return () => clearTimeout(timer);
  }, [failure, onDone, username]);

  async function undo() {
    if (isPending) return;
    setFailure(null);
    try {
      await mutateAsync(true);
    } catch (error: unknown) {
      if (isStaleAnswer(error)) {
        onDone(username);
        return;
      }
      const status = apiErrorStatus(error);
      setFailure(status === 401 ? 'session' : status === 404 ? 'gone' : 'change');
      return;
    }
    onDone(username);
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-2 rounded-lg border border-line bg-raised px-4 py-3 text-sm text-fg">
        <CheckIcon />
        <span>{stoppedFollowing(username)}</span>
        {failure !== 'gone' && failure !== 'session' && (
          <button
            type="button"
            onClick={() => void undo()}
            aria-disabled={isPending || undefined}
            className="text-blue-700 dark:text-blue-300 font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {UNDO_LABEL}
          </button>
        )}
      </p>
      {failure === 'change' && <FollowAlert>{followError(username)}</FollowAlert>}
      {failure === 'session' && (
        <FollowAlert link={{ to: '/login', label: SIGN_IN_AGAIN_LABEL }}>
          {SESSION_EXPIRED}
        </FollowAlert>
      )}
      {failure === 'gone' && <FollowAlert>{authorGone(username)}</FollowAlert>}
    </div>
  );
}
