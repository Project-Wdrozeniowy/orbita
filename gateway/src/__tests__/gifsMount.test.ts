import request from 'supertest';
import type express from 'express';
import { app } from '../app';

const forwarded = jest.fn();
jest.mock('../routes/proxy', () => ({
  proxyMiddleware: (
    req: express.Request,
    _res: express.Response,
    next: express.NextFunction
  ): void => {
    forwarded(req.path);
    next();
  },
}));

// PWDRZ-232: the gateway answers whether the GIF picker is on, itself and before the proxy: the
// backend knows nothing of it. Everything else under /api/gifs is a 404 of the gateway's own, and is
// not passed to the backend or to the provider either.
beforeEach(() => forwarded.mockClear());

test('the switch is answered by the gateway, as often as every editor asks, and never forwarded', async () => {
  for (let index = 0; index < 35; index++) {
    expect((await request(app).get('/api/gifs/config')).status).toBe(200);
  }
  expect(forwarded).not.toHaveBeenCalled();
});

test('there is no search to be had here: a 404 of the gateway, not forwarded', async () => {
  const response = await request(app).get('/api/gifs/search?q=a');

  expect(response.status).toBe(404);
  expect(response.body).toEqual(expect.objectContaining({ status: 404 }));
  expect(forwarded).not.toHaveBeenCalled();
});
