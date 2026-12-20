import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setCsrfToken } from '@/api/client';
import type { User, Verb } from '@/api/types';
import { learner, settings } from '@/test/fixtures';
import { json, mockFetch } from '@/test/mockFetch';
import { renderApp } from '@/test/renderApp';

const admin: User = { ...learner, id: 'a1', username: 'mitsu', role: 'ADMIN' };

const oyogu: Verb = {
  id: 'v1',
  dictionaryForm: '泳ぐ',
  reading: 'およぐ',
  meaning: 'to swim',
  verbClass: 'GODAN',
  jlptLevel: 'N5',
  isActive: true,
  excludedForms: [],
  baseVerbId: null,
  createdAt: '2026-10-01T00:00:00.000Z',
};
const suru: Verb = {
  ...oyogu,
  id: 'v2',
  dictionaryForm: 'する',
  reading: 'する',
  meaning: 'to do',
  verbClass: 'IRREGULAR',
};
const benkyou: Verb = {
  ...suru,
  id: 'v3',
  dictionaryForm: '勉強する',
  reading: 'べんきょうする',
  meaning: 'to study',
  jlptLevel: 'N4',
  isActive: false,
  excludedForms: ['IMPERATIVE'],
  baseVerbId: 'v2',
};
const allVerbs = [oyogu, suru, benkyou];

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(null);
});

function renderVerbs(handlers: Parameters<typeof mockFetch>[0] = {}) {
  vi.stubGlobal('scrollTo', vi.fn()); // jsdom has no scrolling; Edit scrolls to the form.
  const fetchMock = mockFetch({
    'GET /auth/me': () => json(admin),
    'GET /auth/csrf': () => json({ csrfToken: 'csrf-1' }),
    'GET /me/settings': () => json(settings),
    'GET /admin/verbs': () => json(allVerbs),
    ...handlers,
  });
  renderApp('/admin/verbs');
  return fetchMock;
}

function lastBody(fetchMock: ReturnType<typeof mockFetch>, method: string) {
  const call = fetchMock.mock.calls.findLast(([, init]) => init?.method === method);
  return JSON.parse(String(call?.[1]?.body));
}

function row(dictionaryForm: string) {
  const item = screen
    .getAllByRole('listitem')
    .find((li) => within(li).queryByText(dictionaryForm, { exact: true }));
  if (!item) throw new Error(`No row for ${dictionaryForm}`);
  return item;
}

const saved = { warnings: [] as string[] };

