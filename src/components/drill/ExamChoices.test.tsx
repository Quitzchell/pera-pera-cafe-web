import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExamChoices } from '@/components/drill/ExamChoices';

const choices = ['およんで', 'およいで', 'およって'];

describe('ExamChoices', () => {
  it('lists each choice with its number key and reports the one picked', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<ExamChoices choices={choices} disabled={false} onPick={onPick} />);

    const buttons = within(screen.getByRole('group', { name: 'Choices' })).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual([
      '1およんで',
      '2およいで',
      '3およって',
    ]);
    expect(buttons.map((button) => button.getAttribute('aria-keyshortcuts'))).toEqual([
      '1',
      '2',
      '3',
    ]);

    await user.click(screen.getByRole('button', { name: /およいで/ }));
    expect(onPick).toHaveBeenCalledWith('およいで');
  });

  it('cannot be picked while disabled', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<ExamChoices choices={choices} disabled onPick={onPick} />);

    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /およいで/ }));
    expect(onPick).not.toHaveBeenCalled();
  });

  it('marks the right answer and a wrong pick once answered', () => {
    render(
      <ExamChoices
        choices={choices}
        disabled
        picked="およんで"
        expectedKana="およいで"
        onPick={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /およんで.*your answer/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /およいで.*correct answer/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /およって/ })).not.toHaveAccessibleName(/answer/);
  });

  it('marks only the right answer when it was picked', () => {
    render(
      <ExamChoices
        choices={choices}
        disabled
        picked="およいで"
        expectedKana="およいで"
        onPick={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('correct answer')).toBeInTheDocument();
    expect(screen.queryByLabelText('your answer')).not.toBeInTheDocument();
  });

  it('marks nothing before the answer comes back', () => {
    render(<ExamChoices choices={choices} disabled picked="およんで" onPick={vi.fn()} />);

    expect(screen.queryByLabelText('correct answer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('your answer')).not.toBeInTheDocument();
  });
});
