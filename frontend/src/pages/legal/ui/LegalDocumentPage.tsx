import { Link } from 'react-router';
import {
  LEGAL_DRAFT_TEXT,
  LEGAL_OTHER_LABEL,
  LEGAL_STATUS_LABEL,
  LEGAL_TOC_LABEL,
} from '@/pages/legal/config/legal.const';
import type { LegalStatus } from '@/pages/legal/config/legal.const';
import LegalMarkdown, { legalHeadings } from '@/pages/legal/lib/legalMarkdown';
import { DATA_PAGE_PATH, DATA_PAGE_PUBLIC_LABEL } from '@/shared/constants/dataPage.const';

const LINK =
  'text-accent hover:text-accent-hover underline focus-visible:outline-2 focus-visible:outline-accent';

interface LegalDocumentPageProps {
  title: string;
  /** One sentence under the title: what the document is for. */
  lead: string;
  /** The text, in Markdown, with `##` sections. */
  source: string;
  status: LegalStatus;
  /** The other document: the way from one to the other. */
  other: { to: string; label: string };
}

/**
 * One of the documents a person agrees to when they register: the title, its version and date, a note
 * while the owner has not approved it, a table of contents, the text and the ways on. Public, and
 * readable without a session. It is an ordinary page, so a reader who came from the registration form
 * (in a new tab) reads it there and closes the tab.
 */
export default function LegalDocumentPage({
  title,
  lead,
  source,
  status,
  other,
}: LegalDocumentPageProps) {
  const sections = legalHeadings(source);

  return (
    <div className="flex flex-col gap-6 max-w-3xl mx-auto">
      <header className="flex flex-col gap-2">
        <h1 className="text-fg font-bold text-3xl">{title}</h1>
        <p className="text-fg-muted text-base">{lead}</p>
        <p className="text-fg-subtle text-sm">
          Version {status.version} · {status.date}
        </p>
      </header>

      {!status.approved && (
        <div
          role="note"
          aria-label={LEGAL_STATUS_LABEL}
          className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <p>
            <strong className="font-semibold">Draft.</strong> {LEGAL_DRAFT_TEXT}
          </p>
        </div>
      )}

      <nav aria-label={LEGAL_TOC_LABEL} className="rounded-xl border border-line bg-surface p-4">
        <p className="text-fg font-semibold text-sm mb-2">{LEGAL_TOC_LABEL}</p>
        <ol className="flex flex-col gap-1 text-sm">
          {sections.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className={LINK}>
                {section.text}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <article className="rounded-xl border border-line bg-surface p-6">
        <LegalMarkdown source={source} />
      </article>

      <nav aria-label={LEGAL_OTHER_LABEL} className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link to={other.to} className={LINK}>
          {other.label}
        </Link>
        <Link to={DATA_PAGE_PATH} className={LINK}>
          {DATA_PAGE_PUBLIC_LABEL}
        </Link>
      </nav>
    </div>
  );
}
