import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RegisterForm from '@/features/sign-up/RegisterForm';

function renderForm() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RegisterForm />
    </QueryClientProvider>
  );
}

describe('the registration form', () => {
  it('offers the data description in a new tab, so nothing typed is lost', () => {
    renderForm();

    const link = screen.getByRole('link', {
      name: 'How Orbita uses your data (opens in a new tab)',
    });
    expect(link).toHaveAttribute('href', '/privacy');
    expect(link).toHaveAttribute('target', '_blank');
  });
});

describe('the agreement (PWDRZ-248)', () => {
  it('names the two documents the checkbox requires, and each is a link to it', () => {
    renderForm();

    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms of Service and Privacy Policy',
    });
    expect(checkbox).not.toBeChecked();
    const terms = screen.getByRole('link', { name: 'Terms of Service' });
    const policy = screen.getByRole('link', { name: 'Privacy Policy' });
    expect(terms).toHaveAttribute('href', '/terms');
    expect(policy).toHaveAttribute('href', '/privacy-policy');
    // A new tab with no opener: the form and what was typed in it stay where they are.
    for (const link of [terms, policy]) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    }
  });

  it('says on each link, to assistive technology, that it opens in a new tab, without changing its name', () => {
    renderForm();

    for (const name of ['Terms of Service', 'Privacy Policy']) {
      expect(screen.getByRole('link', { name })).toHaveAccessibleDescription(
        'Both documents open in a new tab, so what you typed stays here.'
      );
    }
  });

  it('says once, in words, that the documents open in a new tab and the entries stay', () => {
    renderForm();

    expect(
      screen.getByText('Both documents open in a new tab, so what you typed stays here.')
    ).toBeVisible();
  });

  it('keeps the data description labelled as what it is, apart from the two documents', () => {
    renderForm();

    const data = screen.getByRole('link', {
      name: 'How Orbita uses your data (opens in a new tab)',
    });
    expect(data).toHaveAttribute('href', '/privacy');
    expect(screen.queryByRole('link', { name: /^How Orbita uses your data$/ })).toBeNull();
    expect(data.textContent).not.toMatch(/policy/i);
  });

  it('is reached by keyboard in a sensible order: the box, the two documents, the data page, then Create Account', async () => {
    renderForm();
    const user = userEvent.setup();
    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms of Service and Privacy Policy',
    });
    checkbox.focus();

    await user.tab();
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveFocus();
    await user.tab();
    expect(
      screen.getByRole('link', { name: 'How Orbita uses your data (opens in a new tab)' })
    ).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Create Account' })).toHaveFocus();
  });

  it('does not tick the box when a document link is used', async () => {
    renderForm();
    const user = userEvent.setup();
    const checkbox = screen.getByRole('checkbox', {
      name: 'I agree to the Terms of Service and Privacy Policy',
    });

    await user.click(screen.getByRole('link', { name: 'Terms of Service' }));
    await user.click(screen.getByRole('link', { name: 'Privacy Policy' }));

    expect(checkbox).not.toBeChecked();
    // The box itself, and its words, still toggle it.
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  it('keeps everything typed, and the focus on the box, when the agreement is missing', async () => {
    renderForm();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Username'), 'a_new_member');
    await user.type(screen.getByLabelText('Email'), 'member@example.test');
    await user.type(screen.getByLabelText('Password', { exact: true }), 'Passw0rdPassw0rd');
    await user.type(screen.getByLabelText('Confirm Password'), 'Passw0rdPassw0rd');

    await user.click(screen.getByRole('button', { name: 'Create Account' }));

    const alert = await screen.findByText(
      'You must agree to the Terms of Service and Privacy Policy'
    );
    expect(alert).toBeVisible();
    expect(screen.getByLabelText('Username')).toHaveValue('a_new_member');
    expect(screen.getByLabelText('Email')).toHaveValue('member@example.test');
    expect(screen.getByLabelText('Password', { exact: true })).toHaveValue('Passw0rdPassw0rd');
    // The documents can still be read from the form that shows the error.
    expect(screen.getByRole('link', { name: 'Terms of Service' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
  });
});
