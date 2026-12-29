import { useInfiniteQuery } from '@tanstack/react-query';
import { ANALYTICS_REQUEST } from '@/shared/api/analytics/analytics.const';
import {
  getListFollowedAuthorsQueryKey,
  listFollowedAuthors,
} from '@/shared/api/generated/orbita.api';

/**
 * The authors the signed-in member follows, the most recently followed first, a page at a time
 * (`GET /users/me/follows`). The list is private: its key carries the account and the page size, so
 * it is never read back for another account, and the session code also clears the cache on
 * sign-out. Nothing is asked until the account is known. An author can stop being available at any
 * time, so the list is read again whenever it is opened.
 */
export function useMyFollows(userId: number | null, size: number) {
  return useInfiniteQuery({
    queryKey: [...getListFollowedAuthorsQueryKey(), userId, size],
    queryFn: ({ pageParam, signal }) =>
      listFollowedAuthors({ page: pageParam, size }, ANALYTICS_REQUEST, signal),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.last ? undefined : last.page + 1),
    enabled: userId !== null,
    staleTime: 0,
    retry: false,
  });
}
