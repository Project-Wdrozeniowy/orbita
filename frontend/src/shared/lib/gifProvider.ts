/**
 * The GIF provider, GIPHY (PWDRZ-232). Its developer documentation sets the shape of this code:
 * - Search and Trending are made from the client side and are not proxied: the page asks
 *   `api.giphy.com` itself (the gateway only says whether the picker is on and gives the page its key);
 * - nothing of its answers or media is cached or stored, and the addresses it returns are used as
 *   they were given. A text therefore keeps only a reference, the GIF's id, and the GIF is looked up
 *   again whenever the text is shown;
 * - "Powered By GIPHY" is shown wherever the API is used (`attribution`, in the picker).
 */

/** One GIF in the picker's grid. Addresses are as GIPHY gave them and live only while the grid does. */
export interface GifResult {
  id: string;
  title: string;
  /** A still image for the grid, so the grid does not move. */
  stillUrl: string;
  /** The animated image of the preview. */
  previewUrl: string;
}

/** A GIF found again by its id, to be shown in a text. */
export interface PublishedGif {
  id: string;
  title: string;
  animatedUrl: string;
  stillUrl: string;
}

export interface GifProvider {
  name: string;
  /** What the provider asks to be shown wherever its results are (placement: the picker's footer). */
  attribution: string;
  /** `query` empty means the provider's trending list. */
  search(query: string, signal: AbortSignal): Promise<GifResult[]>;
  /**
   * The GIF with this id, or `null` when the provider no longer has it. Ids asked for in the same
   * moment go out as one request. Nothing is kept: asking again asks the provider again.
   */
  lookup(id: string, signal: AbortSignal): Promise<PublishedGif | null>;
}

/** `unavailable`: the provider refuses (key, quota); retrying now does not help. */
export type GifFailureKind = 'failed' | 'unavailable';

export class GifProviderError extends Error {
  readonly kind: GifFailureKind;

  constructor(kind: GifFailureKind) {
    super(kind);
    this.kind = kind;
  }
}

export const GIPHY_API = 'https://api.giphy.com/v1/gifs';
/** GIPHY accepts at most 50 characters of a query. */
const QUERY_MAX_LENGTH = 50;
const RESULT_LIMIT = 18;
/** How many ids go into one lookup request. */
const LOOKUP_BATCH = 50;

/** Only an https address on the provider's own media hosts is ever loaded. */
const GIPHY_MEDIA_HOST = /^(media\d*|i)\.giphy\.com$/;

export function isPermittedGifUrl(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s()<>"]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && GIPHY_MEDIA_HOST.test(url.hostname);
  } catch {
    return false;
  }
}

/** The GIF's page on giphy.com: what a text keeps of it. Not a media address and not a file. */
export function giphyPermalink(id: string): string {
  return `https://giphy.com/gifs/${id}`;
}

/** `giphy.com/gifs/<id>` or `giphy.com/gifs/<slug>-<id>`: the id of the GIF, or null. */
const PERMALINK = /^https:\/\/giphy\.com\/gifs\/(?:[A-Za-z0-9_]+-)*([A-Za-z0-9]+)\/?$/;

export function giphyIdOf(url: string): string | null {
  return PERMALINK.exec(url)?.[1] ?? null;
}

/** `![description](page of the GIF)`: the whole text of a GIF. Brackets in the description would end it. */
export function gifMarkdown(description: string, id: string): string {
  const alt = description
    .replace(/[\\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `![${alt}](${giphyPermalink(id)})`;
}

interface ProviderImage {
  url?: unknown;
}
interface ProviderItem {
  id?: unknown;
  title?: unknown;
  rating?: unknown;
  images?: Record<string, ProviderImage | undefined>;
}

const firstPermitted = (...candidates: (ProviderImage | undefined)[]) =>
  candidates.map((image) => image?.url).find(isPermittedGifUrl);

const titleOf = (item: ProviderItem) => (typeof item.title === 'string' ? item.title.trim() : '');

/** A search result with every address checked, or null: one bad item never spoils the list. */
function toResult(item: unknown): GifResult | null {
  if (typeof item !== 'object' || item === null) return null;
  const { id, images = {} } = item as ProviderItem;
  const stillUrl = firstPermitted(images.fixed_width_still);
  const previewUrl = firstPermitted(images.fixed_width, images.downsized, images.original);
  if (typeof id !== 'string' || !stillUrl || !previewUrl) return null;
  return { id, title: titleOf(item as ProviderItem), stillUrl, previewUrl };
}

function toPublished(item: unknown): PublishedGif | null {
  if (typeof item !== 'object' || item === null) return null;
  const { id, rating, images = {} } = item as ProviderItem;
  // The picker asks for a family rating only; a reference written by hand is held to the same one.
  if (typeof rating === 'string' && rating.toLowerCase() !== 'g') return null;
  const animatedUrl = firstPermitted(images.downsized, images.original, images.fixed_width);
  const stillUrl = firstPermitted(images.original_still, images.fixed_width_still);
  if (typeof id !== 'string' || !animatedUrl || !stillUrl) return null;
  return { id, title: titleOf(item as ProviderItem), animatedUrl, stillUrl };
}

/** What the provider answered, or why it could not: a refusal is `unavailable`, the rest `failed`. */
async function request(url: string, signal?: AbortSignal): Promise<unknown[]> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      // No cookies and no referrer go to GIPHY, and no identifier of the reader.
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new GifProviderError('failed');
  }
  // A refused key, or a used-up quota: retrying now does not help.
  if ([401, 403, 429].includes(response.status)) throw new GifProviderError('unavailable');
  if (!response.ok) throw new GifProviderError('failed');
  const body: unknown = await response.json().catch(() => null);
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) throw new GifProviderError('failed');
  return data;
}

