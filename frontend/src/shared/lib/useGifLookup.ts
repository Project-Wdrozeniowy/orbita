import { useCallback, useEffect, useState } from 'react';
import { GifProviderError } from '@/shared/lib/gifProvider';
import type { GifProvider, PublishedGif } from '@/shared/lib/gifProvider';

/**
 * `idle`: nothing to ask (no provider). `loading`: asked. Then one of: the GIF; `gone` (GIPHY answered
 * and has no such GIF, or not one of a family rating); `unavailable` (GIPHY refused: a key or a
 * quota, which asking again does not mend); `failed` (the network or GIPHY failed: asking again may).
 */
export type GifLookup = 'idle' | 'loading' | 'gone' | 'unavailable' | 'failed' | PublishedGif;
type Outcome = Exclude<GifLookup, 'idle' | 'loading'>;

interface Settled {
  provider: GifProvider;
  id: string;
  attempt: number;
  outcome: Outcome;
}

/**
 * The GIF with this id, from the provider, while the component is on screen. It is asked again
 * whenever a text with the GIF is shown, and nothing of the answer is kept after (GIPHY's rules for
 * its media). A failure is not retried by itself; `retry` asks once more. The text still reads
 * meanwhile, with a link to the GIF's page.
 */
export function useGifLookup(
  provider: GifProvider | null,
  id: string
): { lookup: GifLookup; retry: () => void } {
  const [settled, setSettled] = useState<Settled | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    if (!provider) return;
    const controller = new AbortController();
    const settle = (outcome: Outcome) => setSettled({ provider, id, attempt, outcome });
    provider.lookup(id, controller.signal).then(
      (gif) => settle(gif ?? 'gone'),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        settle(
          error instanceof GifProviderError && error.kind === 'unavailable'
            ? 'unavailable'
            : 'failed'
        );
      }
    );
    return () => controller.abort();
  }, [provider, id, attempt]);

  if (!provider) return { lookup: 'idle', retry };
  // An answer for another provider, another GIF or an earlier attempt is not this one's.
  const current =
    settled && settled.provider === provider && settled.id === id && settled.attempt === attempt;
  return { lookup: current ? settled.outcome : 'loading', retry };
}
