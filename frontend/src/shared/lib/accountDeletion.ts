import { DELETION_GRACE_DAYS } from '@/shared/constants/accountDeletion.const';
import { formatDate } from '@/shared/lib/formatDate';

const DAY_MS = 24 * 60 * 60 * 1000;

const DAY_FORMAT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' });
const MOMENT_FORMAT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'short' });

/** What the sign-out after a deletion request hands to the cancellation page. */
export interface DeletionNoticeState {
  deletionDeadline: string;
}

/** The deadline a request made at `now` would get: the same moment, 14 days later. */
export function expectedDeletionDeadline(now: Date): Date {
  return new Date(now.getTime() + DELETION_GRACE_DAYS * DAY_MS);
}

/** "3 January 2027", or `null` for a value that is not a date. */
export function formatDeletionDay(value: Date | string): string | null {
  return formatDate(typeof value === 'string' ? value : value.toISOString(), DAY_FORMAT);
}

/** "3 January 2027, 10:15", or `null` for a value that is not a date. */
export function formatDeletionMoment(value: string): string | null {
  return formatDate(value, MOMENT_FORMAT);
}

/** The deadline in a navigation state, only when it is a real date; anything else is ignored. */
export function deadlineFromState(state: unknown): string | null {
  if (!state || typeof state !== 'object' || !('deletionDeadline' in state)) return null;
  const value = state.deletionDeadline;
  return typeof value === 'string' && formatDeletionMoment(value) !== null ? value : null;
}
