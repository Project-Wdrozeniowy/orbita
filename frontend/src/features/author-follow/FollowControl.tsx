import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import FollowAlert from '@/features/author-follow/FollowAlert';
import {
  FOLLOWING_LABEL,
  FOLLOW_LABEL,
  FOLLOW_LOADING_LABEL,
  GUEST_PROMPT_LINK,
  GUEST_PROMPT_TITLE,
  SESSION_EXPIRED,
  SIGN_IN_AGAIN_LABEL,
  STATE_LOAD_ERROR,
  UNFOLLOW_LABEL,
  authorGone,
  followError,
  followName,
  followedStatus,
  followingName,
  unfollowError,
  unfollowedStatus,
} from '@/features/author-follow/follow.const';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import { followMutationKey } from '@/shared/api/profile/follow.const';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { useFollowState } from '@/shared/api/profile/useFollowState';
import { isStaleAnswer } from '@/shared/api/forum/useSetSubscription';
import { useSetFollow } from '@/shared/api/profile/useSetFollow';
import { cn } from '@/shared/lib/cn';
import { CheckIcon, SpinnerIcon, UserPlusIcon } from '@/shared/ui/icons';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';
import { useStore } from '@/store';

/** The two parts of the control, for the screen to place: they share one state. */
export interface FollowControlParts {
  /** The Follow / Following button. */
  button: ReactNode;
  /** What is said about it: the announcement (read, not shown), a failure, the sign-in prompt. */
  notice: ReactNode;
}

interface FollowControlProps {
  /** The author of the page. Never the signed-in member (the screen shows no control there). */
  username: string;
  children: (parts: FollowControlParts) => ReactNode;
}

const BUTTON =
  'group inline-flex items-center justify-center gap-2 min-h-11 min-w-32 px-3 rounded-md border text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-disabled:cursor-wait';
const OUTLINE =
  'border-accent bg-surface text-accent hover:bg-accent/10 aria-disabled:hover:bg-surface';
// The design keeps the fill while hovered (the label turns to Unfollow); the ring marks the focus.
const FILLED = 'border-blue-600 bg-blue-600 text-white';

/**
 * The Follow control of an author's public page (Figma "Author following"): one button, one Tab stop,
 * that says Follow or Following (Unfollow while hovered or focused), with the outcome read out and a
 * failure said in an alert. The relation is the server's (`GET /users/{username}/follow`), asked for
 * only when a member looks at someone else's page. A guest sees the button, and pressing it asks
 * them to sign in; nothing is requested for them. An instance belongs to one author and one account,
 * so nothing of the last one's outcome outlives it.
 *
 * It renders what the screen lays out: `children` receives the button and the notice.
 */
export default function FollowControl({ username, children }: FollowControlProps) {
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const isInitialized = useStore((state) => state.isInitialized);
  const viewer = useCurrentUser();

  // Until the session is restored a signed-in member would look like a guest. Signed in, but the
  // account not known yet: nothing is asked and nothing can be pressed.
  if (!isInitialized || (isAuthenticated && !viewer)) {
    return <>{children({ button: <Placeholder />, notice: null })}</>;
  }
  if (!isAuthenticated)
    return (
      <GuestFollow key={username} username={username}>
        {children}
      </GuestFollow>
    );
  return (
    <MemberFollow key={`${username}:${viewer?.id}`} username={username}>
      {children}
    </MemberFollow>
  );
}

function Placeholder() {
  return (
    <SkeletonStatus label={FOLLOW_LOADING_LABEL} className="h-11 w-32">
      <div className="h-11 w-32 rounded-lg bg-raised animate-pulse" />
    </SkeletonStatus>
  );
}

interface FollowPartProps {
  username: string;
  children: (parts: FollowControlParts) => ReactNode;
}
type GuestFollowProps = FollowPartProps;
type MemberFollowProps = FollowPartProps;