interface Waiter {
  resolve: (gif: PublishedGif | null) => void;
  reject: (error: unknown) => void;
}

const aborted = () => new DOMException('The lookup was cancelled.', 'AbortError');

/**
 * Lookups of the same moment become one request. Nothing is kept afterwards: every text that is shown
 * asks again, as GIPHY's rules for its media require.
 */
function createLookup(apiKey: string) {
  const waiting = new Map<string, Waiter[]>();
  let scheduled = false;

  function flush() {
    scheduled = false;
    const ids = [...waiting.entries()].filter(([, list]) => list.length > 0).map(([id]) => id);
    const taken = new Map(waiting);
    waiting.clear();
    for (let start = 0; start < ids.length; start += LOOKUP_BATCH) {
      const chunk = ids.slice(start, start + LOOKUP_BATCH);
      // The waiters of this batch, kept for its answer: a later lookup of the same id starts a new batch.
      const own = new Map(chunk.map((id) => [id, taken.get(id) ?? []]));
      void answer(chunk, own);
    }
  }

  async function answer(chunk: string[], own: Map<string, Waiter[]>) {
    const params = new URLSearchParams({ api_key: apiKey, ids: chunk.join(',') });
    try {
      const found = new Map<string, PublishedGif>();
      for (const item of await request(`${GIPHY_API}?${params.toString()}`)) {
        const gif = toPublished(item);
        if (gif) found.set(gif.id, gif);
      }
      for (const id of chunk)
        for (const waiter of own.get(id) ?? []) waiter.resolve(found.get(id) ?? null);
    } catch (error) {
      for (const id of chunk) for (const waiter of own.get(id) ?? []) waiter.reject(error);
    }
  }

  return function lookup(id: string, signal: AbortSignal): Promise<PublishedGif | null> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(aborted());
        return;
      }
      const onAbort = () => {
        const current = waiting.get(id);
        if (current) {
          const index = current.indexOf(waiter);
          if (index >= 0) current.splice(index, 1);
        }
        reject(aborted());
      };
      // Settled one way or the other, the listener is no longer wanted on a signal that may live on.
      const waiter: Waiter = {
        resolve: (gif) => {
          signal.removeEventListener('abort', onAbort);
          resolve(gif);
        },
        reject: (error) => {
          signal.removeEventListener('abort', onAbort);
          reject(error);
        },
      };
      const list = waiting.get(id) ?? [];
      list.push(waiter);
      waiting.set(id, list);
      signal.addEventListener('abort', onAbort, { once: true });
      if (!scheduled) {
        scheduled = true;
        setTimeout(flush, 0);
      }
    });
  };
}

/** The picker's and the texts' provider: GIPHY, asked from the page with the key the gateway handed out. */
export function createGiphyProvider(apiKey: string): GifProvider {
  return {
    name: 'giphy',
    attribution: 'Powered by GIPHY',
    async search(query, signal) {
      const text = query.trim().slice(0, QUERY_MAX_LENGTH);
      const params = new URLSearchParams({
        api_key: apiKey,
        limit: String(RESULT_LIMIT),
        // A family rating only: nothing else is asked for.
        rating: 'g',
        lang: 'en',
      });
      if (text) params.set('q', text);
      const data = await request(
        `${GIPHY_API}/${text ? 'search' : 'trending'}?${params.toString()}`,
        signal
      );
      return data.map(toResult).filter((item): item is GifResult => item !== null);
    },
    lookup: createLookup(apiKey),
  };
}
