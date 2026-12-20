import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AnswerInput } from '@/components/drill/AnswerInput';

type Props = ComponentProps<typeof AnswerInput>;

function Question(props: Props) {
  return (
    <>
      <span id="prompt-verb">泳ぐ</span>
      <h1 id="prompt-form">te-form</h1>
      <AnswerInput {...props} />
    </>
  );
}

function renderInput(overrides: Partial<Props> = {}) {
  const props: Props = {
    itemId: 'i1',
    locked: false,
    romaji: false,
    onSubmit: vi.fn(),
    onContinue: vi.fn(),
    ...overrides,
  };
  const { rerender } = render(<Question {...props} />);
  return {
    ...props,
    input: screen.getByRole('textbox', { name: '泳ぐ te-form' }),
    rerender: (next: Partial<Props>) => rerender(<Question {...props} {...next} />),
  };
}

describe('AnswerInput', () => {
  it('only enables Check once something is typed', async () => {
    const user = userEvent.setup();
    const { input } = renderInput();
    const check = screen.getByRole('button', { name: 'Check' });

    expect(input).toHaveFocus();
    expect(check).toBeDisabled();
    await user.type(input, '   ');
    expect(check).toBeDisabled();
    await user.type(input, 'およいで');
    expect(check).toBeEnabled();
  });

  it('submits the trimmed answer with Enter or the Check button', async () => {
    const user = userEvent.setup();
    const { input, onSubmit } = renderInput();

    await user.type(input, ' 泳いで {Enter}');
    expect(onSubmit).toHaveBeenLastCalledWith('泳いで');

    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(input).toHaveFocus();
  });

  it('does nothing on Enter when only spaces are typed', async () => {
    const user = userEvent.setup();
    const { input, onSubmit } = renderInput();

    await user.type(input, '  {Enter}');

    expect(onSubmit).not.toHaveBeenCalled();
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it.each([
    ['oyoide', 'Type the answer in Japanese, or turn on romaji input in Settings.'],
    ['ｏｙｏｉｄｅ', 'Type the answer in Japanese, or turn on romaji input in Settings.'],
    ['およいde', 'Type the answer in Japanese, or turn on romaji input in Settings.'],
    ['オヨイデ', 'Use hiragana or kanji, not katakana.'],
    ['およイで', 'Use hiragana or kanji, not katakana.'],
  ])('rejects %s with a hint instead of submitting', async (typed, hint) => {
    const user = userEvent.setup();
    const { input, onSubmit } = renderInput();

    await user.type(input, `${typed}{Enter}`);

    expect(onSubmit).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(hint);
    expect(input).toHaveValue(typed);

    // Editing the answer clears the hint.
    await user.type(input, '{Backspace}');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).not.toHaveAccessibleDescription();
  });

  it('accepts the long vowel mark, which is not katakana', async () => {
    const user = userEvent.setup();
    const { input, onSubmit } = renderInput();

    await user.type(input, 'コーヒー{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, 'すーぱー{Enter}');
    expect(onSubmit).toHaveBeenLastCalledWith('すーぱー');
  });

  describe('with romaji input', () => {
    it('says romaji is converted, until the answer is marked', () => {
      const { input, rerender } = renderInput({ romaji: true });
      expect(input).toHaveAccessibleDescription('Romaji is converted to kana');

      rerender({ locked: true, status: 'correct', continueLabel: 'Next' });
      expect(input).not.toHaveAccessibleDescription();
    });

    it.each([
      ['oyoide', 'およいで'],
      ['OYOIDE', 'およいで'],
      ['kanji', 'かんじ'],
      ['honn', 'ほん'],
      ['kitte', 'きって'],
      ['su-pa-', 'すーぱー'],
    ])('converts %s to %s as you type', async (typed, kana) => {
      const user = userEvent.setup();
      const { input, onSubmit } = renderInput({ romaji: true });

      await user.type(input, typed);
      expect(input).toHaveValue(kana);

      await user.keyboard('{Enter}');
      expect(onSubmit).toHaveBeenCalledWith(kana);
    });

    it('keeps a trailing n while typing and submits it as ん', async () => {
      const user = userEvent.setup();
      const { input, onSubmit } = renderInput({ romaji: true });

      await user.type(input, 'yon');
      expect(input).toHaveValue('よn');

      await user.keyboard('{Enter}');
      expect(onSubmit).toHaveBeenCalledWith('よん');
    });

    it('lets kana typed with an IME through unchanged', async () => {
      const user = userEvent.setup();
      const { input, onSubmit } = renderInput({ romaji: true });

      await user.type(input, '泳いで{Enter}');
      expect(onSubmit).toHaveBeenCalledWith('泳いで');
    });

    it("hints when some letters aren't romaji", async () => {
      const user = userEvent.setup();
      const { input, onSubmit } = renderInput({ romaji: true });

      await user.type(input, 'oyoq{Enter}');

      expect(onSubmit).not.toHaveBeenCalled();
      expect(input).toHaveAttribute('aria-invalid', 'true');
      expect(input).toHaveAccessibleDescription(
        "Some letters aren't valid romaji. Romaji is converted to kana",
      );
    });
  });

  it('does not submit from the Check button while the IME is composing', () => {
    const { input, onSubmit } = renderInput();

    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: 'およいで' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.compositionEnd(input);
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(onSubmit).toHaveBeenCalledWith('およいで');
  });

  it('continues with Enter or the continue button once locked', async () => {
    const user = userEvent.setup();
    const { input, onSubmit, onContinue } = renderInput({
      locked: true,
      status: 'wrong',
      continueLabel: 'Next',
    });

    expect(input).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Check' })).not.toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(onContinue).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onContinue).toHaveBeenCalledTimes(2);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('disables the continue button while finishing', () => {
    renderInput({ locked: true, continueLabel: 'Finishing…', continueDisabled: true });
    expect(screen.getByRole('button', { name: 'Finishing…' })).toBeDisabled();
  });

  it('keeps Check disabled and ignores Enter while an answer is being checked', async () => {
    const user = userEvent.setup();
    const { input, onSubmit, onContinue, rerender } = renderInput();

    await user.type(input, 'およいで');
    rerender({ locked: true });

    expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled();
    fireEvent.submit(input.closest('form')!);
    expect(onSubmit).not.toHaveBeenCalled();
    // Locked without a result: Enter goes to onContinue, which the parent ignores.
    await user.keyboard('{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onContinue).toHaveBeenCalledOnce();
  });

  it('clears the answer and any hint when the item changes', async () => {
    const user = userEvent.setup();
    const { input, rerender } = renderInput();

    await user.type(input, 'oyoide{Enter}');
    expect(input).toHaveAttribute('aria-invalid', 'true');

    rerender({ itemId: 'i2' });

    expect(screen.getByRole('textbox')).toBe(input);
    expect(input).toHaveValue('');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveFocus();
  });
});
