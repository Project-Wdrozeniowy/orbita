import { fireEvent, render, screen } from '@testing-library/react';
import AuthorAvatar, { initialsOf } from '@/features/author-follow/AuthorAvatar';

describe('the initials, as the design shows them', () => {
  it.each([
    ['Alex Chen', 'AC'],
    ['Maya K', 'MK'],
    ['Member 02', 'M'],
    ['maya_k', 'M'],
    ['  spaced   out name ', 'SO'],
    ['Émile Zola', 'ÉZ'],
    ['42', ''],
  ])('%s -> %s', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });
});

describe('the avatar of a followed author', () => {
  it('shows the initials of the display name, and falls back to the username', () => {
    const { rerender } = render(
      <AuthorAvatar username="alex_chen" displayName="Alex Chen" avatarUrl={null} />
    );
    expect(screen.getByText('AC')).toBeInTheDocument();

    rerender(<AuthorAvatar username="alex_chen" displayName={null} avatarUrl={null} />);
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('shows the picture when it is an http(s) link, and the initials when it is not', () => {
    const { container, rerender } = render(
      <AuthorAvatar username="a" displayName="Alex" avatarUrl="https://example.test/a.png" />
    );
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.test/a.png');

    rerender(<AuthorAvatar username="a" displayName="Alex" avatarUrl="javascript:alert(1)" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('falls back to the initials when the picture does not load, and tries a new link', () => {
    const { container, rerender } = render(
      <AuthorAvatar username="a" displayName="Alex" avatarUrl="https://example.test/broken.png" />
    );
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('A')).toBeInTheDocument();

    rerender(
      <AuthorAvatar username="a" displayName="Alex" avatarUrl="https://example.test/new.png" />
    );
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://example.test/new.png');
  });
});
