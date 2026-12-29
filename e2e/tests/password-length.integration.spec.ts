import { apiSignIn, csrfHeaders, expect, gatewayURL, test } from '../support/fixtures.js';

// The server cannot hash more than 72 bytes, and a letter such as ż takes two (PWDRZ-246).
const LONGEST = ['a1' + 'b'.repeat(70), 'a1' + 'ż'.repeat(35)];
const TOO_LONG = ['a1' + 'b'.repeat(71), 'a1' + 'ż'.repeat(36), 'a1' + 'b'.repeat(126)];
const api = `${gatewayURL}/api`;

test('registration accepts passwords up to 72 bytes and names the field of a longer one', async ({
  request,
  identity,
}) => {
  for (const password of TOO_LONG) {
    const response = await request.post(`${api}/auth/register`, {
      headers: await csrfHeaders(request),
      data: { ...identity, password },
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).errors).toEqual({
      password: expect.stringContaining('72 bytes'),
    });
  }
  // The rejected requests took neither the username nor the email.
  const created = await request.post(`${api}/auth/register`, {
    headers: await csrfHeaders(request),
    data: { ...identity, password: LONGEST[1] },
  });
  expect(created.status()).toBe(201);
});

test('password change follows the same limit and a rejected one keeps the session and the password', async ({
  request,
  account,
}) => {
  const change = async (newPassword: string) =>
    request.post(`${api}/users/me/password`, {
      headers: await csrfHeaders(request),
      data: { currentPassword: account.password, newPassword },
    });

  await apiSignIn(request, account);
  for (const password of TOO_LONG) {
    const response = await change(password);
    expect(response.status()).toBe(400);
    expect((await response.json()).errors).toEqual({
      newPassword: expect.stringContaining('72 bytes'),
    });
  }
  expect((await request.get(`${api}/users/me`)).status()).toBe(200);

  // The current password still works, and a change to the longest one ends the session.
  expect((await change(LONGEST[0])).status()).toBe(204);
  expect((await request.get(`${api}/users/me`)).status()).toBe(401);
  await apiSignIn(request, { ...account, password: LONGEST[0] });
});
