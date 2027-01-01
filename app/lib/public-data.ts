/**
 * The reads behind the public pages, answered from one cached copy of the
 * content (see `./cached-read`).
 *
 * Admin pages import from `./data` instead, so editors always see the database
 * itself. Any new admin write must call `expirePublicContent()` (see
 * `./actions`), or the public pages will not show it.
 */
import * as db from './data';
import { cachedContent } from './cached-read';
import type { BdsTable, EventsTable } from './definitions';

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

export const fetchGenreOptions = async () => (await content()).site.genres;
export const fetchActiveInstagramPosts = async () => (await content()).site.instagramPosts;
export const fetchActiveHighlights = async () => (await content()).site.highlights;
export const fetchAllContactSections = async () => (await content()).site.contactSections;
export const fetchLegalPage = async () => (await content()).site.legalPage;

const option = ({ id, name }: { id: string; name: string }) => ({ id, name });
export const fetchEventOptions = async () => (await content()).events.map(option);
export const fetchPublishers = async () => (await content()).publishers.map(option);
export const fetchAuthorOptions = async () => (await content()).authors.map(option);

export async function fetchEventYears(): Promise<number[]> {
  const { events } = await content();
  return [...new Set(events.map((event) => event.date.getFullYear()))].sort((a, b) => b - a);
}

/** The next event, or the latest one when none is planned. */
export async function fetchCardData() {
  const { events } = await content();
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

export const fetchBdById = async (id: string) => byId((await content()).bds, id);
export const fetchAuthorById = async (id: string) => byId((await content()).authors, id);

export async function fetchEventById(id: string): Promise<EventsTable | null> {
  const { events, bds } = await content();
  const event = byId(events, id);
  if (!event) return null;
  return { ...event, bds: event.bds.map((link) => ({ bd: byId(bds, link.bd.id) ?? link.bd })) };
}

export async function fetchPublisherById(id: string) {
  const { publishers, bds } = await content();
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

// Free-text searches have few repeats and rely on Postgres: they stay there.

export const fetchFilteredEvents: typeof db.fetchFilteredEvents = async (query, year, sort, order) => {
  if (query) return db.fetchFilteredEvents(query, year, sort, order);
  const { events } = await content();
  const found = year ? events.filter(({ date }) => date.getUTCFullYear() === year) : events;
  return order === 'asc' ? found.toReversed() : found;
};

/** Same order as Postgres: empty values last, or first when descending. */
const byNumber = (value: (bd: BdsTable) => unknown, descending: boolean) => (a: BdsTable, b: BdsTable) => {
  const [x, y] = [a, b].map((bd) => (value(bd) == null ? Infinity : Number(value(bd))));
  if (x === y) return 0;
  return x < y === descending ? 1 : -1;
};

export const fetchFilteredBds: typeof db.fetchFilteredBds = async (query, filters = {}, sort, order) => {
  if (query) return db.fetchFilteredBds(query, filters, sort, order);
  const { events, bds } = await content();
  const { eventId, publisherId, year, authorId, genreId } = filters;
  const found = bds.filter(
    (bd) =>
      (!eventId || bd.events.some(({ event }) => event.id === eventId)) &&
      (!publisherId || bd.publisherId === publisherId) &&
      (!year || bd.publishing_year === year) &&
      (!authorId || bd.authors.some(({ author }) => author.id === authorId)) &&
      (!genreId || bd.genres.some(({ genre }) => genre.id === genreId)),
  );

  const descending = order === 'desc';
  switch (sort) {
    case 'title':
      return descending ? found.toReversed() : found;
    case 'price':
      return found.toSorted(byNumber((bd) => bd.price, descending));
    case 'pages':
      return found.toSorted(byNumber((bd) => bd.page_count, descending));
    case 'bdi': {
      const time = new Map(events.map(({ id, date }) => [id, date.getTime()]));
      const first = (bd: BdsTable) => time.get(bd.events[0]?.event.id) ?? 0;
      return found.toSorted((a, b) => (descending ? first(b) - first(a) : first(a) - first(b)));
    }
    default:
      return found;
  }
};

export const fetchFilteredAuthors: typeof db.fetchFilteredAuthors = async (query, eventId) => {
  if (query) return db.fetchFilteredAuthors(query, eventId);
  const { events, authors } = await content();
  if (!eventId) return authors;
  const present = new Set(
    byId(events, eventId)?.bds.flatMap(({ bd }) => bd.authors.map(({ author }) => author.id)),
  );
  return authors.filter(({ id }) => present.has(id));
};

export const fetchFilteredPublishers: typeof db.fetchFilteredPublishers = async (query) =>
  query ? db.fetchFilteredPublishers(query) : (await content()).publishers;
