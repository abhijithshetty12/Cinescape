import React from 'react';
import { render, screen } from '@testing-library/react';
import EmptyState from './components/EmptyState.tsx';

test('renders a shared empty state and its action', () => {
  render(
    <EmptyState
      icon={<span aria-hidden="true">▱</span>}
      title="No titles yet"
      description="Save a film to see it here."
      action={<button type="button">Explore titles</button>}
    />,
  );

  expect(screen.getByRole('status')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'No titles yet' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Explore titles' })).toBeInTheDocument();
});

test('announces an error state assertively', () => {
  render(
    <EmptyState
      icon={<span aria-hidden="true">!</span>}
      title="Unable to load titles"
      description="Try again in a moment."
      tone="error"
    />,
  );

  expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
});
