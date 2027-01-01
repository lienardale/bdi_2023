import { describe, it, expect, vi, beforeEach } from 'vitest';

const { connection, store, lookups } = vi.hoisted(() => ({
  connection: vi.fn(),
  store: new Map<string, unknown>(),
  lookups: [] as string[],
}));

vi.mock('next/server', () => ({ connection }));

// Same contract as Next's: keyed by name + arguments, a rejection is not stored.
vi.mock('next/cache', () => ({
  unstable_cache:
    (fn: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keyParts, args]);
      lookups.push(key);
      if (!store.has(key)) store.set(key, await fn(...args));
      return store.get(key);
    },
}));

import { cachedContent, deserialize, requestTime, serialize } from '@/app/lib/cached-read';

beforeEach(() => {
  store.clear();
  lookups.length = 0;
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

describe('cachedContent', () => {
  const reads = () => ({
    bds: vi.fn(async () => [{ id: 'b1', added: new Date('2026-12-22') }]),
    site: vi.fn(async () => ({ legalPage: null })),
  });
  const content = { bds: [{ id: 'b1', added: new Date('2026-12-22') }], site: { legalPage: null } };
  /** Another server instance: same shared cache, empty memory. */
  const instance = (from: ReturnType<typeof reads>) => cachedContent('content', from);

  it('reads the database once for every call and every instance', async () => {
    const from = reads();
    const first = instance(from);
    expect(await first()).toEqual(content);
    expect(await first()).toEqual(content);
    expect(await instance(from)()).toEqual(content);
    expect(from.bds).toHaveBeenCalledTimes(1);
    expect(from.site).toHaveBeenCalledTimes(1);
  });

  it('looks up only the version once an instance holds the content', async () => {
    const cached = instance(reads());
    await cached();
    lookups.length = 0;
    await cached();
    expect(lookups).toEqual([expect.stringContaining('version')]);
  });

  it('shows an edit in every instance as soon as the tag expires', async () => {
    const from = reads();
    const [first, second] = [instance(from), instance(from)];
    await first();
    await second();

    from.bds.mockResolvedValue([]);
    expect((await second()).bds).toHaveLength(1);
    store.clear(); // what `updateTag` does to the shared cache
    expect((await first()).bds).toEqual([]);
    expect((await second()).bds).toEqual([]);
    expect(from.bds).toHaveBeenCalledTimes(2);
  });

  it('reads one part again when the shared cache dropped it', async () => {
    const from = reads();
    await instance(from)();
    for (const key of store.keys()) if (key.includes('"bds"')) store.delete(key);
    expect(await instance(from)()).toEqual(content);
    expect(from.bds).toHaveBeenCalledTimes(2);
    expect(from.site).toHaveBeenCalledTimes(1);
  });

  it('caches nothing when the database does not answer', async () => {
    const from = reads();
    from.bds.mockRejectedValueOnce(new Error('quota'));
    const cached = instance(from);
    await expect(cached()).rejects.toThrow('quota');
    expect(store.size).toBe(0);
    expect(await cached()).toEqual(content);
  });

  it('recovers when loading a known version fails', async () => {
    const from = reads();
    await instance(from)();
    for (const key of store.keys()) if (key.includes('"bds"')) store.delete(key);
    from.bds.mockRejectedValueOnce(new Error('quota'));
    const cached = instance(from);
    await expect(cached()).rejects.toThrow('quota');
    expect(await cached()).toEqual(content);
  });

  it('awaits connection() outside the cached functions only', async () => {
    const from = reads();
    from.site.mockImplementation(async () => {
      connection.mockImplementation(() => { throw new Error('connection() inside unstable_cache'); });
      await requestTime();
      return { legalPage: null };
    });
    expect(await instance(from)()).toEqual(content);
    expect(connection).toHaveBeenCalledTimes(1);
  });
});
