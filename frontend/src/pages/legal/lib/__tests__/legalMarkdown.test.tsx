import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import LegalMarkdown, { headingId, legalHeadings } from '@/pages/legal/lib/legalMarkdown';

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);

const SOURCE = `## 1. Who we are

Text with **bold**, \`code\`, an [internal link](/privacy), a [section link](/terms#2-your-account), a [mail link](mailto:a@example.test) and an [outside link](https://example.test/x).

- first
- second

## 2. Your account

1. one
2. two
`;

describe('the headings of a document', () => {
  it('become ids that a link can point at, and a table of contents', () => {
    expect(headingId('9. Deleting your account')).toBe('9-deleting-your-account');
    expect(headingId('  Ünicode & symbols!  ')).toBe('nicode-symbols');
    expect(legalHeadings(SOURCE)).toEqual([
      { id: '1-who-we-are', text: '1. Who we are' },
      { id: '2-your-account', text: '2. Your account' },
    ]);
  });
});

describe('the rendered document', () => {
  it('has real headings with ids, lists and emphasis', () => {
    render(<LegalMarkdown source={SOURCE} />);

    expect(screen.getByRole('heading', { level: 2, name: '1. Who we are' })).toHaveAttribute(
      'id',
      '1-who-we-are'
    );
    expect(screen.getAllByRole('list')).toHaveLength(2);
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByText('code').tagName).toBe('CODE');
  });

  it('links to pages and sections of Orbita inside the app, and to mail and the web safely', () => {
    render(<LegalMarkdown source={SOURCE} />);

    expect(screen.getByRole('link', { name: 'internal link' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'internal link' })).not.toHaveAttribute('target');
    expect(screen.getByRole('link', { name: 'section link' })).toHaveAttribute(
      'href',
      '/terms#2-your-account'
    );
    expect(screen.getByRole('link', { name: 'mail link' })).toHaveAttribute(
      'href',
      'mailto:a@example.test'
    );
    const outside = screen.getByRole('link', { name: 'outside link' });
    expect(outside).toHaveAttribute('href', 'https://example.test/x');
    expect(outside).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('treats a protocol-relative address as an outside one, never as a page of Orbita', () => {
    render(<LegalMarkdown source="[elsewhere](//example.test/x)" />);

    const link = screen.getByRole('link', { name: 'elsewhere' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('never runs raw HTML or follows a script link', () => {
    const { container } = render(
      <LegalMarkdown
        source={
          '<script>alert(1)</script><img src=x onerror=alert(1)>\n\n[bad](javascript:alert(1))'
        }
      />
    );

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('link', { name: 'bad' })).toBeNull();
    // Plain text, not an anchor without an address; and the markup itself is not shown as text.
    expect(screen.getByText('bad').tagName).toBe('SPAN');
    expect(container.textContent).not.toContain('<script>');
    expect(container.textContent).not.toContain('onerror');
  });
});
