import type { InfiniteData } from '@tanstack/react-query';
import type { PagedResponse } from '@/shared/api/client/pagination.dto';
import type { UserSummaryDto } from '@/shared/api/generated/models/userSummaryDto.dto';

/**
 * The list of followed authors, loaded page by page, without one author. Every page's total goes
 * down by the one author that was removed, so the count of the list stays true. The same object
 * comes back when the author is not in the list.
 */
export function removeFollowed(
  data: InfiniteData<PagedResponse<UserSummaryDto>>,
  username: string
): InfiniteData<PagedResponse<UserSummaryDto>>;
export function removeFollowed(
  data: InfiniteData<PagedResponse<UserSummaryDto>> | undefined,
  username: string
): InfiniteData<PagedResponse<UserSummaryDto>> | undefined;
export function removeFollowed(
  data: InfiniteData<PagedResponse<UserSummaryDto>> | undefined,
  username: string
) {
  if (!data) return data;
  const removed = data.pages.reduce(
    (count, page) => count + page.content.filter((entry) => entry.username === username).length,
    0
  );
  if (removed === 0) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      content: page.content.filter((entry) => entry.username !== username),
      totalElements: Math.max(0, page.totalElements - removed),
    })),
  };
}
