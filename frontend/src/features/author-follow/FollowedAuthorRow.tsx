import { useIsMutating, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import AuthorAvatar from '@/features/author-follow/AuthorAvatar';
import FollowAlert from '@/features/author-follow/FollowAlert';
import { UNFOLLOW_LABEL, unfollowError, unfollowName } from '@/features/author-follow/follow.const';
import { isStaleAnswer } from '@/shared/api/forum/useSetSubscription';
import type { UserSummaryDto } from '@/shared/api/generated/models/userSummaryDto.dto';
import { followMutationKey } from '@/shared/api/profile/follow.const';
import { useSetFollow } from '@/shared/api/profile/useSetFollow';
import { authorHref } from '@/shared/lib/authorUrl';
import { authorName } from '@/shared/lib/author';
import { cn } from '@/shared/lib/cn';
import { SpinnerIcon } from '@/shared/ui/icons';

interface FollowedAuthorRowProps {
  author: UserSummaryDto;
  /** Called with the author when Unfollow is pressed, before the request: the screen plans the focus. */
  onBeforeUnfollow: (username: string) => void;
  /** The unfollow was refused or dropped: the row stays, so the planned focus is dropped. */
  onUnfollowFailed: () => void;
  onUnfollowed: (username: string) => void;
}

/**
 * One followed author: avatar, name (a link to their page), @username and an Unfollow button, two
 * Tab stops. The row has no date of membership: the list does not carry one, and none is invented.
 * A failed unfollow is said under the row, with Retry; the row stays until the server accepted.
 */
export default function FollowedAuthorRow({
  author,
  onBeforeUnfollow,
  onUnfollowFailed,
  onUnfollowed,
}: FollowedAuthorRowProps) {
  const queryClient = useQueryClient();
  const mutation = useSetFollow(author.username);
  const busy = useIsMutating({ mutationKey: followMutationKey(author.username) }) > 0;
  const [failed, setFailed] = useState(false);
  const name = authorName(author);

  async function unfollow() {
    // Asked of the cache at the press, not of the last render: a double press delivers its second
    // press before the screen has caught up with the first.
    if (queryClient.isMutating({ mutationKey: followMutationKey(author.username) }) > 0) return;
    setFailed(false);
    onBeforeUnfollow(author.username);
    try {
      await mutation.mutateAsync(false);
    } catch (error: unknown) {
      onUnfollowFailed();
      if (isStaleAnswer(error)) return;
      setFailed(true);
      return;
    }
    onUnfollowed(author.username);
  }

  return (
    <li
      data-author={author.username}
      className={cn(
        'p-3 border-b border-line last:border-b-0 flex flex-col gap-3',
        // The row of a change that is running is tinted, as in the design.
        busy && 'bg-raised'
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AuthorAvatar
            username={author.username}
            displayName={author.displayName}
            avatarUrl={author.avatarUrl}
          />
          <div className="flex flex-col min-w-0">
            <Link
              to={authorHref(author.username)}
              className="text-fg font-semibold wrap-anywhere hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            >
              {name}
            </Link>
            <span className="text-fg-subtle text-sm break-all">@{author.username}</span>
          </div>
        </div>
        <button
          type="button"
          aria-label={unfollowName(author.username)}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          onClick={() => void unfollow()}
          className="self-start sm:self-auto inline-flex items-center justify-center gap-2 min-h-11 min-w-28 px-4 rounded-md border border-line bg-page text-fg text-sm font-semibold hover:bg-raised aria-disabled:cursor-wait aria-disabled:text-fg-muted aria-disabled:hover:bg-page focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {busy && <SpinnerIcon />}
          {UNFOLLOW_LABEL}
        </button>
      </div>
      {failed && (
        <FollowAlert onRetry={() => void unfollow()} retrying={busy}>
          {unfollowError(author.username)}
        </FollowAlert>
      )}
    </li>
  );
}
