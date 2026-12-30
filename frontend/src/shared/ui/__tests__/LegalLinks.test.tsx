import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import LegalLinks from '@/shared/ui/LegalLinks';

vi.mock('react-router', async () =>
  (await import('@/test/routerMock')).routerMock({ useNavigate: () => vi.fn() })
);

it('offers both documents as links, in the same tab, wherever the footer is', () => {
  render(<LegalLinks />);

  const terms = screen.getByRole('link', { name: 'Terms of Service' });
  const policy = screen.getByRole('link', { name: 'Privacy Policy' });
  expect(terms).toHaveAttribute('href', '/terms');
  expect(policy).toHaveAttribute('href', '/privacy-policy');
  expect(terms).not.toHaveAttribute('target');
  expect(policy).not.toHaveAttribute('target');
});
