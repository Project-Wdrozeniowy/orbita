import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GIPHY_API,
  GifProviderError,
  createGiphyProvider,
  giphyIdOf,
  giphyPermalink,
  gifMarkdown,
  isPermittedGifUrl,
} from '@/shared/lib/gifProvider';

/**
 * PWDRZ-232 (rework). GIPHY's developer documentation: Search and Trending are made from the client
 * side, requests are not proxied, nothing is stored or cached of its media, and the URLs it returns
 * are not stripped or changed. So the page asks `api.giphy.com` itself, and what a text keeps is a
 * reference (the GIF's id), resolved again when the text is shown.
 */

const KEY = 'a-client-key';
/** The shape of GIPHY's answer, with the query parameters its media addresses carry. */
const media = (host: string, path: string) =>
  `https://${host}.giphy.com/media/${path}?cid=${KEY}&ep=v1_gifs_search&rid=giphy.gif&ct=g`;
const ITEM = {
  type: 'gif',
  id: 'abc123',
  rating: 'g',
  title: ' Orbit loop GIF ',
  images: {
    original: { url: media('media2', 'abc123/giphy.gif') },
    original_still: { url: media('media2', 'abc123/giphy_s.gif') },
    downsized: { url: media('media2', 'abc123/giphy-downsized.gif') },
    fixed_width: { url: media('media2', 'abc123/200w.gif') },
    fixed_width_still: { url: media('media2', 'abc123/200w_s.gif') },
  },
};
const answer = (data: unknown[], status = 200) => ({
  ok: status < 400,
  status,
  json: async () => ({ data, pagination: { count: data.length }, meta: { status, msg: 'OK' } }),
});

