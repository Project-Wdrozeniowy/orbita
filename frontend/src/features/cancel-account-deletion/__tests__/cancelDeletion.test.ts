import { AxiosError } from 'axios';
import { getCancelDeletionResult } from '../cancelDeletion';
import {
  CANCEL_DELETION_FAILED_MESSAGE,
  CANCEL_DELETION_INVALID_MESSAGE,
  CANCEL_DELETION_THROTTLED_MESSAGE,
} from '../cancelDeletion.const';
import { cancelDeletionSchema } from '../cancelDeletion.schema';

function httpError(status: number, data?: unknown) {
  const error = new AxiosError('failed');
  error.response = { status, data } as AxiosError['response'];
  return error;
}

describe('getCancelDeletionResult', () => {
  it('ends on 409 with nothing to cancel', () => {
    expect(getCancelDeletionResult(httpError(409))).toEqual({
      kind: 'done',
      outcome: 'nothingPending',
    });
  });

  it('ends on 410 with a final deletion', () => {
    expect(getCancelDeletionResult(httpError(410))).toEqual({ kind: 'done', outcome: 'final' });
  });

  it('keeps the form on a wrong name or password, in our words', () => {
    const result = getCancelDeletionResult(httpError(401, { detail: 'Bad credentials for bob' }));
    expect(result).toEqual({
      kind: 'retry',
      message: CANCEL_DELETION_INVALID_MESSAGE,
      wrongCredentials: true,
    });
    expect(JSON.stringify(result)).not.toContain('bob');
  });

  it('asks to wait after too many attempts', () => {
    expect(getCancelDeletionResult(httpError(429))).toEqual({
      kind: 'retry',
      message: CANCEL_DELETION_THROTTLED_MESSAGE,
      wrongCredentials: false,
    });
  });

  it.each([400, 403, 500, undefined])('says nothing changed for %s', (status) => {
    const error = status === undefined ? new Error('network') : httpError(status);
    expect(getCancelDeletionResult(error)).toEqual({
      kind: 'retry',
      message: CANCEL_DELETION_FAILED_MESSAGE,
      wrongCredentials: false,
    });
  });
});

describe('cancelDeletionSchema', () => {
  it('needs both fields and trims only the username', () => {
    expect(cancelDeletionSchema.safeParse({ username: ' ', password: 'x' }).success).toBe(false);
    expect(cancelDeletionSchema.safeParse({ username: 'a', password: '' }).success).toBe(false);
    expect(cancelDeletionSchema.parse({ username: ' a ', password: ' p ' })).toEqual({
      username: 'a',
      password: ' p ',
    });
  });
});
