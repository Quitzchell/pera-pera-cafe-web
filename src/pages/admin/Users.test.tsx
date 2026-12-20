import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import type { User } from '@/api/types';
import { learner, settings } from '@/test/fixtures';
import { apiError, json, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

const admin: User = { ...learner, id: 'a1', username: 'mitsu', role: 'ADMIN' };
const active: User = { ...learner, lastActiveAt: '2026-10-28T09:30:00.000Z' };
const invited: User = { ...learner, id: 'u2', username: 'kenji', status: 'INVITED' };
const disabled: User = { ...learner, id: 'u3', username: 'hana', status: 'DISABLED' };

const expiresAt = '2026-11-05T12:00:00.000Z';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

function renderUsers(handlers: Parameters<typeof mockFetch>[0] = {}) {
  const fetchMock = mockFetch({
    'GET /auth/me': () => json(admin),
    'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
    'GET /me/settings': () => json(settings),
    'GET /admin/users': () => json([admin, active, invited, disabled]),
    ...handlers,
  });
  renderApp('/admin/users');
  return fetchMock;
}

function row(username: string) {
  const item = screen
    .getAllByRole('listitem')
    .find((li) => within(li).queryByText(username, { exact: true }));
  if (!item) throw new Error(`No row for ${username}`);
  return item;
}

async function openActions(username: string) {
  const user = userEvent.setup();
  await screen.findByText(username, { exact: true });
  await user.click(within(row(username)).getByRole('button', { name: 'More' }));
  return user;
}

describe('Users', () => {
  it('lists every user with their status and last activity', async () => {
    renderUsers();

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(within(row('mitsu')).getByText('Admin')).toBeInTheDocument();
    expect(within(row('aiko')).getByText('Active')).toBeInTheDocument();
    expect(within(row('aiko')).getByText(/^Last active: Oct 28, 2026/)).toBeInTheDocument();
    expect(within(row('kenji')).getByText('Invited')).toBeInTheDocument();
    expect(within(row('kenji')).getByText('Last active: never')).toBeInTheDocument();
    expect(within(row('hana')).getByText('Disabled')).toBeInTheDocument();
    expect(within(row('kenji')).getByRole('link', { name: 'Progress' })).toHaveAttribute(
      'href',
      '/admin/users/u2/progress',
    );
  });

  it('shows the extra actions only after "More" is pressed', async () => {
    renderUsers();
    await screen.findByText('aiko');
    const more = within(row('aiko')).getByRole('button', { name: 'More' });

    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(within(row('aiko')).queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument();

    await userEvent.setup().click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(within(row('aiko')).getByRole('button', { name: 'Disable' })).toBeVisible();
  });

  it('does not let an admin disable or delete themselves', async () => {
    renderUsers();
    await openActions('mitsu');

    const mine = row('mitsu');
    expect(within(mine).getByText("You can't disable or delete yourself.")).toBeInTheDocument();
    expect(within(mine).queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument();
    expect(within(mine).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(within(mine).getByRole('button', { name: 'Reset link' })).toBeInTheDocument();
  });

  it('invites a learner and shows the invite link to copy', async () => {
    const kaito: User = { ...invited, id: 'u4', username: 'kaito' };
    const fetchMock = renderUsers({
      'POST /admin/users': () =>
        json({ user: kaito, link: 'http://localhost/invite/token-1', expiresAt }, 201),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Invite learner' }));
    const dialog = screen.getByRole('dialog', { name: 'Invite a learner' });
    await user.type(within(dialog).getByLabelText('Username'), 'Kaito');
    expect(within(dialog).getByLabelText('Username')).toHaveValue('kaito');
    await user.click(within(dialog).getByRole('button', { name: 'Create user' }));

    const link = await within(dialog).findByRole('textbox', { name: 'Invite link for kaito' });
    expect(link).toHaveValue('http://localhost/invite/token-1');
    expect(within(dialog).getByText(/^Expires Nov 5, 2026/)).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST') ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({ username: 'kaito' });

    await user.click(within(dialog).getByRole('button', { name: 'Copy' }));
    expect(within(dialog).getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(within(dialog).getByText('Link copied to clipboard')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('http://localhost/invite/token-1');

    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(row('kaito')).getByText('Invited')).toBeInTheDocument();
  });

  it('keeps the invite form open with the error when the username is refused', async () => {
    renderUsers({ 'POST /admin/users': () => apiError(409, 'Username is already taken') });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Invite learner' }));
    const dialog = screen.getByRole('dialog', { name: 'Invite a learner' });
    await user.type(within(dialog).getByLabelText('Username'), 'aiko');
    await user.click(within(dialog).getByRole('button', { name: 'Create user' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Username is already taken');
    expect(within(dialog).getByRole('button', { name: 'Create user' })).toBeEnabled();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Invite learner' }));
    expect(screen.getByLabelText('Username')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('issues a reset link for an active user', async () => {
    renderUsers({
      'POST /admin/users/u1/reset-link': () =>
        json({ link: 'http://localhost/reset/token-2', expiresAt }),
    });
    const user = await openActions('aiko');

    await user.click(within(row('aiko')).getByRole('button', { name: 'Reset link' }));

    const dialog = await screen.findByRole('dialog', { name: 'Reset link for aiko' });
    expect(within(dialog).getByRole('textbox', { name: 'Reset link for aiko' })).toHaveValue(
      'http://localhost/reset/token-2',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('issues a new invite link for a user who has not accepted yet', async () => {
    renderUsers({
      'POST /admin/users/u2/reset-link': () =>
        json({ link: 'http://localhost/invite/token-3', expiresAt }),
    });
    const user = await openActions('kenji');

    await user.click(within(row('kenji')).getByRole('button', { name: 'New invite link' }));

    const dialog = await screen.findByRole('dialog', { name: 'New invite link for kenji' });
    expect(within(dialog).getByRole('textbox')).toHaveValue('http://localhost/invite/token-3');
  });

  it('offers no reset link for a disabled user', async () => {
    renderUsers();
    await openActions('hana');

    expect(within(row('hana')).queryByRole('button', { name: /link/ })).not.toBeInTheDocument();
  });

  it('disables and re-enables a user', async () => {
    const fetchMock = renderUsers({
      'PATCH /admin/users/u1': (body) =>
        json({
          ...active,
          status: (body as { disabled: boolean }).disabled ? 'DISABLED' : 'ACTIVE',
        }),
    });
    const user = await openActions('aiko');

    await user.click(within(row('aiko')).getByRole('button', { name: 'Disable' }));
    expect(await within(row('aiko')).findByText('Disabled')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringContaining('/admin/users/u1'),
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ disabled: true }) }),
    );

    await user.click(within(row('aiko')).getByRole('button', { name: 'Enable' }));
    expect(await within(row('aiko')).findByText('Active')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringContaining('/admin/users/u1'),
      expect.objectContaining({ body: JSON.stringify({ disabled: false }) }),
    );
  });

  it('shows the error when an action fails', async () => {
    renderUsers({ 'PATCH /admin/users/u1': () => apiError(400, 'Cannot disable this user') });
    const user = await openActions('aiko');

    await user.click(within(row('aiko')).getByRole('button', { name: 'Disable' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot disable this user');
    expect(within(row('aiko')).getByText('Active')).toBeInTheDocument();
    expect(within(row('aiko')).getByRole('button', { name: 'Disable' })).toBeEnabled();
  });

  it('asks for confirmation before deleting, and cancelling keeps the user', async () => {
    const deleteUser = vi.fn(() => new Response(null, { status: 204 }));
    renderUsers({ 'DELETE /admin/users/u2': deleteUser });
    const user = await openActions('kenji');

    await user.click(within(row('kenji')).getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete kenji?' });
    expect(dialog).toHaveTextContent('This permanently removes kenji and all of their progress.');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(deleteUser).not.toHaveBeenCalled();
    expect(screen.getByText('kenji', { exact: true })).toBeInTheDocument();
  });

  it('shows a failed delete inside the dialog and clears it on cancel', async () => {
    renderUsers({ 'DELETE /admin/users/u2': () => apiError(409, 'kenji has an open round') });
    const user = await openActions('kenji');

    await user.click(within(row('kenji')).getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete kenji?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete user' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('kenji has an open round');
    expect(within(dialog).getByRole('button', { name: 'Delete user' })).toBeEnabled();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('kenji', { exact: true })).toBeInTheDocument();
  });

  it('deletes a user once confirmed', async () => {
    const deleteUser = vi.fn(() => new Response(null, { status: 204 }));
    renderUsers({ 'DELETE /admin/users/u2': deleteUser });
    const user = await openActions('kenji');

    await user.click(within(row('kenji')).getByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete kenji?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete user' }));

    await vi.waitFor(() => expect(deleteUser).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('kenji', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText('aiko', { exact: true })).toBeInTheDocument();
  });

  it('offers a retry when the user list cannot load', async () => {
    let fail = true;
    renderUsers({
      'GET /admin/users': () => (fail ? apiError(500, 'boom') : json([admin])),
    });
    const user = userEvent.setup();

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong on our side');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('mitsu', { exact: true })).toBeInTheDocument();
  });
});
