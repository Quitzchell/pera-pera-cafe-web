import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Progress, Round } from '@/api/types';
import { AuthContext, type AuthContextValue } from '@/auth/AuthContext';
import { Home } from '@/pages/Home';
import { emptyProgress, learner, settings, standardRound } from '@/test/fixtures';
import { apiError, json, mockFetch } from '@/test/mockFetch';

afterEach(() => vi.unstubAllGlobals());

const rule = {
  attemptCount: 10,
  correctCount: 5,
  box: 1,
  dueAt: '2026-10-30T12:00:00.000Z',
  lastPracticedAt: '2026-10-29T12:00:00.000Z',
} as const;

const practised: Progress = {
  totals: { attempts: 40, correct: 30, accuracy: 0.75, roundsFinished: 4, dueToday: 3 },
  streak: 1,
  streakSkipsLeft: 2,
  ruleGroups: [
    { ...rule, form: 'PASSIVE', ruleGroup: 'ICHIDAN', accuracy: 0.2 },
    { ...rule, form: 'TE', ruleGroup: 'GODAN_GU', accuracy: 0.4 },
    { ...rule, form: 'PAST', ruleGroup: 'GODAN_KU', accuracy: 0.6 },
    { ...rule, form: 'POTENTIAL', ruleGroup: 'ICHIDAN', accuracy: 0.8 },
  ],
};

function DrillStub() {
  const round = (useLocation().state as { round: Round }).round;
  return <h1>Drilling {round.id}</h1>;
}

function renderHome() {
  const value: AuthContextValue = {
    state: { status: 'signedIn', user: learner, settings },
    signIn: vi.fn(),
    signOut: vi.fn(),
    updateSettings: vi.fn(),
    retry: vi.fn(),
  };
  const router = createMemoryRouter([
    { path: '/', Component: Home },
    { path: '/drill/:roundId', Component: DrillStub },
    { path: '/settings', element: <h1>Settings page</h1> },
    { path: '/progress', element: <h1>Progress page</h1> },
  ]);
  render(
    <AuthContext value={value}>
      <RouterProvider router={router} />
    </AuthContext>,
  );
  return router;
}

describe('Home', () => {
  it('greets the learner and shows the streak with its skips', async () => {
    mockFetch({ 'GET /progress': () => json(practised) });
    renderHome();

    expect(screen.getByRole('heading', { name: learner.username })).toBeInTheDocument();
    expect(await screen.findByText('1 day')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '2 skips left' })).toBeInTheDocument();
  });

  it('shows a zero streak without skips', async () => {
    mockFetch({ 'GET /progress': () => json(emptyProgress) });
    renderHome();

    expect(await screen.findByText('0 days')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /skip/ })).not.toBeInTheDocument();
  });

  it('lists the three weakest rule groups and links to all progress', async () => {
    mockFetch({ 'GET /progress': () => json(practised) });
    const router = renderHome();
    const user = userEvent.setup();

    const weakest = await screen.findByRole('region', { name: 'Weakest' });
    const rows = within(weakest).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'passive (受身形)ichidan20%',
      'te-form (て形)godan ぐ40%',
      'casual past (た形)godan く60%',
    ]);

    await user.click(within(weakest).getByRole('link', { name: 'All progress' }));
    expect(router.state.location.pathname).toBe('/progress');
  });

  it('asks for a first round before there is any practice', async () => {
    mockFetch({ 'GET /progress': () => json(emptyProgress) });
    renderHome();

    expect(await screen.findByText('Finish a round to see where to focus.')).toBeInTheDocument();
  });

  it('shows a loading state while progress loads', () => {
    mockFetch({ 'GET /progress': () => new Promise<Response>(() => {}) });
    renderHome();

    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.getByRole('button', { name: 'Start practice' })).toBeEnabled();
  });

  it('shows a failed progress load and loads again on "Try again"', async () => {
    let fail = true;
    mockFetch({ 'GET /progress': () => (fail ? apiError(503, 'down') : json(practised)) });
    renderHome();
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('region', { name: 'Weakest' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('starts a standard round and opens the drill', async () => {
    let release!: () => void;
    const fetchMock = mockFetch({
      'GET /progress': () => json(emptyProgress),
      'POST /drill/rounds': () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(json(standardRound));
        }),
    });
    const router = renderHome();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Start practice' }));
    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Contrast round' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Exam round' })).toBeDisabled();

    release();
    expect(
      await screen.findByRole('heading', { name: `Drilling ${standardRound.id}` }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/drill/${standardRound.id}`);
    expect(JSON.parse(String(fetchMock.mock.calls.at(-1)?.[1]?.body))).toEqual({
      mode: 'STANDARD',
    });
  });

  it.each([
    ['Contrast round', 'CONTRAST'],
    ['Exam round', 'EXAM'],
  ])('starts a round from "%s"', async (button, mode) => {
    const requested: unknown[] = [];
    mockFetch({
      'GET /progress': () => json(emptyProgress),
      'POST /drill/rounds': (body) => {
        requested.push(body);
        return json({ ...standardRound, mode });
      },
    });
    renderHome();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: button }));

    expect(await screen.findByRole('heading', { name: /Drilling/ })).toBeInTheDocument();
    expect(requested).toEqual([{ mode }]);
  });

  it('explains a round that cannot start with the current settings', async () => {
    mockFetch({
      'GET /progress': () => json(emptyProgress),
      'POST /drill/rounds': () => apiError(400, 'No verbs match your settings'),
    });
    const router = renderHome();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Start practice' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No verbs match your settings');
    expect(screen.getByRole('button', { name: 'Start practice' })).toBeEnabled();
    await user.click(screen.getByRole('link', { name: 'Change your settings' }));
    expect(router.state.location.pathname).toBe('/settings');
  });

  it('shows other start failures without the settings link', async () => {
    mockFetch({
      'GET /progress': () => json(emptyProgress),
      'POST /drill/rounds': () => apiError(500, 'boom'),
    });
    renderHome();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Exam round' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    expect(screen.queryByRole('link', { name: 'Change your settings' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exam round' })).toBeEnabled();
  });
});
