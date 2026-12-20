import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import type { Round, RoundSummary, Settings } from '@/api/types';
import { correctTe, emptyProgress, learner, settings, standardRound } from '@/test/fixtures';
import { apiError, json, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

function summaryOf(round: Round): RoundSummary {
  return {
    id: round.id,
    mode: round.mode,
    startedAt: round.startedAt,
    finishedAt: '2026-10-29T10:05:00.000Z',
    total: round.items.length,
    answered: round.items.length,
    correct: round.items.length,
    mistakes: [],
  };
}

type Handlers = Parameters<typeof mockFetch>[0];

function handlersFor(round: Round, overrides: Handlers = {}, userSettings: Settings = settings) {
  const answers = Object.fromEntries(
    round.items.map((item) => [
      `POST /drill/rounds/${round.id}/items/${item.id}/answer`,
      () => json(correctTe),
    ]),
  );
  return mockFetch({
    'GET /auth/me': () => json(learner),
    'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
    'GET /me/settings': () => json(userSettings),
    'GET /progress': () => json(emptyProgress),
    'POST /drill/rounds': () => json(round, 201),
    [`POST /drill/rounds/${round.id}/finish`]: () => json(summaryOf(round)),
    ...answers,
    ...overrides,
  });
}

/** Starts a round from Home, the way a learner gets to the drill. */
async function startFromHome(user: ReturnType<typeof userEvent.setup>) {
  const router = renderApp('/');
  await user.click(await screen.findByRole('button', { name: 'Start practice' }));
  expect(await screen.findByRole('heading', { name: 'te-form (て形)' })).toBeInTheDocument();
  return router;
}

async function answerAll(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole('textbox'), 'およいで{Enter}');
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  await user.type(screen.getByRole('textbox'), 'みられる{Enter}');
}

describe('Drill', () => {
  it('runs a round started from Home through to its summary', async () => {
    const user = userEvent.setup();
    const round = { ...standardRound, id: 'flow' };
    const fetchMock = handlersFor(round);
    const router = await startFromHome(user);

    expect(router.state.location.pathname).toBe('/drill/flow');
    expect(screen.getByRole('link', { name: 'Quit round' })).toBeInTheDocument();

    await answerAll(user);
    await user.click(await screen.findByRole('button', { name: 'See results' }));

    expect(await screen.findByRole('heading', { name: '2/2' })).toBeInTheDocument();
    expect(screen.getByText('No mistakes. よくできました！')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/rounds/flow/summary');
    // The summary comes with the navigation, so finishing is asked only once.
    const finishCalls = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/finish'));
    expect(finishCalls).toHaveLength(1);

    // A finished round can't be reopened.
    await router.navigate('/drill/flow', { state: { round } });
    expect(
      await screen.findByRole('heading', { name: "This round can't be resumed" }),
    ).toBeInTheDocument();
  });

  it('shows Finishing… while the round is being finished, and the error if it fails', async () => {
    const user = userEvent.setup();
    const round = { ...standardRound, id: 'finish-fails' };
    let respond: (response: Response) => void = () => {};
    handlersFor(round, {
      'POST /drill/rounds/finish-fails/finish': () => new Promise((resolve) => (respond = resolve)),
    });
    const router = await startFromHome(user);

    await answerAll(user);
    await user.click(await screen.findByRole('button', { name: 'See results' }));
    expect(screen.getByRole('button', { name: 'Finishing…' })).toBeDisabled();

    respond(apiError(503, 'Unavailable'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );
    expect(screen.getByRole('button', { name: 'See results' })).toBeEnabled();
    expect(router.state.location.pathname).toBe('/drill/finish-fails');
  });

  it('asks before leaving a round, and ends it on leaving', async () => {
    const user = userEvent.setup();
    const round = { ...standardRound, id: 'quit' };
    handlersFor(round);
    const router = await startFromHome(user);

    await user.click(screen.getByRole('link', { name: 'Quit round' }));
    expect(screen.getByRole('dialog', { name: 'Leave this round?' })).toHaveTextContent(
      "Your answers so far are saved, but the round can't be continued later.",
    );
    await user.click(screen.getByRole('button', { name: 'Keep practising' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/drill/quit');

    await user.click(screen.getByRole('link', { name: 'Quit round' }));
    await user.click(screen.getByRole('button', { name: 'Leave round' }));
    expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');

    await router.navigate('/drill/quit', { state: { round } });
    expect(
      await screen.findByRole('heading', { name: "This round can't be resumed" }),
    ).toBeInTheDocument();
  });

  it('warns before the page is closed mid-round', async () => {
    const user = userEvent.setup();
    handlersFor({ ...standardRound, id: 'unload' });
    await startFromHome(user);

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('uses the learner’s romaji setting', async () => {
    const user = userEvent.setup();
    handlersFor({ ...standardRound, id: 'romaji' }, {}, { ...settings, romajiInput: true });
    await startFromHome(user);

    expect(screen.getByRole('textbox')).toHaveAccessibleDescription('Romaji is converted to kana');
  });

  it('offers to finish a round that was open before a reload', async () => {
    const user = userEvent.setup();
    const round = { ...standardRound, id: 'reloaded' };
    let fail = true;
    handlersFor(round, {
      'POST /drill/rounds/reloaded/finish': () =>
        fail ? apiError(503, 'Unavailable') : json(summaryOf(round)),
    });
    const router = renderApp('/drill/reloaded');

    expect(
      await screen.findByRole('heading', { name: "This round can't be resumed" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');

    // Nothing to lose here, so closing the page doesn't warn.
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Finish and see results' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );

    fail = false;
    await user.click(screen.getByRole('button', { name: 'Finish and see results' }));
    expect(await screen.findByRole('heading', { name: '2/2' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/rounds/reloaded/summary');
  });
});
