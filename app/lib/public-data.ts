/**
 * The reads behind the public pages, searches included, answered from one cached
 * copy of the content (see `./cached-read`).
 *
 * Admin pages import from `./data` instead, so editors always see the database
 * itself. Any new admin write must call `expirePublicContent()` (see
 * `./actions`), or the public pages will not show it.
 */
import * as db from './data';
import { cachedContent } from './cached-read';
import type { AuthorsTable, BdsTable, EventsTable } from './definitions';

const content = cachedContent('publicContent', {
  events: () => db.fetchFilteredEvents(''), // newest first
  bds: () => db.fetchFilteredBds(''), // by title
  authors: () => db.fetchFilteredAuthors(''), // by name
  publishers: () => db.fetchFilteredPublishers(), // by name
  site: async () => {
    const [genres, instagramPosts, highlights, contactSections, legalPage] = await Promise.all([
      db.fetchGenreOptions(),
      db.fetchActiveInstagramPosts(),
      db.fetchActiveHighlights(),
      db.fetchAllContactSections(),
      db.fetchLegalPage(),
    ]);
    return { genres, instagramPosts, highlights, contactSections, legalPage };
  },
});

export const fetchGenreOptions = async () => (await content.site()).genres;
export const fetchActiveInstagramPosts = async () => (await content.site()).instagramPosts;
export const fetchActiveHighlights = async () => (await content.site()).highlights;
export const fetchAllContactSections = async () => (await content.site()).contactSections;
export const fetchLegalPage = async () => (await content.site()).legalPage;

const option = ({ id, name }: { id: string; name: string }) => ({ id, name });
export const fetchEventOptions = async () => (await content.events()).map(option);
export const fetchPublishers = async () => (await content.publishers()).map(option);
export const fetchAuthorOptions = async () => (await content.authors()).map(option);

export async function fetchEventYears(): Promise<number[]> {
  const events = await content.events();
  return [...new Set(events.map((event) => event.date.getFullYear()))].sort((a, b) => b - a);
}

/** The next event, or the latest one when none is planned. */
export async function fetchCardData() {
  const events = await content.events();
  const now = new Date();
  const event = events.findLast(({ date }) => date >= now) ?? events[0];
  return {
    nextBdiName: event?.name ?? '',
    nextEventId: event?.id ?? null,
    nextEventHour: event?.hour ?? null,
    nextEventPlace: event?.place ?? null,
    nextEventDateRaw: event?.date ?? null,
  };
}

// Ids come from the URL, where Postgres accepts either case.
const byId = <Row extends { id: string }>(rows: Row[], id: string) =>
  rows.find((row) => row.id === id.toLowerCase()) ?? null;

export const fetchBdById = async (id: string) => byId(await content.bds(), id);
export const fetchAuthorById = async (id: string) => byId(await content.authors(), id);

export async function fetchEventById(id: string): Promise<EventsTable | null> {
  const [events, bds] = await Promise.all([content.events(), content.bds()]);
  const event = byId(events, id);
  if (!event) return null;
  return { ...event, bds: event.bds.map((link) => ({ bd: byId(bds, link.bd.id) ?? link.bd })) };
}

export async function fetchPublisherById(id: string) {
  const [publishers, bds] = await Promise.all([content.publishers(), content.bds()]);
  const publisher = byId(publishers, id);
  if (!publisher) return null;
  const parent = publisher.parentId ? byId(publishers, publisher.parentId) : null;
  return {
    ...publisher,
    parent: parent && option(parent),
    imprints: publishers.filter(({ parentId }) => parentId === publisher.id).map(option),
    bds: bds.filter(({ publisherId }) => publisherId === publisher.id),
  };
}

/** Same matches as Postgres `ILIKE '%query%'`: any case, but accents count. */
const matches = (query: string) => {
  const wanted = query.toLowerCase();
  return (text: string | null | undefined) => !!text?.toLowerCase().includes(wanted);
};

export async function fetchFilteredEvents(query: string, year?: number, _sort?: string, order?: string): Promise<EventsTable[]> {
  const has = matches(query);
  const found = (await content.events()).filter(
    (event) =>
      (!year || event.date.getUTCFullYear() === year) &&
      (!query ||
        has(event.name) ||
        event.bds.some(({ bd }) => has(bd.title) || bd.authors.some(({ author }) => has(author.name)))),
  );
  return order === 'asc' ? found.reverse() : found;
}

/** Same order as Postgres: empty values last, or first when descending. */
const byNumber = (value: (bd: BdsTable) => unknown, descending: boolean) => (a: BdsTable, b: BdsTable) => {
  const [x, y] = [a, b].map((bd) => (value(bd) == null ? Infinity : Number(value(bd))));
  if (x === y) return 0;
  return x < y === descending ? 1 : -1;
};

export async function fetchFilteredBds(
  query: string,
  filters: { eventId?: string; publisherId?: string; year?: number; authorId?: string; genreId?: string } = {},
  sort?: string,
  order?: string,
): Promise<BdsTable[]> {
  const { eventId, publisherId, year, authorId, genreId } = filters;
  const has = matches(query);
  const found = (await content.bds()).filter(
    (bd) =>
      (!query ||
        has(bd.title) ||
        has(bd.publisherRef?.name) ||
        bd.authors.some(({ author }) => has(author.name)) ||
        bd.events.some(({ event }) => has(event.name)) ||
        bd.genres.some(({ genre }) => has(genre.name))) &&
      (!eventId || bd.events.some(({ event }) => event.id === eventId)) &&
      (!publisherId || bd.publisherId === publisherId) &&
      (!year || bd.publishing_year === year) &&
      (!authorId || bd.authors.some(({ author }) => author.id === authorId)) &&
      (!genreId || bd.genres.some(({ genre }) => genre.id === genreId)),
  );

  const descending = order === 'desc';
  switch (sort) {
    case 'title':
      return descending ? found.reverse() : found;
    case 'price':
      return found.sort(byNumber((bd) => bd.price, descending));
    case 'pages':
      return found.sort(byNumber((bd) => bd.page_count, descending));
    case 'bdi': {
      const time = new Map((await content.events()).map(({ id, date }) => [id, date.getTime()]));
      const first = (bd: BdsTable) => time.get(bd.events[0]?.event.id) ?? 0;
      return found.sort((a, b) => (descending ? first(b) - first(a) : first(a) - first(b)));
    }
    default:
      return found;
  }
}

export async function fetchFilteredAuthors(query: string, eventId?: string): Promise<AuthorsTable[]> {
  const [authors, events] = await Promise.all([content.authors(), eventId ? content.events() : []]);
  const present = new Set(
    eventId && byId(events, eventId)?.bds.flatMap(({ bd }) => bd.authors.map(({ author }) => author.id)),
  );
  const has = matches(query);
  return authors.filter(
    ({ id, name, bds }) =>
      (!eventId || present.has(id)) && (!query || has(name) || bds.some(({ bd }) => has(bd.title))),
  );
}

export async function fetchFilteredPublishers(query = '') {
  return (await content.publishers()).filter(({ name }) => matches(query)(name));
}
