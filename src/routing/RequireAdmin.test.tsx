import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import type { User } from '@/api/types';
import { learner, settings } from '@/test/fixtures';
import { json, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

const admin: User = { ...learner, id: 'a1', username: 'mitsu', role: 'ADMIN' };

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

function signInAs(user: User) {
  return mockFetch({
    'GET /auth/me': () => json(user),
    'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
    'GET /me/settings': () => json(settings),
    'GET /admin/users': () => json([admin, learner]),
    'GET /admin/verbs': () => json([]),
  });
}

describe('RequireAdmin', () => {
  it('refuses a learner without asking the API for admin data', async () => {
    const fetchMock = signInAs(learner);
    renderApp('/admin/verbs');

    expect(await screen.findByRole('heading', { name: 'Not allowed' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Admin' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringContaining('/admin/'),
    );
  });

  it('lets an admin in, starting on the users section', async () => {
    signInAs(admin);
    const router = renderApp('/admin');

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/users');
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    expect(within(nav).getByRole('link', { name: 'Users' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('moves between admin sections from the admin navigation', async () => {
    signInAs(admin);
    const router = renderApp('/admin/users');
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: 'Users' });
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    await user.click(within(nav).getByRole('link', { name: 'Verbs' }));

    expect(await screen.findByRole('heading', { name: 'Verbs' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/verbs');
    expect(within(nav).getByRole('link', { name: 'Verbs' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});
