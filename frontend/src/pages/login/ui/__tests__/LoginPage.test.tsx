import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import LoginPage from '@/pages/login/ui/LoginPage';

vi.mock('react-router', async () => (await import('@/test/routerMock')).routerMock());
vi.mock('@/features/sign-in/useSignIn', () => ({
  useSignIn: () => ({ signIn: vi.fn(), serverError: null }),
}));

describe('LoginPage', () => {
  it('links to the cancellation of an account deletion, outside the form', () => {
    render(<LoginPage />);

    const link = screen.getByRole('link', { name: 'Cancel account deletion' });
    expect(link).toHaveAttribute('href', '/account-deletion/cancel');
    expect(screen.getByRole('button', { name: 'Sign In' }).closest('form')).not.toContainElement(
      link
    );
  });
});
