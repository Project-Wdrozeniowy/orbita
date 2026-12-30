import { PASSWORD_LENGTH_ERRORS } from '@/shared/constants/password.const';
import { registerSchema } from '../register.schema';

// Local form safeguards. The email, password and display name limits mirror the API;
// the username character rule and the password letter/number rule are UI-only.
// Interests are not part of the form (PWDRZ-154: unavailable until the backend has a contract).
const valid = {
  username: 'alice',
  email: 'alice@example.com',
  password: 'Password123',
  confirmPassword: 'Password123',
  displayName: 'Alice',
  terms: true,
};

it('rejects a password confirmation mismatch at the confirmation field', () => {
  const result = registerSchema.safeParse({ ...valid, confirmPassword: 'Different123' });
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: ['confirmPassword'] })])
    );
  }
});

it('requires the local terms acknowledgement before submission, and names both documents', () => {
  const result = registerSchema.safeParse({ ...valid, terms: false });
  expect(result.success).toBe(false);
  expect(result.error?.issues[0].message).toBe(
    'You must agree to the Terms of Service and Privacy Policy'
  );
});

it('rejects an invalid email before submission', () => {
  expect(registerSchema.safeParse({ ...valid, email: 'invalid' }).success).toBe(false);
});

describe('display name', () => {
  it('is optional, as in the API', () => {
    expect(registerSchema.safeParse({ ...valid, displayName: '' }).success).toBe(true);
  });

  it('is trimmed, so a blank value becomes empty', () => {
    const result = registerSchema.safeParse({ ...valid, displayName: '   ' });
    expect(result.success && result.data.displayName).toBe('');
  });

  it('allows up to 100 characters and no more', () => {
    expect(registerSchema.safeParse({ ...valid, displayName: 'a'.repeat(100) }).success).toBe(true);
    expect(registerSchema.safeParse({ ...valid, displayName: 'a'.repeat(101) }).success).toBe(
      false
    );
  });
});

describe('limits of the API', () => {
  it.each(['a1' + 'b'.repeat(70), 'a1' + 'ż'.repeat(35)])(
    'accepts a password of exactly 72 bytes',
    (password) => {
      expect(
        registerSchema.safeParse({ ...valid, password, confirmPassword: password }).success
      ).toBe(true);
    }
  );

  it.each(['a1' + 'b'.repeat(71), 'a1' + 'ż'.repeat(36)])(
    'rejects a password over 72 bytes with one message about the limit',
    (password) => {
      const result = registerSchema.safeParse({ ...valid, password, confirmPassword: password });
      expect(result.error?.issues.map(({ path, message }) => [path, message])).toEqual([
        [['password'], PASSWORD_LENGTH_ERRORS.tooLong],
      ]);
    }
  );

  it('rejects an email over 100 characters', () => {
    expect(
      registerSchema.safeParse({ ...valid, email: `${'a'.repeat(95)}@example.com` }).success
    ).toBe(false);
  });
});
