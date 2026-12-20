import { Link } from 'react-router';
import {
  BACK_TO_FORUM_LABEL,
  POST_AUTHOR_GONE_TEXT,
  POST_AUTHOR_GONE_TITLE,
} from '@/pages/post/config/post.const';
import { CommentSection } from '@/features/post-comments/CommentSection';

interface PostAuthorGoneProps {
  slug: string;
}

/**
 * The neutral page of a post whose author's account is being or was deleted: no title, text,
 * author or counts, only the replies of other people, which stay readable and closed to new ones.
 */
export default function PostAuthorGone({ slug }: PostAuthorGoneProps) {
  return (
    <div className="flex flex-col gap-6" data-scroll-column>
      <div className="bg-surface rounded-xl p-8 flex flex-col items-center gap-3 text-center border border-line">
        <h1 className="text-fg font-bold text-2xl">{POST_AUTHOR_GONE_TITLE}</h1>
        <p className="text-fg-muted text-sm">{POST_AUTHOR_GONE_TEXT}</p>
        <Link
          to="/forum"
          className="text-accent hover:text-accent-hover text-sm font-semibold focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {BACK_TO_FORUM_LABEL}
        </Link>
      </div>
      <div id="comments">
        <CommentSection slug={slug} postId={null} readOnly />
      </div>
    </div>
  );
}
