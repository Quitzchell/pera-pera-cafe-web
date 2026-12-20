import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import { emptyProgress, learner, settings } from '@/test/fixtures';
import { apiError, json, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

const signedOut = { 'GET /auth/me': () => apiError(401, 'Not signed in') };
const afterSignIn = {
  'GET /me/settings': () => json(settings),
  'GET /progress': () => json(emptyProgress),
};

async function signIn(username = learner.username) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Username'), username);
  await user.type(screen.getByLabelText('Password'), 'correct horse battery');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('SignIn', () => {
  it('signs in with the trimmed username and lands on the home page', async () => {
    const logins: unknown[] = [];
    mockFetch({
      ...signedOut,
      ...afterSignIn,
      'POST /auth/login': (body) => {
        logins.push(body);
        return json({ user: learner, csrfToken: 'csrf-1' });
      },
    });
    const router = renderApp('/sign-in');

    await signIn(`  ${learner.username} `);

    expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect(logins).toEqual([{ username: learner.username, password: 'correct horse battery' }]);
  });

  it('shows "Signing in…" while the request is in flight', async () => {
    let finish!: () => void;
    mockFetch({
      ...signedOut,
      ...afterSignIn,
      'POST /auth/login': () =>
        new Promise<Response>((resolve) => {
          finish = () => resolve(json({ user: learner, csrfToken: 'csrf-1' }));
        }),
    });
    renderApp('/sign-in');

    await signIn();

    expect(await screen.findByRole('button', { name: 'Signing in…' })).toBeDisabled();
    // Settle the action: React holds later transitions until a pending action ends.
    finish();
    expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
  });

  it('does not count rate limiting or network failures towards the wait hint', async () => {
    mockFetch({ ...signedOut, 'POST /auth/login': () => apiError(429, 'Too many') });
    renderApp('/sign-in');

    for (let i = 0; i < 3; i++) {
      await signIn();
      await screen.findByRole('button', { name: 'Sign in' });
    }

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many attempts, try again in a minute.',
    );
    expect(screen.queryByText(/wait a few minutes/)).not.toBeInTheDocument();
  });

  it('shows a network failure as a message', async () => {
    mockFetch({
      ...signedOut,
      'POST /auth/login': () => Promise.reject(new TypeError('Failed to fetch')),
    });
    renderApp('/sign-in');

    await signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server.');
  });

  it('sends a signed-in user straight to the home page', async () => {
    mockFetch({
      ...afterSignIn,
      'GET /auth/me': () => json(learner),
      'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
    });
    const router = renderApp('/sign-in');

    expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });
});
