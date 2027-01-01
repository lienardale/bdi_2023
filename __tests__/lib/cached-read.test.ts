import { describe, it, expect, vi, beforeEach } from 'vitest';

const { after, connection, store, lookups } = vi.hoisted(() => ({
  after: vi.fn(),
  connection: vi.fn(),
  store: new Map<string, unknown>(),
  lookups: [] as string[],
}));

vi.mock('next/server', () => ({ after, connection }));

// Same contract as Next's: keyed by name + arguments, a rejection is not stored.
vi.mock('next/cache', () => ({
  unstable_cache:
    (fn: (...args: unknown[]) => Promise<unknown>, keyParts: string[]) =>
    async (...args: unknown[]) => {
      const key = JSON.stringify([keyParts, args]);
      lookups.push(key);
      await null; // a lookup takes time, so requests overlap
      if (!store.has(key)) store.set(key, await fn(...args));
      return store.get(key);
    },
}));

import { cachedContent, deserialize, requestTime, serialize } from '@/app/lib/cached-read';

beforeEach(() => {
  store.clear();
  lookups.length = 0;
  connection.mockReset();
  after.mockReset();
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
  const bds = [{ id: 'b1', added: new Date('2026-12-22') }];
  /** Another server instance: same shared cache, empty memory. */
  const instance = (from: ReturnType<typeof reads>) => cachedContent('content', from);
  /** What an admin edit does to the shared cache. */
  const edit = () => store.clear();
  const drop = (part: string) => {
    for (const key of store.keys()) if (key.includes(`"${part}"`)) store.delete(key);
  };
  const afterResponse = async () => {
    for (const [work] of after.mock.calls.splice(0)) await work();
  };

  it('makes a visitor wait for the parts of their page, then reads the others', async () => {
    const from = reads();
    await instance(from).site();
    expect(from.bds).not.toHaveBeenCalled();
    await afterResponse();
    expect(from.bds).toHaveBeenCalledTimes(1);

    expect(await instance(from).bds()).toEqual(bds);
    expect(from.bds).toHaveBeenCalledTimes(1);
    expect(from.site).toHaveBeenCalledTimes(1);
    expect(after).not.toHaveBeenCalled();
  });

  it('looks up only the stamp once an instance holds the content', async () => {
    const cached = instance(reads());
    await cached.bds();
    lookups.length = 0;
    expect(await cached.bds()).toEqual(bds);
    expect(lookups).toEqual([expect.stringContaining('stamp')]);
  });

  it('queries the database once for requests that arrive together', async () => {
    const from = reads();
    const cached = instance(from);
    const visits = () => Promise.all(Array.from({ length: 10 }, () => cached.bds()));
    await visits();
    expect(from.bds).toHaveBeenCalledTimes(1);

    from.bds.mockResolvedValue([]);
    edit();
    expect(new Set((await visits()).map((found) => found.length))).toEqual(new Set([0]));
    expect(from.bds).toHaveBeenCalledTimes(2);
  });

  it('shows an edit in every instance as soon as the tag expires', async () => {
    const from = reads();
    const [first, second] = [instance(from), instance(from)];
    await first.bds();
    await second.bds();

    from.bds.mockResolvedValue([]);
    expect(await second.bds()).toHaveLength(1);
    edit();
    expect(await first.bds()).toEqual([]);
    expect(await second.bds()).toEqual([]);
    expect(from.bds).toHaveBeenCalledTimes(2);
  });

  it('never shows a read that an edit overtook', async () => {
    const from = reads();
    const cached = instance(from);
    let answer = (_rows: typeof bds) => {};
    from.bds.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    const before = cached.bds();
    await vi.waitFor(() => expect(from.bds).toHaveBeenCalled());

    from.bds.mockResolvedValue([]);
    edit();
    expect(await cached.bds()).toEqual([]);
    answer(bds);
    await before;
    expect(await cached.bds()).toEqual([]);
    expect(await instance(from).bds()).toEqual([]);
  });

  it('reads one part again when the shared cache dropped it', async () => {
    const from = reads();
    await instance(from).site();
    await afterResponse();
    drop('bds');
    expect(await instance(from).bds()).toEqual(bds);
    expect(from.bds).toHaveBeenCalledTimes(2);
    expect(from.site).toHaveBeenCalledTimes(1);
  });

  it('caches no part when the database does not answer, then recovers', async () => {
    const from = reads();
    from.bds.mockRejectedValueOnce(new Error('quota'));
    const cached = instance(from);
    await expect(cached.bds()).rejects.toThrow('quota');
    expect([...store.keys()].join()).not.toContain('"bds"');
    expect(await cached.bds()).toEqual(bds);
  });

  it('serves the other pages when one part cannot be read', async () => {
    const from = reads();
    from.bds.mockRejectedValue(new Error('quota'));
    const cached = instance(from);
    expect(await cached.site()).toEqual({ legalPage: null });
    await afterResponse();
    expect(await cached.site()).toEqual({ legalPage: null });
  });

  it('asks the cache again after six hours, and keeps its copy if that fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const from = reads();
    const cached = instance(from);
    await cached.bds();
    drop('bds');
    from.bds.mockRejectedValueOnce(new Error('quota'));
    vi.setSystemTime(Date.now() + 7 * 60 * 60 * 1000);
    expect(await cached.bds()).toEqual(bds);
    expect(from.bds).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('awaits connection() outside the cached functions only', async () => {
    const from = reads();
    from.site.mockImplementation(async () => {
      connection.mockImplementation(() => { throw new Error('connection() inside unstable_cache'); });
      await requestTime();
      return { legalPage: null };
    });
    expect(await instance(from).site()).toEqual({ legalPage: null });
    expect(connection).toHaveBeenCalledTimes(1);
  });
});
