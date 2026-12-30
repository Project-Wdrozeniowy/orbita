import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import PostArticle from '@/pages/post/ui/PostArticle';
import type { PostDto } from '@/shared/api/generated/models/postDto.dto';

/** The tab names the post while it is on the page, and only then (PWDRZ-245). */

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);

const POST = {
  id: 5,
  slug: 'hello',
  title: 'Hello thread',
  content: 'Text',
  author: { id: 1, username: 'alice', displayName: 'Alice', avatarUrl: null, role: 'USER' },
  category: null,
  commentCount: 0,
  createdAt: '2026-11-18T10:00:00Z',
  updatedAt: '2026-11-18T10:00:00Z',
  lastActivityAt: '2026-11-18T10:00:00Z',
  myVote: null,
  pinned: false,
  status: 'PUBLISHED',
  subscribed: false,
  tags: [],
  viewCount: 0,
  voteScore: 0,
} as PostDto;

function renderArticle(post: PostDto) {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <PostArticle post={post} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  document.title = 'Post · Orbita';
});

it('names the tab after the post, and gives the route’s title back when the post leaves the page', () => {
  const view = renderArticle(POST);
  expect(document.title).toBe('Hello thread · Orbita');

  view.unmount();

  expect(document.title).toBe('Post · Orbita');
});

it('follows an edited title, and still gives the route’s title back', () => {
  const view = renderArticle(POST);

  view.rerender(
    <QueryClientProvider client={new QueryClient()}>
      <PostArticle post={{ ...POST, title: 'Renamed' }} />
    </QueryClientProvider>
  );
  expect(document.title).toBe('Renamed · Orbita');

  view.unmount();
  expect(document.title).toBe('Post · Orbita');
});

it('does not overwrite the title of the page the user went to', () => {
  const view = renderArticle(POST);
  // A route change: the layout names the new page before the old one is torn down.
  document.title = 'Forum · Orbita';

  view.unmount();

  expect(document.title).toBe('Forum · Orbita');
});
