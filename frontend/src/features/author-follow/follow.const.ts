/**
 * Words of following authors (PWDRZ-228, Figma "Author following"). Follow / Following is for people;
 * Watch / Watching / Muted is for discussions. Server texts are never shown.
 */
export const FOLLOW_LABEL = 'Follow';
export const FOLLOWING_LABEL = 'Following';
export const UNFOLLOW_LABEL = 'Unfollow';
export const RETRY_LABEL = 'Retry';
export const UNDO_LABEL = 'Undo';

/** The names of the buttons. The visible word starts each name (WCAG 2.5.3). */
export const followName = (username: string) => `Follow ${username}`;
export const followingName = (username: string) => `Following ${username}, press to unfollow`;
export const unfollowName = (username: string) => `Unfollow ${username}`;

export const FOLLOW_LOADING_LABEL = 'Loading the follow button';
export const GUEST_PROMPT_TITLE = 'Sign in to follow authors';
export const GUEST_PROMPT_LINK = 'Sign in';
export const SIGN_IN_AGAIN_LABEL = 'Sign in again';
export const SESSION_EXPIRED = 'Your session has ended. Sign in again to continue.';
export const STATE_LOAD_ERROR = 'Could not load the follow state.';

export const followedStatus = (username: string) => `You now follow ${username}.`;
export const unfollowedStatus = (username: string) => `You stopped following ${username}.`;
export const followError = (username: string) => `Could not follow ${username}. Try again.`;
export const unfollowError = (username: string) => `Could not unfollow ${username}. Try again.`;
export const authorGone = (username: string) => `${username} is not available.`;

/** The list on the own profile. */
export const FOLLOWING_TITLE = 'Authors you follow';
export const FOLLOWING_NOTE = 'Following an author does not change your discussion notifications.';
export const FOLLOWING_EMPTY = 'You are not following anyone yet. Find authors in the forum.';
export const FOLLOWING_BROWSE = { to: '/forum', label: 'Browse the forum' } as const;
export const FOLLOWING_LOADING_LABEL = 'Loading authors you follow';
export const FOLLOWING_LOAD_ERROR = 'Could not load authors. Try again.';
export const LOAD_MORE_LABEL = 'Load more';
export const LOADING_MORE_LABEL = 'Loading…';
export const stoppedFollowing = (username: string) => `Stopped following ${username}`;

/** How long the way back (Undo) is offered after an unfollow. */
export const UNDO_MS = 5000;
