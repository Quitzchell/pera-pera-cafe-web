import { screen, waitFor } from '@testing-library/react';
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

const signedIn = {
  'GET /auth/me': () => json(learner),
  'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
  'GET /me/settings': () => json(settings),
  'GET /progress': () => json(emptyProgress),
};

describe('AuthProvider', () => {
  it('signs out and sends the user to sign in', async () => {
    const fetchMock = mockFetch({
      ...signedIn,
      'POST /auth/logout': () => new Response(null, { status: 204 }),
    });
    const router = renderApp('/');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
    const logout = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(new Headers(logout?.[1]?.headers).get('X-CSRF-Token')).toBe('csrf-1');
  });

  it('stays signed in and says so when the server cannot sign out', async () => {
    mockFetch({ ...signedIn, 'POST /auth/logout': () => apiError(500, 'Boom') });
    const router = renderApp('/');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't sign out, so you're still signed in. Try again.",
    );
    expect(router.state.location.pathname).toBe('/');
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('signs out when the session had already ended', async () => {
    mockFetch({ ...signedIn, 'POST /auth/logout': () => apiError(401, 'Not signed in') });
    const router = renderApp('/');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
  });

  it('saves a settings change through the API', async () => {
    const patches: unknown[] = [];
    mockFetch({
      ...signedIn,
      'PATCH /me/settings': (body) => {
        patches.push(body);
        return json({ ...settings, ...(body as object) });
      },
    });
    renderApp('/settings');
    const user = userEvent.setup();

    const romaji = await screen.findByRole('checkbox', { name: /romaji input/i });
    await user.click(romaji);

    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    expect(patches).toEqual([{ romajiInput: true }]);
    expect(romaji).toBeChecked();
  });

  it("stores the browser's time zone when the saved one differs", async () => {
    const patches: unknown[] = [];
    mockFetch({
      ...signedIn,
      'GET /me/settings': () => json({ ...settings, timeZone: 'Nowhere/Else' }),
      'PATCH /me/settings': (body) => {
        patches.push(body);
        return json({ ...settings, ...(body as object) });
      },
    });
    renderApp('/');

    expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
    expect(patches).toEqual([{ timeZone: settings.timeZone }]);
  });

  it('still signs in when storing the time zone fails', async () => {
    mockFetch({
      ...signedIn,
      'GET /me/settings': () => json({ ...settings, timeZone: 'Nowhere/Else' }),
      'PATCH /me/settings': () => apiError(500, 'boom'),
    });
    renderApp('/');

    expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
  });

  it('shows a failed session check and checks again on "Try again"', async () => {
    let fail = true;
    const fetchMock = mockFetch({
      ...signedIn,
      'GET /auth/me': () => (fail ? apiError(503, 'down') : json(learner)),
    });
    renderApp('/');
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong on our side. Please try again.',
    );
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/auth/me'))).toHaveLength(
        2,
      ),
    );
  });

  it('shows the error when loading settings fails after the session check', async () => {
    mockFetch({ ...signedIn, 'GET /me/settings': () => apiError(500, 'boom') });
    renderApp('/');

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
