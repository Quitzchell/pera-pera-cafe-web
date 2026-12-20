import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Progress } from '@/api/types';
import { ProgressView } from '@/components/ProgressView';
import { emptyProgress } from '@/test/fixtures';

const practised: Progress = {
  totals: { attempts: 40, correct: 30, accuracy: 0.75, roundsFinished: 4, dueToday: 2 },
  streak: 3,
  streakSkipsLeft: 1,
  ruleGroups: [
    {
      form: 'PASSIVE',
      ruleGroup: 'ICHIDAN',
      attemptCount: 5,
      correctCount: 2,
      accuracy: 0.4,
      box: 0,
      dueAt: '2026-10-30T12:00:00.000Z',
      lastPracticedAt: '2026-10-28T12:00:00.000Z',
    },
    {
      form: 'TE',
      ruleGroup: 'GODAN_GU',
      attemptCount: 10,
      correctCount: 9,
      accuracy: 0.9,
      box: 3,
      dueAt: '2026-11-02T12:00:00.000Z',
      lastPracticedAt: '2026-10-29T12:00:00.000Z',
    },
  ],
};

function stats() {
  return Object.fromEntries(
    screen
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
  );
}

describe('ProgressView', () => {
  it('shows the totals and the streak with its skips', () => {
    render(<ProgressView progress={practised} />);

    expect(stats()).toEqual({
      Accuracy: '75%',
      Attempts: '40',
      'Rounds finished': '4',
      Streak: '3 days',
    });
    expect(screen.getByRole('img', { name: '1 skip left' })).toBeInTheDocument();
  });

  it('says "1 day" for a one-day streak', () => {
    render(<ProgressView progress={{ ...practised, streak: 1 }} />);
    expect(stats().Streak).toBe('1 day');
  });

  it('hides the streak skips while there is no streak', () => {
    render(<ProgressView progress={emptyProgress} />);

    expect(stats()).toMatchObject({ Accuracy: '0%', Streak: '0 days' });
    expect(screen.queryByRole('img', { name: /skip/ })).not.toBeInTheDocument();
  });

  it('asks for a first round before there is any practice', () => {
    render(<ProgressView progress={emptyProgress} />);

    expect(
      screen.getByText('No practice yet. Finish a round to see progress.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Weakest first' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('lists every rule group in order with accuracy, box and last practice', () => {
    render(<ProgressView progress={practised} />);

    expect(screen.getByRole('heading', { name: 'Weakest first' })).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /accuracy per form and rule group/i });
    const [, weakest, strongest] = within(table).getAllByRole('row');

    expect(
      within(weakest)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['passive (受身形)', 'ichidan', '40%(2/5)', '', 'Oct 28, 2026']);
    expect(within(weakest).getByRole('img', { name: 'Box 0 of 5' })).toBeInTheDocument();
    expect(within(strongest).getByRole('cell', { name: 'te-form (て形)' })).toBeInTheDocument();
    expect(within(strongest).getByText('90%')).toBeInTheDocument();
    expect(within(strongest).getByRole('img', { name: 'Box 3 of 5' })).toBeInTheDocument();
  });

  it('counts rule groups per box', () => {
    render(<ProgressView progress={practised} />);

    const boxes = screen.getByRole('list', { name: 'Rule groups per box' });
    expect(
      within(boxes).getByRole('listitem', { name: 'Box 0: 1 rule group' }),
    ).toBeInTheDocument();
    expect(
      within(boxes).getByRole('listitem', { name: 'Box 3: 1 rule group' }),
    ).toBeInTheDocument();
    expect(
      within(boxes).getByRole('listitem', { name: 'Box 5: 0 rule groups' }),
    ).toBeInTheDocument();
  });
});
