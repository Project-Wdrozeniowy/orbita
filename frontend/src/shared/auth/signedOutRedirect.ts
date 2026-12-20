/** Where the sign-in guard sends a user whose session just ended, when it is not `/login`. */
export interface SignedOutRedirect {
  path: string;
  state?: unknown;
}

let target: SignedOutRedirect | null = null;

/**
 * Set by a flow that ends the session on purpose and has a page of its own to show afterwards (an
 * account deletion request). The session can end in this tab before that flow's own navigation has
 * finished, and the guard would then send the user to /login and replace the page. The owner of
 * the flow clears it when it is done.
 */
export function setSignedOutRedirect(next: SignedOutRedirect | null): void {
  target = next;
}

export function getSignedOutRedirect(): SignedOutRedirect | null {
  return target;
}
