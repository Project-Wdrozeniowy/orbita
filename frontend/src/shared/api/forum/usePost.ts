import { useGetPost } from '@/shared/api/generated/orbita.api';
import { useStore } from '@/store';

/**
 * One post by its slug. Public: a guest may read a published post. A missing, deleted or draft
 * post (that the caller may not see) is a 404; the page shows its own message either way, so the
 * global toast must not print server text. No retry: a 404 will not go away by asking again.
 *
 * Who is asking decides the answer: the author reads a draft, a guest or another member gets a 404.
 * So the post is not asked for while the session is being read or changed (`isInitialized` is
 * false, as for the other queries that depend on the viewer), nor while it could not be verified. In that moment the client already
 * treats the user as signed out, but the server's cookie is still the previous account's until the
 * change has ended, and an answer given to it (a private draft) would be shown, and kept, as the
 * answer to a guest. The cache is cleared when the identity goes (`QueryProvider`), so the page
 * falls back to its loading state, and asks again once the session is settled, as whoever is there
 * then.
 */
export function usePost(slug: string) {
  // Not while the session is being read or changed (`isInitialized` is false for `checking`), and
  // not after a check that failed: the identity is unknown, the user is shown as a guest, and the
  // cookie may still be the author's.
  const settled = useStore((state) => state.isInitialized && state.sessionStatus !== 'error');
  return useGetPost(slug, {
    // A page left open can show a post its author has since withdrawn (the API then answers 404):
    // coming back to the tab asks again, even within the minute reads are otherwise kept fresh.
    query: { enabled: slug !== '' && settled, retry: false, refetchOnWindowFocus: 'always' },
    request: { skipErrorToast: true },
  });
}
