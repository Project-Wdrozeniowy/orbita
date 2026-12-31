import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { GifProviderContext } from '@/shared/lib/gifProviderContext';
import { GifProviderError } from '@/shared/lib/gifProvider';
import type { GifProvider, PublishedGif } from '@/shared/lib/gifProvider';
import GiphyGif from '@/shared/ui/GiphyGif';

/**
 * A GIF in a published post or comment (PWDRZ-232, Figma "GIF picker": Published post, Published
 * comment, Preview tab, Reduced motion). The text keeps only the GIF's id; the media is looked up
 * again from GIPHY when the text is shown, with the description and a Pause / Play button.
 */

const GIF: PublishedGif = {
  id: 'abc123',
  title: 'Orbit loop GIF',
  animatedUrl: 'https://media2.giphy.com/media/abc123/giphy.gif?cid=k&rid=giphy.gif',
  stillUrl: 'https://media2.giphy.com/media/abc123/giphy_s.gif?cid=k&rid=giphy_s.gif',
};

function providerOf(lookup: GifProvider['lookup']): GifProvider {
  return { name: 'giphy', attribution: 'Powered by GIPHY', search: vi.fn(), lookup };
}

function renderGif(
  provider: GifProvider | null,
  props: { alt?: string; insideLink?: boolean } = {}
) {
  return render(
    <GifProviderContext.Provider value={provider}>
      <GiphyGif
        id="abc123"
        alt={props.alt ?? 'Orbit loop'}
        insideLink={props.insideLink ?? false}
      />
    </GifProviderContext.Provider>
  );
}

