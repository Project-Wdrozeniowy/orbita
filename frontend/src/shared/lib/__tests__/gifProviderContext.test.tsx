import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GifProviderContext,
  resetGifAvailability,
  useGifIntegration,
  useGifProvider,
} from '@/shared/lib/gifProviderContext';

beforeEach(() => resetGifAvailability());
afterEach(() => vi.unstubAllGlobals());

function gateway(answer: Partial<Response> | Error) {
  const fetchMock = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const enabled = { ok: true, status: 200, json: async () => ({ enabled: true, apiKey: 'a-key' }) };

describe('whether the gateway has a GIF provider key', () => {
  it('offers the provider when the gateway says it is enabled and gives the key, asking once', async () => {
    const fetchMock = gateway(enabled);

    const first = renderHook(() => useGifProvider());
    expect(first.result.current).toBeNull();
    await waitFor(() => expect(first.result.current?.name).toBe('giphy'));
    const second = renderHook(() => useGifProvider());

    expect(second.result.current?.name).toBe('giphy');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/gifs/config', { credentials: 'omit' });
  });

  it('is "loading" while it asks, "on" when the answer is yes, and keeps the provider that was built', async () => {
    gateway(enabled);

    const { result } = renderHook(() => useGifIntegration());
    expect(result.current.state).toBe('loading');
    await waitFor(() => expect(result.current.state).toBe('on'));
    const provider = result.current.state === 'on' ? result.current.provider : null;
    const again = renderHook(() => useGifIntegration());

    expect(again.result.current).toEqual({ state: 'on', provider });
  });

  it('remembers a clear "no" and does not ask again', async () => {
    const fetchMock = gateway({ ok: true, status: 200, json: async () => ({ enabled: false }) });

    const first = renderHook(() => useGifIntegration());
    await waitFor(() => expect(first.result.current.state).toBe('off'));
    renderHook(() => useGifProvider());

    expect(useGifProviderOf(first.result.current)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('is not "off" for a yes without a key: it is nonsense, and asked again at the next editor', async () => {
    gateway({ ok: true, status: 200, json: async () => ({ enabled: true }) });
    const first = renderHook(() => useGifProvider());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(first.result.current).toBeNull();

    const second = gateway(enabled);
    const next = renderHook(() => useGifProvider());

    await waitFor(() => expect(next.result.current?.name).toBe('giphy'));
    expect(second).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['answers with an error', { ok: false, status: 429 }],
    ['answers with nonsense', { ok: true, status: 200, json: async () => ({}) }],
    ['cannot be reached', new Error('network')],
  ])(
    'offers no button now but asks again at the next editor when the gateway %s',
    async (_, answer) => {
      gateway(answer as Partial<Response> | Error);
      const first = renderHook(() => useGifProvider());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(first.result.current).toBeNull();

      const second = gateway(enabled);
      const next = renderHook(() => useGifProvider());

      await waitFor(() => expect(next.result.current?.name).toBe('giphy'));
      expect(second).toHaveBeenCalledTimes(1);
    }
  );

  it('does not leave a text waiting for ever when the gateway cannot be asked: it is off for reading, and asked again by the next', async () => {
    gateway(new Error('network'));
    const first = renderHook(() => useGifIntegration());
    expect(first.result.current.state).toBe('loading');
    await waitFor(() => expect(first.result.current.state).toBe('off'));

    const second = gateway(enabled);
    const next = renderHook(() => useGifIntegration());

    await waitFor(() => expect(next.result.current.state).toBe('on'));
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('asks once when two components need to know at the same moment', async () => {
    const fetchMock = gateway(enabled);

    renderHook(() => useGifIntegration());
    renderHook(() => useGifIntegration());
    const third = renderHook(() => useGifIntegration());

    await waitFor(() => expect(third.result.current.state).toBe('on'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a provider given by the caller replaces the gateway’s answer, and "none" means off', () => {
    const fetchMock = gateway(enabled);
    const given = { name: 'test', attribution: '', search: vi.fn(), lookup: vi.fn() };

    const provided = renderHook(() => useGifIntegration(), {
      wrapper: ({ children }) => (
        <GifProviderContext.Provider value={given}>{children}</GifProviderContext.Provider>
      ),
    });
    const none = renderHook(() => useGifIntegration(), {
      wrapper: ({ children }) => (
        <GifProviderContext.Provider value={null}>{children}</GifProviderContext.Provider>
      ),
    });

    expect(provided.result.current).toEqual({ state: 'on', provider: given });
    expect(none.result.current).toEqual({ state: 'off' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

function useGifProviderOf(integration: ReturnType<typeof useGifIntegration>) {
  return integration.state === 'on' ? integration.provider : null;
}