/** A guest sees the control and is asked to sign in: nothing is requested for them. */
function GuestFollow({ username, children }: GuestFollowProps) {
  const promptId = useId();
  const titleId = useId();
  const [asked, setAsked] = useState(false);

  const button = (
    <button
      type="button"
      aria-label={followName(username)}
      aria-expanded={asked}
      aria-controls={asked ? promptId : undefined}
      onClick={() => setAsked((value) => !value)}
      className={cn(BUTTON, OUTLINE)}
    >
      <UserPlusIcon />
      {FOLLOW_LABEL}
    </button>
  );
  const notice = asked ? (
    <div
      id={promptId}
      role="group"
      aria-labelledby={titleId}
      className="mt-3 flex items-center justify-between gap-3 flex-wrap rounded-lg border border-line bg-raised px-4 py-3"
    >
      <p id={titleId} className="text-fg text-sm font-semibold">
        {GUEST_PROMPT_TITLE}
      </p>
      <Link
        to="/login"
        className="rounded-md bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold px-5 py-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {GUEST_PROMPT_LINK}
      </Link>
    </div>
  ) : null;
  return <>{children({ button, notice })}</>;
}

type Failure = { kind: 'change' | 'session' | 'gone'; follow: boolean };

function MemberFollow({ username, children }: MemberFollowProps) {
  const queryClient = useQueryClient();
  const query = useFollowState(username);
  const mutation = useSetFollow(username);
  const busy = useIsMutating({ mutationKey: followMutationKey(username) }) > 0;
  const [announcement, setAnnouncement] = useState('');
  const [failure, setFailure] = useState<Failure | null>(null);
  const following = query.data?.following;

  /** `target` is what a Retry still wants: the direction of the failed change, not the opposite. */
  async function press(target?: boolean) {
    if (following === undefined) return;
    // Asked of the cache at the press, not of the last render: a double press delivers its second
    // press before the screen has caught up with the first.
    if (queryClient.isMutating({ mutationKey: followMutationKey(username) }) > 0) return;
    const follow = target ?? !following;
    setFailure(null);
    setAnnouncement('');
    // The relation already is what the change wanted (done elsewhere meanwhile): nothing to send.
    if (follow === following) return;
    try {
      await mutation.mutateAsync(follow);
      setAnnouncement(follow ? followedStatus(username) : unfollowedStatus(username));
    } catch (error: unknown) {
      // The answer was for a session that has ended: nothing was applied, and nothing is said.
      if (isStaleAnswer(error)) return;
      const status = apiErrorStatus(error);
      setFailure({
        kind: status === 401 ? 'session' : status === 404 ? 'gone' : 'change',
        follow,
      });
    }
  }

  // A live region that exists from the first render, so an outcome is read when it appears.
  const status = (
    <p role="status" className="sr-only">
      {announcement}
    </p>
  );

  let button: ReactNode = <Placeholder />;
  let alert: ReactNode = null;
  if (query.isError && apiErrorStatus(query.error) === 404) {
    button = null;
  } else if (following === undefined) {
    if (query.isError) {
      button = null;
      alert = (
        <FollowAlert
          className="mt-3"
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        >
          {STATE_LOAD_ERROR}
        </FollowAlert>
      );
    }
  } else {
    button = (
      <button
        type="button"
        aria-label={following ? followingName(username) : followName(username)}
        aria-disabled={busy || undefined}
        aria-busy={busy || undefined}
        onClick={() => void press()}
        className={cn(BUTTON, following ? FILLED : OUTLINE)}
      >
        {/* The spinner takes the place of the icon while the change runs, as in the design. */}
        {busy ? <SpinnerIcon /> : following ? <CheckIcon /> : <UserPlusIcon />}
        {following ? (
          <>
            <span className="group-hover:hidden group-focus-visible:hidden">{FOLLOWING_LABEL}</span>
            <span className="hidden group-hover:inline group-focus-visible:inline">
              {UNFOLLOW_LABEL}
            </span>
          </>
        ) : (
          FOLLOW_LABEL
        )}
      </button>
    );
  }
  if (failure) {
    alert =
      failure.kind === 'session' ? (
        <FollowAlert className="mt-3" link={{ to: '/login', label: SIGN_IN_AGAIN_LABEL }}>
          {SESSION_EXPIRED}
        </FollowAlert>
      ) : failure.kind === 'gone' ? (
        <FollowAlert className="mt-3">{authorGone(username)}</FollowAlert>
      ) : (
        <FollowAlert className="mt-3" onRetry={() => void press(failure.follow)} retrying={busy}>
          {failure.follow ? followError(username) : unfollowError(username)}
        </FollowAlert>
      );
  }

  return (
    <>
      {children({
        button,
        notice: (
          <>
            {status}
            {alert}
          </>
        ),
      })}
    </>
  );
}
