import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Feedback } from '@/components/drill/Feedback';
import { correctTe } from '@/test/fixtures';

describe('Feedback', () => {
  it('shows a correct answer with its reading and rule', () => {
    render(<Feedback result={correctTe} />);

    expect(screen.getByText('Correct')).toBeInTheDocument();
    expect(screen.getByText('Answer')).toBeInTheDocument();
    expect(screen.getByText('泳いで')).toBeInTheDocument();
    expect(screen.getByText('およいで')).toBeInTheDocument();
    expect(screen.getByText('ぐ → いで (泳ぐ → 泳いで)')).toBeInTheDocument();
  });

  it('says "Not quite" and shows the note for a wrong answer', () => {
    render(<Feedback result={{ ...correctTe, isCorrect: false, note: 'Watch the voiced ぐ.' }} />);

    expect(screen.getByText('Not quite')).toBeInTheDocument();
    expect(screen.queryByText('Correct')).not.toBeInTheDocument();
    expect(screen.getByText('Watch the voiced ぐ.')).toBeInTheDocument();
  });

  it('shows the reading only when it differs from the answer', () => {
    render(
      <Feedback result={{ ...correctTe, expected: { kanji: 'みられる', kana: 'みられる' } }} />,
    );

    expect(screen.getAllByText('みられる')).toHaveLength(1);
  });

  it('keeps the answer for screen readers when the choices already show it', () => {
    render(<Feedback result={{ ...correctTe, isCorrect: false }} showAnswer={false} />);

    expect(screen.queryByText('Answer')).not.toBeInTheDocument();
    expect(screen.queryByText('およいで')).not.toBeInTheDocument();
    expect(screen.getByText(/^Not quite/)).toHaveTextContent('Not quite. 泳いで');
    expect(screen.getByText('ぐ → いで (泳ぐ → 泳いで)')).toBeInTheDocument();
  });
});
