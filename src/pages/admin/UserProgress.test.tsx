import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import type { Progress, User } from '@/api/types';
import { emptyProgress, learner, settings } from '@/test/fixtures';
import { apiError, json, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

const admin: User = { ...learner, id: 'a1', username: 'mitsu', role: 'ADMIN' };

const progress: Progress = {
  totals: { attempts: 40, correct: 30, accuracy: 0.75, roundsFinished: 4, dueToday: 2 },
  streak: 3,
  streakSkipsLeft: 1,
  ruleGroups: [
    {
      form: 'TE',
      ruleGroup: 'GODAN_GU',
      attemptCount: 10,
      correctCount: 5,
      accuracy: 0.5,
      box: 1,
      dueAt: '2026-10-30T00:00:00.000Z',
      lastPracticedAt: '2026-10-29T12:00:00.000Z',
    },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

function renderUserProgress(load: () => Response) {
  mockFetch({
    'GET /auth/me': () => json(admin),
    'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
    'GET /me/settings': () => json(settings),
    'GET /admin/users': () => json([admin, learner]),
    'GET /admin/users/u1/progress': load,
  });
  return renderApp('/admin/users/u1/progress');
}

describe('UserProgress', () => {
  it("shows the learner's name and progress", async () => {
    renderUserProgress(() => json(progress));

    expect(await screen.findByRole('heading', { name: 'Progress · aiko' })).toBeInTheDocument();
    expect(await screen.findByText('75%')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.getByText('3 days')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Weakest first' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toHaveTextContent('godan ぐ');
  });

  it('says so when the learner has not practised yet', async () => {
    renderUserProgress(() => json(emptyProgress));

    expect(
      await screen.findByText('No practice yet. Finish a round to see progress.'),
    ).toBeInTheDocument();
  });

  it('links back to the user list', async () => {
    const router = renderUserProgress(() => json(emptyProgress));
    const user = userEvent.setup();

    await user.click(await screen.findByRole('link', { name: '← Users' }));

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/users');
  });

  it('shows "Not found" for an unknown user', async () => {
    renderUserProgress(() => apiError(404, 'User not found'));

    expect(await screen.findByRole('heading', { name: 'Not found' })).toBeInTheDocument();
    expect(screen.getByText('User not found')).toBeInTheDocument();
  });

  it('offers a retry when loading fails', async () => {
    let fail = true;
    renderUserProgress(() => (fail ? apiError(503, 'down') : json(progress)));
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('75%')).toBeInTheDocument();
  });
});