function stub(response: unknown | Error) {
  const fetchMock = vi.fn(async (..._args: unknown[]) => {
    if (response instanceof Error || response instanceof DOMException) throw response;
    return response as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const requested = (fetchMock: ReturnType<typeof stub>, call = 0) =>
  new URL(String(fetchMock.mock.calls[call][0]));

afterEach(() => vi.unstubAllGlobals());

describe('the reference a text keeps', () => {
  it('is the GIF’s page on giphy.com, by id: no media address, no file', () => {
    expect(giphyPermalink('abc123')).toBe('https://giphy.com/gifs/abc123');
    expect(gifMarkdown('a [b]\nc', 'abc123')).toBe('![a b c](https://giphy.com/gifs/abc123)');
    // A backslash would escape the closing bracket and break the image.
    expect(gifMarkdown('cat\\', 'abc123')).toBe('![cat](https://giphy.com/gifs/abc123)');
  });

  it.each([
    ['https://giphy.com/gifs/abc123', 'abc123'],
    ['https://giphy.com/gifs/abc123/', 'abc123'],
    ['https://giphy.com/gifs/orbit-loop-abc123', 'abc123'],
    ['https://giphy.com/gifs/the-big-orbit-loop-XyZ0987654321', 'XyZ0987654321'],
  ])('reads the id of %s', (url, id) => expect(giphyIdOf(url)).toBe(id));

  it.each([
    'http://giphy.com/gifs/abc123',
    'https://www.giphy.com/gifs/abc123',
    'https://giphy.com.evil.example/gifs/abc123',
    'https://evil.example/giphy.com/gifs/abc123',
    'https://giphy.com/stickers/abc123',
    'https://giphy.com/gifs/',
    'https://giphy.com/gifs/abc123?x=1',
    'https://giphy.com/gifs/abc/123',
    'https://giphy.com/gifs/abc 123',
    'https://media.giphy.com/media/abc123/giphy.gif',
    'javascript:alert(1)',
    'not a url',
    '',
  ])('does not take %j for a reference', (url) => expect(giphyIdOf(url)).toBeNull());
});

describe('addresses that GIPHY serves media from', () => {
  it.each([
    'https://media.giphy.com/media/a/giphy.gif',
    'https://media4.giphy.com/media/a/giphy.gif?cid=x&rid=y',
    'https://i.giphy.com/a.gif',
  ])('allows %s', (url) => expect(isPermittedGifUrl(url)).toBe(true));

  it.each([
    'http://media.giphy.com/a.gif',
    'https://evil.example/a.gif',
    'https://media.giphy.com.evil.example/a.gif',
    'https://giphy.com/gifs/a',
    'https://media.giphy.com/a b.gif',
    'https://media.giphy.com/a).gif',
    'javascript:alert(1)',
    '',
    42,
    null,
  ])('refuses %j', (url) => expect(isPermittedGifUrl(url)).toBe(false));
});

describe('searching GIPHY from the page', () => {
  it('asks api.giphy.com directly: the typed words, a family rating, and nothing that identifies the reader', async () => {
    const fetchMock = stub(answer([ITEM]));

    await createGiphyProvider(KEY).search('  orbit  ', new AbortController().signal);

    const url = requested(fetchMock);
    expect(`${url.origin}${url.pathname}`).toBe(`${GIPHY_API}/search`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      api_key: KEY,
      q: 'orbit',
      limit: '18',
      rating: 'g',
      lang: 'en',
    });
    // No cookies and no referrer go with it.
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  });

  it('asks for the trending list when nothing is typed', async () => {
    const fetchMock = stub(answer([ITEM]));

    await createGiphyProvider(KEY).search('   ', new AbortController().signal);

    expect(requested(fetchMock).pathname).toBe('/v1/gifs/trending');
    expect(requested(fetchMock).searchParams.has('q')).toBe(false);
  });

  it('sends at most the 50 characters GIPHY accepts', async () => {
    const fetchMock = stub(answer([]));

    await createGiphyProvider(KEY).search('x'.repeat(80), new AbortController().signal);

    expect(requested(fetchMock).searchParams.get('q')).toBe('x'.repeat(50));
  });

  it('shows what it was given: the still and the preview, their addresses exactly as GIPHY gave them', async () => {
    stub(answer([ITEM]));

    const [first] = await createGiphyProvider(KEY).search('orbit', new AbortController().signal);

    expect(first).toEqual({
      id: 'abc123',
      title: 'Orbit loop GIF',
      stillUrl: ITEM.images.fixed_width_still.url,
      previewUrl: ITEM.images.fixed_width.url,
    });
  });

  it('drops one result with an address it must not load, and keeps the others', async () => {
    const bad = {
      ...ITEM,
      id: 'bad',
      images: { ...ITEM.images, fixed_width_still: { url: 'https://evil.example/a.gif' } },
    };
    stub(answer([bad, ITEM, { id: 7 }, null]));

    const results = await createGiphyProvider(KEY).search('orbit', new AbortController().signal);

    expect(results.map((result) => result.id)).toEqual(['abc123']);
  });

  it.each([
    [401, 'unavailable'],
    [403, 'unavailable'],
    [429, 'unavailable'],
    [500, 'failed'],
    [503, 'failed'],
  ])('says %s is %s', async (status, kind) => {
    stub(answer([], status));

    await expect(
      createGiphyProvider(KEY).search('x', new AbortController().signal)
    ).rejects.toMatchObject({ kind });
  });

  it('says it failed when the network does, or the answer is not a list', async () => {
    stub(new TypeError('network'));
    await expect(
      createGiphyProvider(KEY).search('x', new AbortController().signal)
    ).rejects.toBeInstanceOf(GifProviderError);

    stub({ ok: true, status: 200, json: async () => ({ data: 'nope' }) });
    await expect(
      createGiphyProvider(KEY).search('x', new AbortController().signal)
    ).rejects.toMatchObject({
      kind: 'failed',
    });
  });

  it('lets a cancelled search stay cancelled', async () => {
    const controller = new AbortController();
    stub(new DOMException('aborted', 'AbortError'));
    controller.abort();

    await expect(createGiphyProvider(KEY).search('x', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('finding the GIFs a text refers to', () => {
  const signal = () => new AbortController().signal;

  it('asks for every id wanted in the same moment in one request, by id', async () => {
    const fetchMock = stub(answer([ITEM, { ...ITEM, id: 'second' }]));
    const provider = createGiphyProvider(KEY);

    const [first, second, other] = await Promise.all([
      provider.lookup('abc123', signal()),
      provider.lookup('second', signal()),
      provider.lookup('abc123', signal()),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = requested(fetchMock);
    expect(`${url.origin}${url.pathname}`).toBe(GIPHY_API);
    expect(url.searchParams.get('ids')).toBe('abc123,second');
    expect(url.searchParams.get('api_key')).toBe(KEY);
    expect(first).toEqual(other);
    expect(second?.id).toBe('second');
  });

  it('gives the animated and the still address, as GIPHY gave them, and the description', async () => {
    stub(answer([ITEM]));

    const found = await createGiphyProvider(KEY).lookup('abc123', signal());

    expect(found).toEqual({
      id: 'abc123',
      title: 'Orbit loop GIF',
      animatedUrl: ITEM.images.downsized.url,
      stillUrl: ITEM.images.original_still.url,
    });
  });

  it('says a GIF that GIPHY no longer has is gone, without failing the others', async () => {
    stub(answer([ITEM]));
    const provider = createGiphyProvider(KEY);

    const [here, gone] = await Promise.all([
      provider.lookup('abc123', signal()),
      provider.lookup('removed', signal()),
    ]);

    expect(here?.id).toBe('abc123');
    expect(gone).toBeNull();
  });

  it('treats a GIF above the family rating as gone, so a hand-written reference cannot get round the picker', async () => {
    stub(
      answer([
        ITEM,
        { ...ITEM, id: 'adult', rating: 'r' },
        { ...ITEM, id: 'teen', rating: 'pg-13' },
      ])
    );
    const provider = createGiphyProvider(KEY);

    const found = await Promise.all(
      ['abc123', 'adult', 'teen'].map((id) => provider.lookup(id, signal()))
    );

    expect(found.map((gif) => gif?.id ?? null)).toEqual(['abc123', null, null]);
  });

  it('asks again later for a GIF it was asked about before: nothing of GIPHY’s answer is kept', async () => {
    const fetchMock = stub(answer([ITEM]));
    const provider = createGiphyProvider(KEY);

    await provider.lookup('abc123', signal());
    await provider.lookup('abc123', signal());

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('splits a long list into requests of a size GIPHY takes', async () => {
    const fetchMock = stub(answer([]));
    const provider = createGiphyProvider(KEY);
    const ids = Array.from({ length: 120 }, (_, index) => `id${index}`);

    await Promise.all(ids.map((id) => provider.lookup(id, signal())));

    expect(fetchMock.mock.calls.length).toBe(3);
    expect(requested(fetchMock, 0).searchParams.get('ids')!.split(',')).toHaveLength(50);
  });

  it('lets go of its listener on the signal once the answer has come', async () => {
    stub(answer([ITEM]));
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, 'removeEventListener');

    await createGiphyProvider(KEY).lookup('abc123', controller.signal);

    expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  it('asks nothing for a reader who has already gone', async () => {
    const fetchMock = stub(answer([ITEM]));
    const controller = new AbortController();
    const pending = createGiphyProvider(KEY).lookup('abc123', controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [429, 'unavailable'],
    [403, 'unavailable'],
    [500, 'failed'],
  ])('says a %s is %s, for everyone who was waiting for that request', async (status, kind) => {
    stub(answer([], status));
    const provider = createGiphyProvider(KEY);

    const results = await Promise.allSettled([
      provider.lookup('a', signal()),
      provider.lookup('b', signal()),
    ]);

    for (const result of results) {
      expect(result).toMatchObject({ status: 'rejected', reason: { kind } });
    }
  });
});
