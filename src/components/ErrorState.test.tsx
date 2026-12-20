import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/api';
import { ErrorMessage, ErrorState } from '@/components/ErrorState';

function renderState(error: unknown, onRetry?: () => void) {
  render(
    <MemoryRouter>
      <ErrorState error={error} onRetry={onRetry} />
    </MemoryRouter>,
  );
}

describe('ErrorState', () => {
  it('shows "not allowed" with a way home for a 403', () => {
    renderState(new ApiError(403, ['Forbidden']), vi.fn());

    expect(screen.getByRole('heading', { name: 'Not allowed' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('shows "not found" with the server message for a 404', () => {
    renderState(new ApiError(404, ['User not found']), vi.fn());

    expect(screen.getByRole('heading', { name: 'Not found' })).toBeInTheDocument();
    expect(screen.getByText('User not found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('offers a retry for server and network errors', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    renderState(new ApiError(0, ['Could not reach the server.']), onRetry);

    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach the server.');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('offers a retry for unexpected errors with a generic message', () => {
    renderState(new Error('boom'), vi.fn());

    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Please try again.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('does not offer a retry for a client error the same request would repeat', () => {
    renderState(new ApiError(400, ['Bad input']), vi.fn());

    expect(screen.getByRole('alert')).toHaveTextContent('Bad input');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('does not offer a retry without a retry handler', () => {
    renderState(new ApiError(500, ['Something went wrong on our side.']));

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});

describe('ErrorMessage', () => {
  it('renders nothing without an error', () => {
    render(<ErrorMessage error={null} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a plain string as the message', () => {
    render(<ErrorMessage error="The passwords don't match." />);
    expect(screen.getByRole('alert')).toHaveTextContent("The passwords don't match.");
  });

  it('shows every message of a validation error', () => {
    render(<ErrorMessage error={new ApiError(400, ['Too short', 'Too common'])} />);
    expect(screen.getByText('Too short')).toBeInTheDocument();
    expect(screen.getByText('Too common')).toBeInTheDocument();
  });
});
