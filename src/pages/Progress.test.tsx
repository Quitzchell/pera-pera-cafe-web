import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Progress } from '@/pages/Progress';
import { emptyProgress } from '@/test/fixtures';
import { apiError, json, mockFetch } from '@/test/mockFetch';

afterEach(() => vi.unstubAllGlobals());

describe('Progress', () => {
  it('shows a loading state, then the progress', async () => {
    mockFetch({ 'GET /progress': () => json({ ...emptyProgress, streak: 2 }) });
    render(<Progress />);

    expect(screen.getByRole('heading', { name: 'Progress' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(await screen.findByText('2 days')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('shows a failed load and loads again on "Try again"', async () => {
    let fail = true;
    mockFetch({
      'GET /progress': () => (fail ? apiError(500, 'boom') : json(emptyProgress)),
    });
    render(<Progress />);
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText(/No practice yet/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers the exports as downloads', async () => {
    mockFetch({ 'GET /progress': () => json(emptyProgress) });
    render(<Progress />);
    await screen.findByText(/No practice yet/);

    expect(screen.getByRole('link', { name: 'Progress CSV' })).toHaveAttribute(
      'href',
      '/api/progress/export?format=csv',
    );
    expect(screen.getByRole('link', { name: 'Mistakes CSV' })).toHaveAttribute(
      'href',
      '/api/progress/export/mistakes',
    );
    expect(screen.getByRole('link', { name: 'All as JSON' })).toHaveAttribute(
      'download',
      'progress.json',
    );
  });
});