function reduceMotion(reduce: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: reduce && query.includes('reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
}

beforeEach(() => reduceMotion(false));
afterEach(() => vi.unstubAllGlobals());

describe('while it is looked up', () => {
  it('says it is loading, and asks the provider for this id, with a signal it cancels on leaving', async () => {
    let signal!: AbortSignal;
    const lookup = vi.fn(
      (_id: string, given: AbortSignal) =>
        new Promise<PublishedGif | null>(() => {
          signal = given;
        })
    );

    const view = renderGif(providerOf(lookup));

    expect(await screen.findByRole('status', { name: 'Loading GIF' })).toBeInTheDocument();
    expect(lookup).toHaveBeenCalledWith('abc123', expect.any(AbortSignal));
    view.unmount();
    expect(signal.aborted).toBe(true);
  });
});

describe('a GIF that was found', () => {
  it('is the card of the design: the image, its description, and a Pause button', async () => {
    renderGif(providerOf(vi.fn(async () => GIF)));

    const image = await screen.findByRole('img', { name: 'Orbit loop' });
    expect(image).toHaveAttribute('src', GIF.animatedUrl);
    const card = image.closest('figure')!;
    expect(card).toHaveTextContent('Orbit loop');
    expect(card).toHaveTextContent('Pause');
    // The button is named by what it says, and by what it pauses.
    expect(screen.getByRole('button', { name: 'Pause Orbit loop' })).toBeVisible();
  });

  it('shows the address exactly as GIPHY gave it, query and all', async () => {
    renderGif(providerOf(vi.fn(async () => GIF)));

    expect(await screen.findByRole('img', { name: 'Orbit loop' })).toHaveAttribute(
      'src',
      'https://media2.giphy.com/media/abc123/giphy.gif?cid=k&rid=giphy.gif'
    );
  });

  it('pauses to the still image and plays again, by button and keyboard', async () => {
    renderGif(providerOf(vi.fn(async () => GIF)));
    const user = userEvent.setup();

    const pause = await screen.findByRole('button', { name: 'Pause Orbit loop' });
    await user.click(pause);
    expect(screen.getByRole('img', { name: 'Orbit loop' })).toHaveAttribute('src', GIF.stillUrl);
    const play = screen.getByRole('button', { name: 'Play Orbit loop' });
    expect(play).toHaveTextContent('Play');
    expect(play).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(screen.getByRole('img', { name: 'Orbit loop' })).toHaveAttribute('src', GIF.animatedUrl);
    expect(screen.getByRole('button', { name: 'Pause Orbit loop' })).toHaveFocus();
  });

  it('starts paused, on the still image, when the person asked for less motion, and can still be played', async () => {
    reduceMotion(true);
    renderGif(providerOf(vi.fn(async () => GIF)));
    const user = userEvent.setup();

    expect(await screen.findByRole('img', { name: 'Orbit loop' })).toHaveAttribute(
      'src',
      GIF.stillUrl
    );
    await user.click(screen.getByRole('button', { name: 'Play Orbit loop' }));
    expect(screen.getByRole('img', { name: 'Orbit loop' })).toHaveAttribute('src', GIF.animatedUrl);
  });

  it('is named GIF when its description is empty, and never by its address', async () => {
    renderGif(providerOf(vi.fn(async () => GIF)), { alt: '' });

    expect(await screen.findByRole('img', { name: 'GIF' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pause GIF' })).toBeVisible();
  });

  it('loads no cookie or referrer with the image', async () => {
    renderGif(providerOf(vi.fn(async () => GIF)));

    expect(await screen.findByRole('img', { name: 'Orbit loop' })).toHaveAttribute(
      'referrerpolicy',
      'no-referrer'
    );
  });
});

describe('when there is nothing to show', () => {
  const link = () => screen.getByRole('link', { name: /Orbit loop/ });

  it('with no provider (switched off), is a link to the GIF on giphy.com, and asks nothing', () => {
    renderGif(null);

    expect(link()).toHaveAttribute('href', 'https://giphy.com/gifs/abc123');
    expect(link()).toHaveAttribute('target', '_blank');
    expect(link()).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(link()).toHaveTextContent('GIF: Orbit loop');
  });

  it('for a GIF that GIPHY no longer has, says so, keeps the description and the way to its page', async () => {
    renderGif(providerOf(vi.fn(async () => null)));

    expect(await screen.findByText('GIF unavailable')).toBeVisible();
    expect(link()).toHaveAttribute('href', 'https://giphy.com/gifs/abc123');
  });

  it.each([['refuses (a key or a quota)', new GifProviderError('unavailable')]])(
    'when the provider %s, says GIFs are unavailable right now, and asks only once',
    async (_, error) => {
      const lookup = vi.fn(async () => {
        throw error;
      });
      renderGif(providerOf(lookup));

      expect(await screen.findByText('GIFs are unavailable right now')).toBeVisible();
      expect(screen.queryByText('GIF unavailable')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
      expect(link()).toHaveAttribute('href', 'https://giphy.com/gifs/abc123');
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(lookup).toHaveBeenCalledTimes(1);
    }
  );

  it.each([
    ['fails', new GifProviderError('failed')],
    ['cannot be reached', new TypeError('network')],
  ])(
    'when the provider %s, says it could not load this GIF, and offers Retry, which asks again',
    async (_, error) => {
      const lookup = vi
        .fn<GifProvider['lookup']>()
        .mockRejectedValueOnce(error)
        .mockResolvedValue(GIF);
      renderGif(providerOf(lookup));
      const user = userEvent.setup();

      expect(await screen.findByText('Could not load this GIF')).toBeVisible();
      expect(screen.queryByText('GIF unavailable')).toBeNull();
      expect(link()).toHaveAttribute('href', 'https://giphy.com/gifs/abc123');
      await user.click(screen.getByRole('button', { name: 'Retry' }));

      expect(await screen.findByRole('img', { name: 'Orbit loop' })).toBeVisible();
      expect(lookup).toHaveBeenCalledTimes(2);
    }
  );

  it('shows the loading state again while Retry asks, not the failure it is mending', async () => {
    const lookup = vi
      .fn<GifProvider['lookup']>()
      .mockRejectedValueOnce(new GifProviderError('failed'))
      .mockReturnValue(new Promise(() => {}));
    renderGif(providerOf(lookup));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByRole('status', { name: 'Loading GIF' })).toBeVisible();
    expect(screen.queryByText('Could not load this GIF')).toBeNull();
  });

  it('keeps a description that ends in ": GIF" whole', () => {
    renderGif(null, { alt: 'Reaction: GIF' });

    expect(screen.getByRole('link', { name: 'GIF: Reaction: GIF' })).toBeVisible();
  });

  it('when the picture itself cannot be loaded, says so and keeps the description', async () => {
    renderGif(providerOf(vi.fn(async () => GIF)));

    const image = await screen.findByRole('img', { name: 'Orbit loop' });
    act(() => {
      image.dispatchEvent(new Event('error'));
    });

    await waitFor(() => expect(screen.getByText(/Image unavailable: Orbit loop/)).toBeVisible());
  });

  it('inside a link, is not a second link', () => {
    renderGif(null, { insideLink: true });

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('GIF: Orbit loop')).toBeVisible();
  });
});
