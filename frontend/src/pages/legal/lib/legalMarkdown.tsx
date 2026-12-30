import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components, ExtraProps } from 'react-markdown';
import { Link } from 'react-router';

/** The id a heading gets, and the address of its section: `9. Deleting your account` -> `9-deleting-your-account`. */
export function headingId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface LegalHeading {
  id: string;
  text: string;
}

/** The `##` sections of a document, for its table of contents. */
export function legalHeadings(source: string): LegalHeading[] {
  return [...source.matchAll(/^## (.+)$/gm)].map((match) => ({
    id: headingId(match[1]),
    text: match[1],
  }));
}

function textOf(children: ReactNode): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(textOf).join('');
  if (children && typeof children === 'object' && 'props' in children) {
    return textOf((children as { props: { children?: ReactNode } }).props.children);
  }
  return '';
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-accent';
// Underlined: colour alone does not tell a link from the words around it.
const LINK = `text-accent hover:text-accent-hover underline wrap-anywhere ${FOCUS}`;

type Props<T extends keyof React.JSX.IntrinsicElements> = ComponentPropsWithoutRef<T> & ExtraProps;

/**
 * How the project's own documents look. The text is written by the team and reviewed by the owner, so
 * its links may point inside Orbita; it is still rendered without raw HTML, and only web, mail,
 * same-site and same-page addresses are ever followed.
 */
const components: Components = {
  h2: ({ node, children, ...props }: Props<'h2'>) => {
    void node;
    return (
      <h2
        {...props}
        id={headingId(textOf(children))}
        className="text-fg font-semibold text-xl mt-8 first:mt-0 mb-3 scroll-mt-20"
      >
        {children}
      </h2>
    );
  },
  p: ({ node, ...props }: Props<'p'>) => {
    void node;
    return <p {...props} className="text-fg-soft text-base leading-7 my-3 wrap-anywhere" />;
  },
  ul: ({ node, ...props }: Props<'ul'>) => {
    void node;
    return <ul {...props} className="list-disc pl-6 my-3 flex flex-col gap-2 text-fg-soft" />;
  },
  ol: ({ node, ...props }: Props<'ol'>) => {
    void node;
    return <ol {...props} className="list-decimal pl-6 my-3 flex flex-col gap-2 text-fg-soft" />;
  },
  li: ({ node, ...props }: Props<'li'>) => {
    void node;
    return <li {...props} className="text-base leading-7 wrap-anywhere" />;
  },
  strong: ({ node, ...props }: Props<'strong'>) => {
    void node;
    return <strong {...props} className="text-fg font-semibold" />;
  },
  code: ({ node, ...props }: Props<'code'>) => {
    void node;
    return <code {...props} className="rounded bg-raised px-1 py-0.5 text-sm text-fg" />;
  },
  a: ({ node, href, children }: Props<'a'>) => {
    void node;
    // An address that the renderer refused (a script link) is plain text, not a link.
    if (!href) return <span>{children}</span>;
    // `//host/path` is an outside address that happens to start with a slash.
    if (href.startsWith('/') && !href.startsWith('//')) {
      return (
        <Link to={href} className={LINK}>
          {children}
        </Link>
      );
    }
    return (
      <a href={href} rel="noopener noreferrer" className={LINK}>
        {children}
      </a>
    );
  },
};

interface LegalMarkdownProps {
  source: string;
}

export default function LegalMarkdown({ source }: LegalMarkdownProps) {
  return (
    <ReactMarkdown skipHtml components={components}>
      {source}
    </ReactMarkdown>
  );
}
