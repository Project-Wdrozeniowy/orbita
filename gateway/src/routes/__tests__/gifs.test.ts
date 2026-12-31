import express from 'express';
import request from 'supertest';
import { createApp } from '../../app';
import { GIPHY_API_ORIGIN, createGifsRouter } from '../gifs';

/**
 * PWDRZ-232 (rework): GIPHY's developer documentation says not to proxy requests to GIPHY and that
 * Search and Trending must come from the client side. So the gateway no longer asks GIPHY for
 * anything: it only tells the browser whether the picker is on, and gives it the key to use
 * (a GIPHY key is meant to be in the client), and its content security policy lets the browser reach
 * the provider.
 */

function app(apiKey: string | undefined): express.Express {
  const server = express();
  server.use('/api/gifs', createGifsRouter({ apiKey }));
  return server;
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('config', () => {
  test('says the picker is off while there is no key, and hands out nothing', async () => {
    const response = await request(app(undefined)).get('/api/gifs/config');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ enabled: false });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  test('says it is on with a key, and gives the browser that key to ask GIPHY with', async () => {
    const response = await request(app('a-public-client-key')).get('/api/gifs/config');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ enabled: true, apiKey: 'a-public-client-key' });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  test('never gives a blank key', async () => {
    const response = await request(app('   ')).get('/api/gifs/config');

    expect(response.body).toEqual({ enabled: false });
  });
});

describe('what the gateway does not do', () => {
  test('has no search of its own, and never calls the provider', async () => {
    const outbound = jest.spyOn(globalThis, 'fetch');

    for (const path of ['/api/gifs/search?q=cat', '/api/gifs/trending', '/api/gifs/by-id?ids=a']) {
      const response = await request(app('key')).get(path);
      expect(response.status).toBe(404);
    }

    expect(outbound).not.toHaveBeenCalled();
  });
});

describe('the content security policy', () => {
  test('lets the page ask the GIPHY API, and only that origin besides itself', async () => {
    const response = await request(createApp()).get('/health');
    const policy = response.headers['content-security-policy'];
    const connect = policy
      .split(';')
      .find((directive) => directive.trim().startsWith('connect-src'));

    expect(GIPHY_API_ORIGIN).toBe('https://api.giphy.com');
    expect(connect?.trim().split(/\s+/)).toEqual([
      'connect-src',
      "'self'",
      'https://api.giphy.com',
    ]);
  });
});
