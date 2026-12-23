import { ANALYTICS_REQUEST } from '@/shared/api/analytics/analytics.const';
import { getGetFollowStateQueryKey, useGetFollowState } from '@/shared/api/generated/orbita.api';
import { useCurrentUser } from '@/shared/api/profile/currentUser';
import { useStore } from '@/store';

/**
 * Whether the signed-in member follows one author (`GET /users/{username}/follow`, `{ following }`).
 * It needs a session and someone else's account, so nothing is asked for a guest, while the session
 * is being restored, or for the member's own page (the server answers false there anyway). The
 * answer is never kept as fresh, and the entry belongs to the viewer, so another account reads its
 * own. The screen words its own failures.
 */
export function useFollowState(username: string) {
  const isAuthenticated = useStore((state) => state.isAuthenticated);
  const isInitialized = useStore((state) => state.isInitialized);
  const viewer = useCurrentUser()?.username ?? null;

  return useGetFollowState(username, {
    query: {
      queryKey: [...getGetFollowStateQueryKey(username), { viewer }],
      enabled: username !== '' && isAuthenticated && isInitialized && viewer !== null,
      staleTime: 0,
      gcTime: 0,
      retry: false,
    },
    request: ANALYTICS_REQUEST,
  });
}
