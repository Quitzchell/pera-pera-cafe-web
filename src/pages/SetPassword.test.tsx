import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import { apiError, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

const signedOut = { 'GET /auth/me': () => apiError(401, 'Not signed in') };
const ok = () => new Response(null, { status: 204 });
const password = 'a-brand-new-password';

async function fillIn(confirmation = password) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('New password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirmation);
  return user;
}

const flows = [
  {
    name: 'accept invite',
    path: '/invite/invite-token',
    title: 'Choose a password',
    button: 'Set password',
    check: 'POST /auth/check-invite',
    save: 'POST /auth/accept-invite',
    notice: 'Your password is set. Sign in to start practising.',
  },
  {
    name: 'reset password',
    path: '/reset/reset-token',
    title: 'Reset your password',
    button: 'Reset password',
    check: 'POST /auth/check-reset',
    save: 'POST /auth/reset-password',
    notice: 'Your password has been reset. Sign in with your new password.',
  },
];

describe.each(flows)('$name', ({ path, title, button, check, save, notice }) => {
  const token = path.split('/').at(-1);

  it('checks the link, saves the password and sends the user to sign in', async () => {
    const checked: unknown[] = [];
    const saved: unknown[] = [];
    mockFetch({
      ...signedOut,
      [check]: (body) => {
        checked.push(body);
        return ok();
      },
      [save]: (body) => {
        saved.push(body);
        return ok();
      },
    });
    const router = renderApp(path);

    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
      'At least 12 characters.',
    );
    const user = await fillIn();
    await user.click(screen.getByRole('button', { name: button }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(notice);
    expect(router.state.location.pathname).toBe('/sign-in');
    expect(checked).toEqual([{ token }]);
    expect(saved).toEqual([{ token, password }]);
  });

  it('refuses passwords that do not match without saving', async () => {
    const fetchMock = mockFetch({ ...signedOut, [check]: ok });
    renderApp(path);

    const user = await fillIn('a-different-password');
    await user.click(screen.getByRole('button', { name: button }));

    expect(await screen.findByRole('alert')).toHaveTextContent("The passwords don't match.");
    expect(screen.getByLabelText('New password')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContainEqual(
      expect.stringContaining(save.split(' ')[1]),
    );
  });

  it('shows why the server refused the password and keeps the form', async () => {
    mockFetch({
      ...signedOut,
      [check]: ok,
      [save]: () => apiError(400, 'Password is too common'),
    });
    const router = renderApp(path);

    const user = await fillIn();
    await user.click(screen.getByRole('button', { name: button }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Password is too common');
    expect(screen.getByRole('button', { name: button })).toBeEnabled();
    expect(router.state.location.pathname).toBe(path);
  });

  it('shows "Saving…" while the password is saved', async () => {
    let finish!: () => void;
    mockFetch({
      ...signedOut,
      [check]: ok,
      [save]: () => new Promise<Response>((resolve) => (finish = () => resolve(ok()))),
    });
    renderApp(path);

    const user = await fillIn();
    await user.click(screen.getByRole('button', { name: button }));

    expect(await screen.findByRole('button', { name: 'Saving…' })).toBeDisabled();
    // Settle the action: React holds later transitions until a pending action ends.
    finish();
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('checks the link again on "Try again" after a failed check', async () => {
    let fail = true;
    mockFetch({ ...signedOut, [check]: () => (fail ? apiError(503, 'down') : ok()) });
    renderApp(path);
    const user = userEvent.setup();

    await screen.findByRole('alert');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByLabelText('New password')).toBeInTheDocument();
  });

  it('links back to sign in', async () => {
    mockFetch({ ...signedOut, [check]: ok });
    const router = renderApp(path);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('link', { name: 'Back to sign in' }));

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');
  });
});
