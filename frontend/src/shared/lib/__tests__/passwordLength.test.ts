import { fitsPasswordLimit } from '../passwordLength';

// The same boundaries as the backend's PasswordLengthApiTest.
describe('fitsPasswordLimit', () => {
  it.each([
    ['72 ASCII characters', 'a1' + 'b'.repeat(70)],
    ['37 characters, 72 bytes', 'a1' + 'ż'.repeat(35)],
    ['72 bytes with emoji', 'a1bc' + '😀'.repeat(17)],
  ])('accepts %s', (_name, password) => {
    expect(fitsPasswordLimit(password)).toBe(true);
  });

  it.each([
    ['73 ASCII characters', 'a1' + 'b'.repeat(71)],
    ['38 characters, 74 bytes', 'a1' + 'ż'.repeat(36)],
    ['73 bytes with emoji', 'a1bcd' + '😀'.repeat(17)],
  ])('rejects %s', (_name, password) => {
    expect(fitsPasswordLimit(password)).toBe(false);
  });
});
