import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Round, RoundSummary as Summary } from '@/api/types';
import { endRound, isRoundLive } from '@/hooks/useStartRound';
import { RoundSummary } from '@/pages/drill/RoundSummary';
import { examRound, standardRound } from '@/test/fixtures';
import { apiError, json, mockFetch } from '@/test/mockFetch';

afterEach(() => {
  vi.unstubAllGlobals();
  // The live-round set is module state; reset it so test order doesn't matter.
  endRound(standardRound.id);
  endRound(examRound.id);
});

const summary: Summary = {
  id: 'r1',
  mode: 'STANDARD',
  startedAt: '2026-10-29T10:00:00.000Z',
  finishedAt: '2026-10-29T10:05:00.000Z',
  total: 2,
  answered: 2,
  correct: 1,
  mistakes: [
    {
      itemId: 'i2',
      position: 1,
      verb: { dictionaryForm: '見る', reading: 'みる', meaning: 'to see' },
      form: 'PASSIVE',
      answer: 'みれる',
      expected: { kanji: '見られる', kana: 'みられる' },
      ruleHint: 'る → られる',
    },
  ],
};

function DrillStub() {
  const round = (useLocation().state as { round: Round }).round;
  return <h1>Drilling {round.id}</h1>;
}

function renderSummary(state?: { summary: Summary }) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <h1>Home page</h1> },
      { path: '/rounds/:roundId/summary', Component: RoundSummary },
      { path: '/drill/:roundId', Component: DrillStub },
    ],
    { initialEntries: [{ pathname: '/rounds/r1/summary', state }] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('RoundSummary', () => {
  it('shows the summary passed from the round without asking again', () => {
    const fetchMock = mockFetch({});
    renderSummary({ summary });

    expect(screen.getByText('Standard round')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('1/2');
    expect(screen.getByText('1 mistake')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lists each mistake with the right answer, what was written and the rule', () => {
    mockFetch({});
    renderSummary({ summary });

    const mistakes = screen.getByRole('region', { name: 'Mistakes' });
    const [mistake] = within(mistakes).getAllByRole('listitem');
    expect(mistake).toHaveTextContent('見る → passive (受身形) · to see');
    expect(mistake).toHaveTextContent('Correct見られるみられる');
    expect(mistake).toHaveTextContent('You wroteみれる');
    expect(mistake).toHaveTextContent('Ruleる → られる');
  });

  it('leaves out the reading when the answer is all kana', () => {
    mockFetch({});
    const kanaOnly = summary.mistakes.map((mistake) => ({
      ...mistake,
      expected: { kanji: 'みられる', kana: 'みられる' },
    }));
    renderSummary({ summary: { ...summary, mistakes: kanaOnly } });

    expect(screen.getAllByText('みられる')).toHaveLength(1);
  });

  it.each([
    [{ correct: 2, mistakes: [] }, 'No mistakes. よくできました！'],
    [{ total: 5, answered: 2 }, '1 mistake, 3 unanswered'],
    [{ total: 3, answered: 1, correct: 1, mistakes: [] }, '0 mistakes, 2 unanswered'],
  ])('sums up the round as "%s"', (changes, line) => {
    mockFetch({});
    const changed = { ...summary, ...changes };
    renderSummary({ summary: changed });

    expect(screen.getByText(line)).toBeInTheDocument();
    if (changed.mistakes.length === 0) {
      expect(screen.queryByRole('region', { name: 'Mistakes' })).not.toBeInTheDocument();
    }
  });

  it('counts several mistakes in the plural', () => {
    mockFetch({});
    const second = { ...summary.mistakes[0], itemId: 'i3', position: 2 };
    renderSummary({
      summary: { ...summary, total: 3, answered: 3, mistakes: [...summary.mistakes, second] },
    });

    expect(screen.getByText('2 mistakes')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('fetches the summary again after a reload', async () => {
    const fetchMock = mockFetch({
      'POST /drill/rounds/r1/finish': () => json({ ...summary, mode: 'EXAM' }),
    });
    renderSummary();

    expect(await screen.findByText('Exam round')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('ignores a summary passed for a different round', async () => {
    mockFetch({ 'POST /drill/rounds/r1/finish': () => json(summary) });
    renderSummary({ summary: { ...summary, id: 'r9', correct: 0 } });

    expect(await screen.findByRole('heading', { name: '1/2' })).toBeInTheDocument();
  });

  it('offers to try again when the summary cannot be loaded', async () => {
    const user = userEvent.setup();
    let fail = true;
    mockFetch({
      'POST /drill/rounds/r1/finish': () => (fail ? apiError(503, 'Unavailable') : json(summary)),
    });
    renderSummary();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: '1/2' })).toBeInTheDocument();
  });

  it('shows a missing round as not found', async () => {
    mockFetch({ 'POST /drill/rounds/r1/finish': () => apiError(404, 'Round not found') });
    renderSummary();

    expect(await screen.findByRole('heading', { name: 'Not found' })).toBeInTheDocument();
    expect(screen.getByText('Round not found')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('starts another round of the same mode', async () => {
    const user = userEvent.setup();
    let resolveStart: (response: Response) => void = () => {};
    const fetchMock = mockFetch({
      'POST /drill/rounds': () => new Promise((resolve) => (resolveStart = resolve)),
    });
    const router = renderSummary({ summary: { ...summary, mode: 'EXAM' } });

    const another = screen.getByRole('button', { name: 'Another round' });
    expect(another).toHaveFocus();
    await user.click(another);

    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ mode: 'EXAM' });
    expect(isRoundLive('r3')).toBe(false);

    resolveStart(json(examRound, 201));
    expect(await screen.findByRole('heading', { name: 'Drilling r3' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/drill/r3');
    expect(isRoundLive('r3')).toBe(true);
  });

  it('shows why another round could not start and lets you retry', async () => {
    const user = userEvent.setup();
    let fail = true;
    mockFetch({
      'POST /drill/rounds': () =>
        fail ? apiError(400, 'No verbs match your settings.') : json(standardRound, 201),
    });
    renderSummary({ summary });

    await user.click(screen.getByRole('button', { name: 'Another round' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No verbs match your settings.');

    fail = false;
    await user.click(screen.getByRole('button', { name: 'Another round' }));
    expect(await screen.findByRole('heading', { name: 'Drilling r1' })).toBeInTheDocument();
  });

  it('links back home', async () => {
    const user = userEvent.setup();
    mockFetch({});
    renderSummary({ summary });

    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(screen.getByRole('heading', { name: 'Home page' })).toBeInTheDocument();
  });
});
