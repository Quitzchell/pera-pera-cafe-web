import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useApiQuery } from '@/hooks/useApiQuery';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useApiQuery', () => {
  it('loads on mount', async () => {
    const load = vi.fn(() => Promise.resolve('data'));
    const { result } = renderHook(() => useApiQuery(load, 'k'));

    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.data).toBe('data');
    expect(load).toHaveBeenCalledOnce();
  });

  it('reports a failed load and loads again on reload', async () => {
    const failure = new Error('down');
    const load = vi.fn<() => Promise<string>>().mockRejectedValueOnce(failure);
    load.mockResolvedValue('data');
    const { result } = renderHook(() => useApiQuery(load, 'k'));

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe(failure);

    act(() => result.current.reload());
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.data).toBe('data'));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps showing the data while a reload is in flight', async () => {
    const second = deferred<string>();
    const load = vi.fn<() => Promise<string>>().mockResolvedValueOnce('old');
    load.mockReturnValue(second.promise);
    const { result } = renderHook(() => useApiQuery(load, 'k'));
    await waitFor(() => expect(result.current.data).toBe('old'));

    act(() => result.current.reload());
    expect(result.current).toMatchObject({ status: 'success', data: 'old' });

    await act(async () => second.resolve('new'));
    expect(result.current.data).toBe('new');
  });

  it('loads again when the key changes and ignores the stale answer', async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const loads: Record<string, Promise<string>> = { a: first.promise, b: second.promise };
    const { result, rerender } = renderHook(({ id }) => useApiQuery(() => loads[id], id), {
      initialProps: { id: 'a' },
    });

    rerender({ id: 'b' });
    await act(async () => second.resolve('for b'));
    await act(async () => first.resolve('for a'));

    expect(result.current.data).toBe('for b');
  });

  it('does not load again when only the load function changes', async () => {
    const load = vi.fn(() => Promise.resolve('data'));
    const { result, rerender } = renderHook(() => useApiQuery(() => load(), 'same'));
    await waitFor(() => expect(result.current.status).toBe('success'));

    rerender();
    expect(load).toHaveBeenCalledOnce();
  });

  it('starts from initial data without a request, and loads on reload', async () => {
    const load = vi.fn(() => Promise.resolve('fresh'));
    const { result } = renderHook(() => useApiQuery(load, 'k', 'initial'));

    expect(result.current).toMatchObject({ status: 'success', data: 'initial' });
    expect(load).not.toHaveBeenCalled();

    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe('fresh'));
  });

  it('replaces the data with setData', async () => {
    const { result } = renderHook(() => useApiQuery(() => Promise.resolve(1), 'k'));
    await waitFor(() => expect(result.current.data).toBe(1));

    act(() => result.current.setData(2));
    expect(result.current.data).toBe(2);
  });
});
