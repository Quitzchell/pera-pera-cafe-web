import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import { emptyProgress, learner, settings } from '@/test/fixtures';
import { json, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

it('shows "page not found" for an unknown address, with a way home', async () => {
  mockFetch({
    'GET /auth/me': () => json(learner),
    'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
    'GET /me/settings': () => json(settings),
    'GET /progress': () => json(emptyProgress),
  });
  const router = renderApp('/no-such-page');
  const user = userEvent.setup();

  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Go home' }));

  expect(await screen.findByRole('button', { name: 'Start practice' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/');
});
