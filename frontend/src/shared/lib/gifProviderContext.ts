import { createContext, useContext, useSyncExternalStore } from 'react';
import { createGiphyProvider } from '@/shared/lib/gifProvider';
import type { GifProvider } from '@/shared/lib/gifProvider';

/** What the gateway says about the GIF picker: whether it is on, and the key to ask the provider with. */
export const GIF_CONFIG_PATH = '/api/gifs/config';

/**
 * Whether the gateway has a GIF provider key, asked once per page load and only when something first
 * needs it (an editor showing its toolbar, or a text that contains a GIF). The page then asks the
 * provider itself, as the provider's documentation requires.
 */
type Availability = 'unknown' | 'on' | 'off' | 'failed';

let availability: Availability = 'unknown';
let provider: GifProvider | null = null;
/** A question is on its way: nobody asks a second one. */
let asking = false;
const listeners = new Set<() => void>();

function set(next: Availability) {
  availability = next;
  listeners.forEach((listener) => listener());
}

function ask() {
  // An answer (yes or no) is kept. A question that failed is asked again by whoever comes next,
  // without disturbing what is on screen: texts that were waiting have already fallen back to links.
  if (asking || availability === 'on' || availability === 'off') return;
  asking = true;
  fetch(GIF_CONFIG_PATH, { credentials: 'omit' })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: { enabled?: unknown; apiKey?: unknown } | null) => {
      if (body?.enabled === false) {
        set('off');
      } else if (body?.enabled === true && typeof body.apiKey === 'string' && body.apiKey.trim()) {
        provider = createGiphyProvider(body.apiKey.trim());
        set('on');
      } else {
        // A blip (a restart, a limit), or a yes that gives no key.
        set('failed');
      }
    })
    .catch(() => set('failed'))
    .finally(() => {
      asking = false;
    });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ask();
  return () => {
    listeners.delete(listener);
  };
}

const ignore = () => () => {};

/** For tests: forget what the gateway said. */
export function resetGifAvailability() {
  availability = 'unknown';
  provider = null;
  asking = false;
}

/** A given value (also `null`, for "none") replaces the gateway's answer: for tests and previews. */
export const GifProviderContext = createContext<GifProvider | null | undefined>(undefined);

export type GifIntegration =
  | { state: 'loading' }
  | { state: 'off' }
  | { state: 'on'; provider: GifProvider };

/**
 * The GIF provider, as a text needs it: still being asked about, switched off, or on. A GIF in a text
 * waits while `loading`, and falls back to a plain link when `off`.
 */
export function useGifIntegration(): GifIntegration {
  const given = useContext(GifProviderContext);
  const state = useSyncExternalStore(
    // A caller that gives its own provider (or none) never asks the gateway.
    given === undefined ? subscribe : ignore,
    () => availability,
    () => 'off' as Availability
  );
  if (given !== undefined) return given ? { state: 'on', provider: given } : { state: 'off' };
  if (state === 'on' && provider) return { state: 'on', provider };
  // `failed` reads as off: a text falls back to its link instead of waiting for an answer that may not come.
  return state === 'off' || state === 'failed' ? { state: 'off' } : { state: 'loading' };
}

/** The provider for an editor's toolbar: none until the gateway has said yes. */
export function useGifProvider(): GifProvider | null {
  const integration = useGifIntegration();
  return integration.state === 'on' ? integration.provider : null;
}
