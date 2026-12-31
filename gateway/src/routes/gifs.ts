import express from 'express';
import type { Request, Response } from 'express';
import { sendError } from '../middleware/errorHandler';

/** The one origin the browser may ask for GIFs: the content security policy allows it, and no other. */
export const GIPHY_API_ORIGIN = 'https://api.giphy.com';

export interface GifsSettings {
  /** The provider key. Without it the feature is off. */
  apiKey?: string;
}

/**
 * The GIF picker's switch (PWDRZ-232). GIPHY's developer documentation says not to proxy requests to
 * GIPHY, and that Search and Trending must be made from the client side. So this gateway never calls
 * GIPHY and never carries a GIF: it only says whether the picker is on, and hands the browser the
 * key to use. A GIPHY key is written for the client (it is rate limited, and carries no authority
 * over anything of ours), so serving it is how a deployment turns the picker on without rebuilding.
 */
export function createGifsRouter(settings: GifsSettings): express.Router {
  const router = express.Router();
  const apiKey = settings.apiKey?.trim();

  router.get('/config', (_req: Request, res: Response) => {
    res
      .set('Cache-Control', 'no-store')
      .json(apiKey ? { enabled: true, apiKey } : { enabled: false });
  });

  // Nothing else is here: not a search, not a trending list, not a media address.
  router.use((req: Request, res: Response) => {
    sendError(res, req, 404, 'Not found');
  });

  return router;
}
