import { useState } from 'react';
import {
  GIF_FALLBACK_ALT,
  GIF_GONE_TEXT,
  GIF_LOADING_LABEL,
  GIF_PAUSE_LABEL,
  GIF_PLAY_LABEL,
  GIF_READ_FAILED_TEXT,
  GIF_READ_UNAVAILABLE_TEXT,
  GIF_RETRY_LABEL,
  gifLinkText,
  gifToggleName,
} from '@/shared/constants/gifPicker.const';
import { giphyPermalink } from '@/shared/lib/gifProvider';
import { useGifIntegration } from '@/shared/lib/gifProviderContext';
import { useGifLookup } from '@/shared/lib/useGifLookup';
import { usePrefersReducedMotion } from '@/shared/lib/usePrefersReducedMotion';
import { PauseIcon, PlayIcon } from '@/shared/ui/icons';
import MarkdownImage from '@/shared/ui/MarkdownImage';
import { MARKDOWN_LINK_REL } from '@/shared/ui/markdown.const';
import SkeletonStatus from '@/shared/ui/SkeletonStatus';

interface GiphyGifProps {
  /** The GIPHY id the text keeps. */
  id: string;
  /** The description the author gave: the alt text of the image. */
  alt: string;
  /** Inside a link the fallback must not become a second, nested link. */
  insideLink: boolean;
}

const LINK = 'text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent';
const CHIP =
  'inline-block max-w-full break-words rounded-lg border border-line bg-raised px-3 py-2 text-sm text-fg-muted';

/**
 * A GIF in a published post or comment, or in the editor's preview (Figma "GIF picker"). The text
 * keeps only the GIF's id, so the GIF is looked up at GIPHY each time it is shown, and drawn as the
 * design's card: the picture, its description and a Pause / Play button. It moves unless the person
 * asked their system for less motion (then it starts on the still picture); either way it can be
 * paused and played. Where it cannot be shown (the picker is off, GIPHY refuses, or the GIF is gone)
 * the text still reads, with a link to the GIF's page.
 */
export default function GiphyGif({ id, alt, insideLink }: GiphyGifProps) {
  const integration = useGifIntegration();
  const { lookup: found, retry } = useGifLookup(
    integration.state === 'on' ? integration.provider : null,
    id
  );
  const reduced = usePrefersReducedMotion();
  // null: follow the system setting; a person's own choice wins.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const description = alt.trim();
  const label = description || GIF_FALLBACK_ALT;

  if (integration.state === 'loading' || found === 'loading') {
    return (
      <SkeletonStatus label={GIF_LOADING_LABEL} className="my-1 inline-block w-full max-w-64">
        <div className="h-47 w-full animate-pulse rounded-lg bg-raised" />
      </SkeletonStatus>
    );
  }

  if (typeof found === 'object') {
    const playing = chosen ?? !reduced;
    return (
      <figure className="my-1 w-full max-w-64 overflow-hidden rounded-lg border border-line bg-surface">
        <div className="[&_img]:block [&_img]:w-full [&_img]:max-h-none [&_img]:rounded-none">
          <MarkdownImage
            src={playing ? found.animatedUrl : found.stillUrl}
            alt={label}
            insideLink={insideLink}
          />
        </div>
        <figcaption className="flex items-center justify-between gap-2 px-3">
          <span aria-hidden="true" className="min-w-0 break-words text-sm text-fg">
            {label}
          </span>
          <button
            type="button"
            aria-label={gifToggleName(playing ? GIF_PAUSE_LABEL : GIF_PLAY_LABEL, description)}
            onClick={() => setChosen(!playing)}
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold text-fg hover:bg-raised focus-visible:outline-2 focus-visible:outline-accent"
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
            {playing ? GIF_PAUSE_LABEL : GIF_PLAY_LABEL}
          </button>
        </figcaption>
      </figure>
    );
  }

  const text = gifLinkText(description);
  const why =
    found === 'gone'
      ? GIF_GONE_TEXT
      : found === 'unavailable'
        ? GIF_READ_UNAVAILABLE_TEXT
        : found === 'failed'
          ? GIF_READ_FAILED_TEXT
          : null;
  return (
    <span className={CHIP}>
      {why && (
        <>
          <span>{why}</span> <span aria-hidden="true">·</span>{' '}
        </>
      )}
      {insideLink ? (
        text
      ) : (
        <a href={giphyPermalink(id)} target="_blank" rel={MARKDOWN_LINK_REL} className={LINK}>
          {text}
        </a>
      )}
      {found === 'failed' && (
        <>
          {' '}
          <button
            type="button"
            onClick={retry}
            className="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
          >
            {GIF_RETRY_LABEL}
          </button>
        </>
      )}
    </span>
  );
}
