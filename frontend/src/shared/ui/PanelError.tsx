import RetryButton from '@/shared/ui/RetryButton';

interface PanelErrorProps {
  message: string;
  onRetry: () => unknown;
  /** A retry is running: the button ignores further activations. */
  retrying: boolean;
  /** Defaults to the shared wording; a design may name the action itself ("Retry"). */
  retryLabel?: string;
}

/** A fixed message and a retry inside a card, never the server's text. */
export default function PanelError({ message, onRetry, retrying, retryLabel }: PanelErrorProps) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 text-sm text-fg-muted">
      <p>{message}</p>
      <RetryButton onRetry={onRetry} retrying={retrying} variant="outline" label={retryLabel} />
    </div>
  );
}
