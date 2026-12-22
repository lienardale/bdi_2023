import { describe, it, expect, vi, beforeEach } from 'vitest';

const { connection, store } = vi.hoisted(() => ({
  connection: vi.fn(),
  store: new Map<string, unknown>(),
}));

vi.mock('next/server', () => ({ connection }));

// Same contract as Next's: keyed by name + arguments, a rejection is not stored.
vi.mock('next/cache', () => ({
  unstable_cache:
    (fn: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keyParts, args]);
      if (!store.has(key)) store.set(key, await fn(...args));
      return store.get(key);
    },
}));

import { cachedRead, deserialize, requestTime, serialize } from '@/app/lib/cached-read';

beforeEach(() => {
  store.clear();
  connection.mockReset();
});

describe('serialize / deserialize', () => {
  it('brings nested dates back as Date objects', () => {
    const value = { date: new Date('2026-12-22'), events: [{ event: { date: new Date('2026-01-01') } }], none: null };
    expect(deserialize(serialize(value))).toEqual(value);
  });

  it('turns a Decimal-like value into its string', () => {
    const price = { toJSON: () => '12.5' };
    expect(deserialize(serialize({ price }))).toEqual({ price: '12.5' });
  });

  it('keeps null and undefined-free scalars', () => {
    expect(deserialize(serialize(null))).toBeNull();
    expect(deserialize(serialize([2024, 2023]))).toEqual([2024, 2023]);
  });
});

describe('cachedRead', () => {
  it('reads once per set of arguments', async () => {
    const read = vi.fn(async (id: string) => ({ id }));
    const cached = cachedRead('once', read);
    expect(await cached('a')).toEqual({ id: 'a' });
    expect(await cached('a')).toEqual({ id: 'a' });
    await cached('b');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failure', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValue('ok');
    const cached = cachedRead('failure', read);
    await expect(cached()).rejects.toThrow('quota');
    expect(await cached()).toBe('ok');
  });

  it('awaits connection() outside the cached function only', async () => {
    const cached = cachedRead('scope', async () => {
      connection.mockImplementation(() => { throw new Error('connection() inside unstable_cache'); });
      await requestTime();
      return 1;
    });
    expect(await cached()).toBe(1);
    expect(connection).toHaveBeenCalledTimes(1);
  });
});