describe('Verbs', () => {
  it('lists verbs with their level, class, and inactive or compound marks', async () => {
    renderVerbs();

    expect(await screen.findByText('泳ぐ')).toBeInTheDocument();
    expect(within(row('泳ぐ')).getByText('およぐ')).toBeInTheDocument();
    expect(within(row('泳ぐ')).getByText('to swim · N5 · Godan')).toBeInTheDocument();
    expect(within(row('泳ぐ')).queryByText('Inactive')).not.toBeInTheDocument();
    expect(
      within(row('勉強する')).getByText('to study · N4 · Irregular · compound'),
    ).toBeInTheDocument();
    expect(within(row('勉強する')).getByText('Inactive')).toBeInTheDocument();
  });

  it('searches verbs and says when nothing matches', async () => {
    let results = allVerbs;
    const fetchMock = renderVerbs({ 'GET /admin/verbs': () => json(results) });
    const user = userEvent.setup();
    await screen.findByText('泳ぐ');

    results = [oyogu];
    await user.type(screen.getByRole('searchbox', { name: 'Search verbs' }), 'swim');
    await vi.waitFor(() => expect(screen.queryByText('する')).not.toBeInTheDocument());
    expect(screen.getByText('泳ぐ')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toContainEqual(
      expect.stringMatching(/\/admin\/verbs\?q=swim$/),
    );

    results = [];
    await user.clear(screen.getByRole('searchbox', { name: 'Search verbs' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search verbs' }), 'fly');
    expect(await screen.findByText('No verbs found.')).toBeInTheDocument();
  });

  it('creates a verb and shows what was saved', async () => {
    const miru: Verb = {
      ...oyogu,
      id: 'v4',
      dictionaryForm: '見る',
      reading: 'みる',
      meaning: 'to see',
      verbClass: 'ICHIDAN',
      jlptLevel: 'N4',
    };
    const fetchMock = renderVerbs({
      'POST /admin/verbs': () => json({ verb: miru, ...saved }, 201),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'New verb' }));
    expect(screen.getByRole('heading', { name: 'New verb' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /Active/ })).toBeChecked();
    await user.type(screen.getByLabelText('Dictionary form'), ' 見る ');
    await user.type(screen.getByLabelText('Reading'), 'みる');
    await user.type(screen.getByLabelText('Meaning'), 'to see');
    await user.selectOptions(screen.getByLabelText('JLPT level'), 'N4');
    await user.selectOptions(screen.getByLabelText('Verb class'), 'Ichidan');
    await user.click(screen.getByRole('checkbox', { name: 'imperative (命令形)' }));
    await user.click(screen.getByRole('button', { name: 'Save verb' }));

    expect(await screen.findByText(/^Saved/)).toHaveTextContent('Saved 見る.');
    expect(screen.queryByRole('heading', { name: 'New verb' })).not.toBeInTheDocument();
    expect(lastBody(fetchMock, 'POST')).toEqual({
      dictionaryForm: '見る',
      reading: 'みる',
      meaning: 'to see',
      jlptLevel: 'N4',
      verbClass: 'ICHIDAN',
      excludedForms: ['IMPERATIVE'],
      isActive: true,
    });
  });

  it('shows the warnings that come back with a saved verb', async () => {
    renderVerbs({
      'POST /admin/verbs': () =>
        json({ verb: oyogu, warnings: ['Reading does not end in the verb ending.'] }, 201),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'New verb' }));
    await user.type(screen.getByLabelText('Dictionary form'), '泳ぐ');
    await user.type(screen.getByLabelText('Reading'), 'およぐ');
    await user.type(screen.getByLabelText('Meaning'), 'to swim');
    await user.click(screen.getByRole('button', { name: 'Save verb' }));

    const warning = await screen.findByRole('alert');
    expect(warning).toHaveTextContent('Check this verb');
    expect(warning).toHaveTextContent('Reading does not end in the verb ending.');
  });

  it('needs a base verb for a compound, chosen from non-compound verbs', async () => {
    const fetchMock = renderVerbs({
      'POST /admin/verbs': () => json({ verb: benkyou, ...saved }, 201),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'New verb' }));
    await user.type(screen.getByLabelText('Dictionary form'), '勉強する');
    await user.type(screen.getByLabelText('Reading'), 'べんきょうする');
    await user.type(screen.getByLabelText('Meaning'), 'to study');
    await user.click(screen.getByRole('checkbox', { name: /Compound verb/ }));
    expect(screen.queryByLabelText('Verb class')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save verb' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Pick the base verb of the compound.');
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);

    const base = screen.getByLabelText('Base verb');
    expect(
      within(base)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Choose…', '泳ぐ (およぐ)', 'する (する)']);
    await user.selectOptions(base, 'する (する)');
    await user.click(screen.getByRole('button', { name: 'Save verb' }));

    expect(await screen.findByText(/^Saved/)).toHaveTextContent('Saved 勉強する.');
    const body = lastBody(fetchMock, 'POST');
    expect(body).toMatchObject({ baseVerbId: 'v2' });
    expect(body).not.toHaveProperty('verbClass');
  });

  it('edits a verb with its current values filled in', async () => {
    const fetchMock = renderVerbs({
      'PATCH /admin/verbs/v1': () => json({ verb: oyogu, ...saved }),
    });
    const user = userEvent.setup();

    await screen.findByText('泳ぐ');
    await user.click(within(row('泳ぐ')).getByRole('button', { name: 'Edit' }));

    expect(screen.getByRole('heading', { name: 'Edit 泳ぐ' })).toBeInTheDocument();
    expect(screen.getByLabelText('Dictionary form')).toHaveValue('泳ぐ');
    expect(screen.getByLabelText('Reading')).toHaveValue('およぐ');
    expect(screen.getByLabelText('Verb class')).toHaveValue('GODAN');
    // A verb can't be its own base.
    await user.click(screen.getByRole('checkbox', { name: /Compound verb/ }));
    expect(
      within(screen.getByLabelText('Base verb')).queryByRole('option', { name: /泳ぐ/ }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /Compound verb/ }));

    await user.clear(screen.getByLabelText('Meaning'));
    await user.type(screen.getByLabelText('Meaning'), 'to swim (in water)');
    await user.click(screen.getByRole('checkbox', { name: /Active/ }));
    await user.click(screen.getByRole('button', { name: 'Save verb' }));

    expect(await screen.findByText(/^Saved/)).toHaveTextContent('Saved 泳ぐ.');
    expect(lastBody(fetchMock, 'PATCH')).toEqual({
      dictionaryForm: '泳ぐ',
      reading: 'およぐ',
      meaning: 'to swim (in water)',
      jlptLevel: 'N5',
      verbClass: 'GODAN',
      excludedForms: [],
      isActive: false,
      baseVerbId: null,
    });
  });

  it('edits a compound verb and can turn it into a plain verb', async () => {
    const fetchMock = renderVerbs({
      'PATCH /admin/verbs/v3': () => json({ verb: benkyou, ...saved }),
    });
    const user = userEvent.setup();

    await screen.findByText('勉強する');
    await user.click(within(row('勉強する')).getByRole('button', { name: 'Edit' }));

    expect(screen.getByRole('checkbox', { name: /Compound verb/ })).toBeChecked();
    expect(screen.getByLabelText('Base verb')).toHaveValue('v2');
    expect(screen.getByRole('checkbox', { name: 'imperative (命令形)' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Active/ })).not.toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: /Compound verb/ }));
    await user.click(screen.getByRole('checkbox', { name: 'imperative (命令形)' }));
    await user.click(screen.getByRole('button', { name: 'Save verb' }));

    await screen.findByText(/^Saved/);
    expect(lastBody(fetchMock, 'PATCH')).toMatchObject({
      verbClass: 'IRREGULAR',
      baseVerbId: null,
      excludedForms: [],
    });
  });

  it('keeps the form open and shows the server error when saving fails', async () => {
    renderVerbs({
      'POST /admin/verbs': () =>
        json(
          {
            statusCode: 400,
            error: 'Bad Request',
            message: ['reading must be hiragana', 'meaning should not be empty'],
          },
          400,
        ),
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'New verb' }));
    await user.type(screen.getByLabelText('Dictionary form'), '泳ぐ');
    await user.type(screen.getByLabelText('Reading'), 'oyogu');
    await user.type(screen.getByLabelText('Meaning'), ' ');
    await user.click(screen.getByRole('button', { name: 'Save verb' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('reading must be hiragana');
    expect(alert).toHaveTextContent('meaning should not be empty');
    expect(screen.getByRole('heading', { name: 'New verb' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save verb' })).toBeEnabled();
  });

  it('closes the form on cancel without saving', async () => {
    const fetchMock = renderVerbs();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'New verb' }));
    await user.type(screen.getByLabelText('Dictionary form'), '泳ぐ');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('heading', { name: 'New verb' })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });
});
