import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('next/server', () => ({ after: vi.fn(), connection: vi.fn() }));
vi.mock('next/cache', () => ({ unstable_cache: (fn: unknown) => fn }));

const author = (id: string) => ({ author: { id, name: `Author ${id}` } });
const event = (id: string, date: string) => ({ id, name: `Event ${id}`, date: new Date(date), hour: '19:00', place: 'Bar' });
const bd = (id: string, fields: object) => ({
  id, title: `Title ${id}`, publisherId: null, publisherRef: null, publishing_year: null, page_count: null, price: null,
  authors: [], events: [], genres: [], ...fields,
});

const db = vi.hoisted(() => ({
  fetchFilteredEvents: vi.fn(),
  fetchFilteredBds: vi.fn(),
  fetchFilteredAuthors: vi.fn(),
  fetchFilteredPublishers: vi.fn(),
  fetchGenreOptions: vi.fn(async () => []),
  fetchActiveInstagramPosts: vi.fn(async () => []),
  fetchActiveHighlights: vi.fn(async () => []),
  fetchAllContactSections: vi.fn(async () => []),
  fetchLegalPage: vi.fn(async () => null),
}));
vi.mock('@/app/lib/data', () => db);

import * as pub from '@/app/lib/public-data';

const ids = (rows: { id: string }[]) => rows.map(({ id }) => id);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-06-15T12:00:00Z'), toFake: ['Date'] });
  db.fetchFilteredEvents.mockReset().mockResolvedValue([
    { ...event('e3', '2026-09-01'), bds: [] },
    { ...event('e2', '2026-07-01'), bds: [{ bd: { id: 'b2', title: 'Title b2', authors: [author('a1')] } }] },
    { ...event('e1', '2025-01-01'), bds: [{ bd: { id: 'b1', title: 'Title b1', authors: [author('a2')] } }] },
  ]);
  db.fetchFilteredBds.mockReset().mockResolvedValue([
    bd('b1', { price: '20', page_count: 90, publisherId: 'p2', publishing_year: 2024, authors: [author('a2')], events: [{ event: event('e1', '2025-01-01') }] }),
    bd('b2', { price: '9.5', publisherId: 'p1', authors: [author('a1')], events: [{ event: event('e2', '2026-07-01') }], genres: [{ genre: { id: 'g1', name: 'SF' } }] }),
    bd('b3', { page_count: 120 }),
  ]);
  db.fetchFilteredAuthors.mockReset().mockResolvedValue([{ id: 'a1', name: 'Author a1', bds: [] }, { id: 'a2', name: 'Author a2', bds: [] }]);
  db.fetchFilteredPublishers.mockReset().mockResolvedValue([
    { id: 'p1', name: 'Imprint', parentId: 'p2', _count: { bds: 1 }, bds: [] },
    { id: 'p2', name: 'Parent', parentId: null, _count: { bds: 1 }, bds: [] },
  ]);
});

describe('detail pages', () => {
  it('finds a row whatever the case of its id, and nothing for an unknown one', async () => {
    expect((await pub.fetchBdById('B1'))?.id).toBe('b1');
    expect((await pub.fetchAuthorById('a2'))?.name).toBe('Author a2');
    expect(await pub.fetchBdById('not-a-uuid')).toBeNull();
    expect(await pub.fetchEventById('nope')).toBeNull();
    expect(await pub.fetchPublisherById('nope')).toBeNull();
  });

  it('completes the books of an event', async () => {
    expect((await pub.fetchEventById('e2'))?.bds).toEqual([{ bd: expect.objectContaining({ id: 'b2', price: '9.5' }) }]);
  });

  it('links a publisher to its parent, imprints and books', async () => {
    const imprint = await pub.fetchPublisherById('p1');
    expect(imprint?.parent).toEqual({ id: 'p2', name: 'Parent' });
    expect(ids(imprint!.bds)).toEqual(['b2']);
    const parent = await pub.fetchPublisherById('p2');
    expect(parent?.parent).toBeNull();
    expect(parent?.imprints).toEqual([{ id: 'p1', name: 'Imprint' }]);
  });
});

describe('home page card', () => {
  it('shows the nearest coming event', async () => {
    expect((await pub.fetchCardData()).nextEventId).toBe('e2');
  });

  it('falls back to the latest event, then to nothing', async () => {
    vi.setSystemTime(new Date('2027-01-01'));
    expect((await pub.fetchCardData()).nextEventId).toBe('e3');
  });
});

describe('lists', () => {
  it('filters and orders events', async () => {
    expect(await pub.fetchEventYears()).toEqual([2026, 2025]);
    expect(ids(await pub.fetchFilteredEvents('', 2026))).toEqual(['e3', 'e2']);
    expect(ids(await pub.fetchFilteredEvents('', undefined, 'date', 'asc'))).toEqual(['e1', 'e2', 'e3']);
  });

  it.each([
    [{ eventId: 'e1' }, ['b1']],
    [{ publisherId: 'p1' }, ['b2']],
    [{ year: 2024 }, ['b1']],
    [{ authorId: 'a1' }, ['b2']],
    [{ genreId: 'g1' }, ['b2']],
    [{ eventId: 'e1', genreId: 'g1' }, []],
  ])('filters books by %o', async (filters, expected) => {
    expect(ids(await pub.fetchFilteredBds('', filters))).toEqual(expected);
  });

  it.each([
    ['title', 'desc', ['b3', 'b2', 'b1']],
    ['price', 'asc', ['b2', 'b1', 'b3']],
    ['price', 'desc', ['b3', 'b1', 'b2']],
    ['pages', 'asc', ['b1', 'b3', 'b2']],
    ['bdi', 'asc', ['b3', 'b1', 'b2']],
    ['bdi', 'desc', ['b2', 'b1', 'b3']],
    [undefined, undefined, ['b1', 'b2', 'b3']],
  ])('sorts books by %s %s', async (sort, order, expected) => {
    expect(ids(await pub.fetchFilteredBds('', {}, sort, order))).toEqual(expected);
  });

  it('filters authors by event', async () => {
    expect(ids(await pub.fetchFilteredAuthors('', 'e2'))).toEqual(['a1']);
    expect(await pub.fetchFilteredAuthors('', 'nope')).toEqual([]);
    expect(await pub.fetchFilteredAuthors('')).toHaveLength(2);
  });

  it('searches every name a row is linked to, whatever the case, without the database', async () => {
    expect(ids(await pub.fetchFilteredBds('TITLE B2'))).toEqual(['b2']);
    expect(ids(await pub.fetchFilteredBds('author a2'))).toEqual(['b1']);
    expect(ids(await pub.fetchFilteredBds('event e2'))).toEqual(['b2']);
    expect(ids(await pub.fetchFilteredBds('sf'))).toEqual(['b2']);
    expect(ids(await pub.fetchFilteredBds('title', { publisherId: 'p1' }, 'price', 'asc'))).toEqual(['b2']);
    expect(ids(await pub.fetchFilteredEvents('title b1'))).toEqual(['e1']);
    expect(ids(await pub.fetchFilteredEvents('author a1', 2025))).toEqual([]);
    expect(ids(await pub.fetchFilteredAuthors('a2'))).toEqual(['a2']);
    expect(ids(await pub.fetchFilteredPublishers('parent'))).toEqual(['p2']);
    expect(await pub.fetchFilteredBds('100%')).toEqual([]);
    // The database is only ever asked for everything.
    for (const read of [db.fetchFilteredBds, db.fetchFilteredEvents, db.fetchFilteredAuthors]) {
      expect(new Set(read.mock.calls.flat())).toEqual(new Set(['']));
    }
  });
});
