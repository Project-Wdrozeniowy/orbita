/** Authors the member follows are asked for a page at a time. */
export const FOLLOWS_PAGE_SIZE = 20;

/** Pending change of one author's follow: a second one for the same author waits for none. */
export const followMutationKey = (username: string) => ['follow', username] as const;
