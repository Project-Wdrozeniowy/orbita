import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import FollowedAuthorRow from '@/features/author-follow/FollowedAuthorRow';
import {
  FOLLOWING_BROWSE,
  FOLLOWING_EMPTY,
  FOLLOWING_LOADING_LABEL,
  FOLLOWING_LOAD_ERROR,
  FOLLOWING_NOTE,
  FOLLOWING_TITLE,
  LOADING_MORE_LABEL,
  LOAD_MORE_LABEL,
  RETRY_LABEL,
} from '@/features/author-follow/follow.const';
import UnfollowBanner from '@/features/author-follow/UnfollowBanner';
import { FOLLOWS_PAGE_SIZE } from '@/shared/api/profile/follow.const';
import { useMyFollows } from '@/shared/api/profile/useMyFollows';
import { getLoadPhase } from '@/shared/lib/loadPhase';
import PanelError from '@/shared/ui/PanelError';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';

/** The most banners shown at once: an older unfollow is still a plain Follow on the author's page. */
const BANNERS = 3;

interface FollowingListProps {
  /** `null` while the profile itself is still loading: nothing is asked until the account is known. */
  userId: number | null;
  pageSize?: number;
}

/**
 * The authors the member follows (Figma "Author following", own profile): a row each, the loading,
 * empty and failed states, "Load more", and the way back after an unfollow. An author leaves the list
 * only after the server accepted; a banner says "Stopped following <username>. Undo" for five
 * seconds, and the focus goes to the next author's link, or to the heading if there is none, so a
 * keyboard user does not lose their place. Watched discussions are not here: they are another list.
 */
export default function FollowingList({
  userId,
  pageSize = FOLLOWS_PAGE_SIZE,
}: FollowingListProps) {
  const query = useMyFollows(userId, pageSize);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Who is being removed and who comes next, to move the focus once the row has left.
  const moving = useRef<{ removed: string; next: string | null } | null>(null);
  const [stopped, setStopped] = useState<string[]>([]);

  const pages = query.data?.pages ?? [];
  // The pages are offset-based: an author can come again as the first of the next page.
  const authors = [
    ...new Map(pages.flatMap((page) => page.content).map((author) => [author.id, author])).values(),
  ];
  const phase = getLoadPhase(query);
  const usernames = authors.map((author) => author.username).join('\n');

  useEffect(() => {
    const move = moving.current;
    if (!move || usernames.split('\n').includes(move.removed)) return;
    moving.current = null;
    const next =
      move.next === null
        ? null
        : listRef.current?.querySelector<HTMLElement>(
            `li[data-author="${CSS.escape(move.next)}"] a`
          );
    (next ?? headingRef.current)?.focus();
  }, [usernames]);

  const dismiss = useCallback(
    (username: string) => setStopped((list) => list.filter((entry) => entry !== username)),
    []
  );

  function prepareFocus(username: string) {
    const index = authors.findIndex((author) => author.username === username);
    moving.current = { removed: username, next: authors[index + 1]?.username ?? null };
  }

  let body;
  if (phase === 'failed' || phase === 'retrying') {
    // Kept on screen while the retry runs, so the keyboard user keeps their place.
    body = (
      <PanelError
        message={FOLLOWING_LOAD_ERROR}
        onRetry={() => query.refetch()}
        retrying={phase === 'retrying'}
        retryLabel={RETRY_LABEL}
      />
    );
  } else if (phase === 'loading') {
    body = (
      <SkeletonStatus label={FOLLOWING_LOADING_LABEL} className="flex flex-col gap-3">
        {Array.from({ length: 3 }, (_, index) => (
          <div key={index} className="h-[68px] rounded-xl bg-raised animate-pulse" />
        ))}
      </SkeletonStatus>
    );
  } else if (authors.length === 0 && !query.hasNextPage && query.isRefetchError) {
    // An old empty list must not be stated as the truth.
    body = (
      <PanelError
        message={FOLLOWING_LOAD_ERROR}
        onRetry={() => query.refetch()}
        retrying={query.isFetching}
        retryLabel={RETRY_LABEL}
      />
    );
  } else if (authors.length === 0 && !query.hasNextPage) {
    body = (
      <div className="flex flex-col items-start gap-2 rounded-xl border border-line bg-raised px-4 py-3 text-sm text-fg-muted">
        <p>{FOLLOWING_EMPTY}</p>
        <Link
          to={FOLLOWING_BROWSE.to}
          className="text-accent hover:text-accent-hover font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {FOLLOWING_BROWSE.label}
        </Link>
      </div>
    );
  } else {
    body = (
      <>
        <ul
          ref={listRef}
          className="list-none m-0 p-0 rounded-xl border border-line bg-surface overflow-hidden"
        >
          {authors.map((author) => (
            <FollowedAuthorRow
              key={author.id}
              author={author}
              onBeforeUnfollow={prepareFocus}
              onUnfollowFailed={() => {
                moving.current = null;
              }}
              onUnfollowed={(username) =>
                setStopped((list) =>
                  [...list.filter((entry) => entry !== username), username].slice(-BANNERS)
                )
              }
            />
          ))}
        </ul>
        {query.isRefetchError && (
          <p role="alert" className="text-warning text-sm">
            {FOLLOWING_LOAD_ERROR}
          </p>
        )}
        {query.isFetchNextPageError && (
          <p role="alert" className="text-warning text-sm">
            {FOLLOWING_LOAD_ERROR}
          </p>
        )}
        {query.hasNextPage && (
          <button
            type="button"
            onClick={() => {
              // A refresh under way is kept: it may be taking back an author.
              if (!query.isFetchingNextPage) void query.fetchNextPage();
            }}
            aria-disabled={query.isFetchingNextPage}
            className="self-center rounded-lg border border-line-strong px-5 py-2.5 text-sm font-semibold text-fg-soft hover:bg-raised aria-disabled:opacity-60 aria-disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {query.isFetchingNextPage ? LOADING_MORE_LABEL : LOAD_MORE_LABEL}
          </button>
        )}
      </>
    );
  }

  return (
    <section aria-label={FOLLOWING_TITLE} className="flex flex-col gap-3">
      <div>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-fg font-semibold text-lg outline-none focus-visible:outline-2 focus-visible:outline-accent"
        >
          {FOLLOWING_TITLE}
        </h2>
        <p className="text-fg-subtle text-sm mt-1">{FOLLOWING_NOTE}</p>
      </div>
      {/* A live region that exists from the first render, so a banner is read when it appears. */}
      <div role="status" className="empty:hidden flex flex-col gap-2">
        {stopped.map((username) => (
          <UnfollowBanner key={username} username={username} onDone={dismiss} />
        ))}
      </div>
      {body}
    </section>
  );
}
