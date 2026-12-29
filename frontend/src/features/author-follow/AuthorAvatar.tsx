import { useState } from 'react';
import { authorName } from '@/shared/lib/author';
import { isHttpUrl } from '@/shared/lib/url';

interface AuthorAvatarProps {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}

/** "Alex Chen" -> "AC", "Member 02" -> "M", "maya_k" -> "M": the first letter of up to two words. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((word) => Array.from(word)[0] ?? '')
    .filter((letter) => /\p{L}/u.test(letter))
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

/**
 * The 40px round avatar of a row of the Following list (Figma "Author following"): the picture when
 * there is a usable one, otherwise the initials in the accent on its own light tint. The blue is the
 * darker one the app uses on that tint (the accent itself is 4.49:1 there, below 4.5:1).
 */
export default function AuthorAvatar({ username, displayName, avatarUrl }: AuthorAvatarProps) {
  // The link that failed, not a flag: a new link gets its own chance to load.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const name = authorName({ username, displayName });
  const showImage = avatarUrl !== null && isHttpUrl(avatarUrl) && avatarUrl !== failedUrl;

  return (
    <span className="bg-accent/10 text-blue-700 dark:text-blue-300 flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-base font-semibold">
      {showImage ? (
        <img
          src={avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(avatarUrl)}
          className="size-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initialsOf(name) || name.slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  );
}
