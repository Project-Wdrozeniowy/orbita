import { render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import PRIVACY_POLICY from '@/pages/legal/content/privacy-policy.md?raw';
import TERMS from '@/pages/legal/content/terms-of-service.md?raw';
import { legalHeadings } from '@/pages/legal/lib/legalMarkdown';
import LegalDocumentPage from '@/pages/legal/ui/LegalDocumentPage';
import PrivacyPolicyPage from '@/pages/legal/ui/PrivacyPolicyPage';
import TermsPage from '@/pages/legal/ui/TermsPage';
import { DELETION_GRACE_DAYS } from '@/shared/constants/accountDeletion.const';
import { RECENT_SEARCHES_LIMIT } from '@/shared/lib/recentSearches';
import { CONSENT_LIFETIME_MS } from '@/shared/lib/storageConsent';

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];

describe.each([
  ['Terms of Service', TermsPage, TERMS, '/privacy-policy'],
  ['Privacy Policy', PrivacyPolicyPage, PRIVACY_POLICY, '/terms'],
] as const)('the %s page', (title, Page, source, otherPath) => {
  it('has one h1, the version and date, and says that the text is a draft awaiting approval', () => {
    render(<Page />);

    expect(screen.getByRole('heading', { level: 1, name: title })).toBeVisible();
    const note = screen.getByRole('note', { name: 'Status of this document' });
    expect(note).toHaveTextContent(/draft/i);
    expect(note).toHaveTextContent(/not been approved/i);
    expect(screen.getByText(/^Version /)).toBeVisible();
  });

  it('shows every section of the text, in order, with a table of contents that reaches each', () => {
    render(<Page />);
    const sections = legalHeadings(source);

    const toc = screen.getByRole('navigation', { name: 'On this page' });
    expect(
      within(toc)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'))
    ).toEqual(sections.map((section) => `#${section.id}`));
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.getAttribute('id'))
    ).toEqual(sections.map((section) => section.id));
    expect(sections.length).toBeGreaterThanOrEqual(10);
  });

  it('gives every section its own, non-empty address, so no link of the contents goes to the wrong one', () => {
    const ids = legalHeadings(source).map((section) => section.id);

    expect(ids.every((id) => id !== '')).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('leads to the other document, the data page, and the contact', () => {
    render(<Page />);

    expect(
      screen
        .getAllByRole('link', { name: /Terms of Service|Privacy Policy/ })
        .some((link) => link.getAttribute('href') === otherPath)
    ).toBe(true);
    expect(
      screen
        .getAllByRole('link', { name: 'How Orbita uses your data' })
        .some((link) => link.getAttribute('href') === '/privacy')
    ).toBe(true);
    expect(screen.getAllByText(/orbita\.support\.team@gmail\.com/).length).toBeGreaterThan(0);
  });

  it('has nothing left over from drafting except the points the owner must settle, each marked', () => {
    expect(source).not.toMatch(/TODO|lorem|xxx|\?\?\?/i);
    const marks = source.match(/\[Owner to confirm/g) ?? [];
    // Every open point is marked the same way, so it can be found, listed and removed.
    expect(source.match(/\[Owner to confirm[^\]\n]*\]/g)?.length).toBe(marks.length);
    expect(marks.length).toBeGreaterThan(0);
    render(<Page />);
    expect(within(screen.getByRole('article')).getAllByText(/Owner to confirm/).length).toBe(
      marks.length
    );
  });
});

describe('what the Privacy Policy says about how Orbita works', () => {
  const text = PRIVACY_POLICY.replace(/\*\*/g, '');

  it('states the same numbers as the code does', () => {
    expect(text).toContain(`You have ${DELETION_GRACE_DAYS} days to cancel`);
    expect(text).toContain(`${CONSENT_LIFETIME_MS / (24 * 60 * 60 * 1000)} days`);
    expect(text).toContain(`up to ${NUMBER_WORDS[RECENT_SEARCHES_LIMIT]} of your recent searches`);
    // Taken from docs/guides/sessions.md and the server's own data description.
    expect(text).toContain('60 minutes');
    expect(text).toContain('12 hours');
    expect(text).toContain('15 minutes');
  });

  it('names the outside services Orbita uses, so a reader knows who else receives data', () => {
    expect(text).toContain('GIPHY');
    expect(text).toMatch(/tag suggestion provider/i);
    expect(text).toMatch(/President of the Personal Data Protection Office/);
    expect(text).toMatch(/Article 6\(1\)\(b\)/);
  });

  it('makes no claim of compliance or certification', () => {
    expect(text).not.toMatch(/\bGDPR[- ]compliant\b|fully compliant|certified|guarantee/i);
  });
});

describe('what the Terms of Service say', () => {
  it('contain the community rules and content policy the sign-up design refers to, and how to report', () => {
    expect(TERMS).toMatch(/^## \d+\. Community rules and content policy$/m);
    expect(TERMS).toMatch(/report/i);
    expect(TERMS).toContain('orbita.support.team@gmail.com');
  });

  it('link the Privacy Policy and the account deletion section it describes', () => {
    expect(TERMS).toContain('(/privacy-policy)');
    const target = TERMS.match(/\(\/privacy-policy#([^)]+)\)/)?.[1];
    expect(legalHeadings(PRIVACY_POLICY).map((section) => section.id)).toContain(target);
  });
});

describe('a document that the owner has approved', () => {
  it('shows its version and date and no draft note', () => {
    render(
      <LegalDocumentPage
        title="Terms of Service"
        lead="Lead."
        source={'## 1. One\n\nText.'}
        status={{ approved: true, version: '1.0', date: '1 February 2027' }}
        other={{ to: '/privacy-policy', label: 'Privacy Policy' }}
      />
    );

    expect(screen.getByText('Version 1.0 · 1 February 2027')).toBeVisible();
    expect(screen.queryByRole('note', { name: 'Status of this document' })).toBeNull();
  });
});
