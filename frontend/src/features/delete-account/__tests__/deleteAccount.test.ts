import { AxiosError } from 'axios';
import { getDeleteAccountError } from '../deleteAccount';
import {
  DELETE_ACCOUNT_FAILED_MESSAGE,
  DELETE_ACCOUNT_FIELD_ERRORS,
  deleteAccountCancelText,
  deleteAccountDateText,
} from '../deleteAccount.const';
import { deleteAccountSchema } from '../deleteAccount.schema';

function httpError(status: number, data?: unknown) {
  const error = new AxiosError('failed');
  error.response = { status, data } as AxiosError['response'];
  return error;
}

describe('getDeleteAccountError', () => {
  it('reads a 400 as a wrong password, in our words', () => {
    const result = getDeleteAccountError(httpError(400, { detail: 'Wrong current password' }));
    expect(result).toEqual({ password: DELETE_ACCOUNT_FIELD_ERRORS.incorrect });
    expect(JSON.stringify(result)).not.toContain('Wrong current');
  });

  it.each([403, 500, 503, undefined])('says nothing changed for %s', (status) => {
    const error = status === undefined ? new Error('network') : httpError(status);
    expect(getDeleteAccountError(error)).toEqual({ form: DELETE_ACCOUNT_FAILED_MESSAGE });
  });
});

describe('texts', () => {
  it('name the date when there is one, and the number of days when there is not', () => {
    expect(deleteAccountDateText('3 January 2027')).toContain('3 January 2027');
    expect(deleteAccountDateText(null)).toContain('14 days');
    expect(deleteAccountCancelText('3 January 2027')).toContain('before 3 January 2027');
    expect(deleteAccountCancelText(null)).toContain('within 14 days');
  });
});

describe('deleteAccountSchema', () => {
  it('needs a password and keeps spaces', () => {
    expect(deleteAccountSchema.safeParse({ currentPassword: '' }).success).toBe(false);
    expect(deleteAccountSchema.parse({ currentPassword: ' a ' }).currentPassword).toBe(' a ');
  });
});
