import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { apiErrorStatus } from '@/shared/api/client/apiError';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import { StaleAnswerError, isStaleAnswer } from '@/shared/api/forum/useSetSubscription';
import type { FollowStateDto } from '@/shared/api/generated/models/followStateDto.dto';
import type { MyProfileDto } from '@/shared/api/generated/models/myProfileDto.dto';
import type { UserSummaryDto } from '@/shared/api/generated/models/userSummaryDto.dto';
import {
  followAuthor,
  getGetFollowStateQueryKey,
  getListFollowedAuthorsQueryKey,
  getPublicProfileQueryKey,
  unfollowAuthor,
} from '@/shared/api/generated/orbita.api';
import { followMutationKey } from '@/shared/api/profile/follow.const';
import { removeFollowed } from '@/shared/api/profile/followCache';
import { currentUserQueryKey } from '@/shared/api/profile/currentUser';
import { sessionEvents } from '@/shared/auth/sessionEvents';
import { useStore } from '@/store';

/**
 * Follows or unfollows one author (`PUT` / `DELETE /users/{username}/follow`, `204` with no body,
 * both safe to repeat). The change is the server's: the page and the list show it only after the
 * server accepted it. While a request runs the author has a pending change (`followMutationKey`),
 * and the controls must not send a second one. The screen words its own failures, so nothing is
 * toasted here.
 *
 * An answer for a session that ended, or for another account than the one that asked, is dropped
 * and rejected with `StaleAnswerError` (see `isStaleAnswer`): it never reaches the caches of whoever
 * is signed in now, and it is neither announced nor worded.
 *
 * Call `mutate(true)` to follow and `mutate(false)` to unfollow.
 */
export function useSetFollow(username: string) {
  const queryClient = useQueryClient();
  const listsKey = getListFollowedAuthorsQueryKey();
  const stateKey = getGetFollowStateQueryKey(username);
  const accountId = () => queryClient.getQueryData<MyProfileDto>(currentUserQueryKey)?.id;

  return useMutation({
    mutationKey: followMutationKey(username),
    // Offline, the request still goes out and fails, so the user gets the message. Paused until the
    // network came back, the change would be sent later with no sign of it.
    networkMode: 'always',
    mutationFn: async (follow: boolean): Promise<boolean> => {
      const config = { skipErrorToast: true };
      if (follow) await followAuthor(username, config);
      else await unfollowAuthor(username, config);
      return follow;
    },
    onMutate: () => ({ generation: sessionEvents.current(), accountId: accountId() }),
    onSuccess: (follow, _variables, context) => {
      if (
        context?.generation !== sessionEvents.current() ||
        !useStore.getState().isAuthenticated ||
        (context.accountId !== undefined && context.accountId !== accountId())
      ) {
        throw new StaleAnswerError();
      }
      // The answer has no body: this is what the server now holds, shown at once, and read again.
      queryClient.setQueriesData<FollowStateDto>({ queryKey: stateKey }, (state) =>
        state ? { following: follow } : state
      );
      void queryClient.invalidateQueries({ queryKey: stateKey, refetchType: 'active' });
      if (!follow) {
        // The row goes at once, with the count of the list, instead of waiting for a reload.
        queryClient.setQueriesData<InfiniteData<PagedResponse<UserSummaryDto>>>(
          { queryKey: listsKey },
          (data) => removeFollowed(data, username)
        );
      }
      // A list on screen is read again; the others are marked old and read when they are opened.
      void queryClient.invalidateQueries({ queryKey: listsKey, refetchType: 'active' });
    },
    onError: (error) => {
      if (isStaleAnswer(error)) return;
      // The author is gone or hidden: show the real state.
      if (apiErrorStatus(error) === 404) {
        void queryClient.invalidateQueries({
          queryKey: getPublicProfileQueryKey(username),
          refetchType: 'active',
        });
        void queryClient.invalidateQueries({ queryKey: stateKey, refetchType: 'active' });
        void queryClient.invalidateQueries({ queryKey: listsKey, refetchType: 'active' });
      }
    },
  });
}
