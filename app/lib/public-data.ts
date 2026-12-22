/**
 * The reads behind the public pages, cached across requests.
 *
 * Admin pages import from `./data` instead, so editors always see the database
 * itself. Any new admin write must call `expirePublicContent()` (see
 * `./actions`), or the public pages will not show it.
 */
import * as db from './data';
import { cachedRead } from './cached-read';

export const fetchEventYears = cachedRead('eventYears', db.fetchEventYears);
export const fetchEventOptions = cachedRead('eventOptions', db.fetchEventOptions);
export const fetchPublishers = cachedRead('publishers', db.fetchPublishers);
export const fetchAuthorOptions = cachedRead('authorOptions', db.fetchAuthorOptions);
export const fetchGenreOptions = cachedRead('genreOptions', db.fetchGenreOptions);

export const fetchEventById = cachedRead('eventById', db.fetchEventById);
export const fetchBdById = cachedRead('bdById', db.fetchBdById);
export const fetchAuthorById = cachedRead('authorById', db.fetchAuthorById);
export const fetchPublisherById = cachedRead('publisherById', db.fetchPublisherById);

export const fetchActiveInstagramPosts = cachedRead('instagramPosts', db.fetchActiveInstagramPosts);
export const fetchActiveHighlights = cachedRead('highlights', db.fetchActiveHighlights);
export const fetchAllContactSections = cachedRead('contactSections', db.fetchAllContactSections);
export const fetchLegalPage = cachedRead('legalPage', db.fetchLegalPage);

// "Next event" depends on today's date, so the day is part of the key.
const cardDataForDay = cachedRead('cardData', (_day: string) => db.fetchCardData());
export const fetchCardData = () => cardDataForDay(new Date().toISOString().slice(0, 10));

// Free-text searches have unbounded keys and few repeats: they go to the database.
const filteredEvents = cachedRead('filteredEvents', db.fetchFilteredEvents);
export const fetchFilteredEvents: typeof db.fetchFilteredEvents = (query, ...rest) =>
  query ? db.fetchFilteredEvents(query, ...rest) : filteredEvents('', ...rest);

const filteredBds = cachedRead('filteredBds', db.fetchFilteredBds);
export const fetchFilteredBds: typeof db.fetchFilteredBds = (query, ...rest) =>
  query ? db.fetchFilteredBds(query, ...rest) : filteredBds('', ...rest);

const filteredAuthors = cachedRead('filteredAuthors', db.fetchFilteredAuthors);
export const fetchFilteredAuthors: typeof db.fetchFilteredAuthors = (query, ...rest) =>
  query ? db.fetchFilteredAuthors(query, ...rest) : filteredAuthors('', ...rest);

const filteredPublishers = cachedRead('filteredPublishers', db.fetchFilteredPublishers);
export const fetchFilteredPublishers: typeof db.fetchFilteredPublishers = (query) =>
  query ? db.fetchFilteredPublishers(query) : filteredPublishers();
