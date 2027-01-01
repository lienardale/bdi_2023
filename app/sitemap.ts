import type { MetadataRoute } from 'next';
import {
  fetchAuthorOptions,
  fetchEventOptions,
  fetchFilteredBds,
  fetchLegalPage,
  fetchPublishers,
} from '@/app/lib/public-data';
import { brand } from '@/config/brand';
import { routing } from '@/i18n/routing';

/**
 * Every public page, in each language. No `lastModified`: the database does not
 * record when a book, author, event or publisher changed.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // The reads of the /bds page, with the same arguments (they are the cache
  // key), so the site map reuses its cached copy and adds no database query.
  const [events, bds, authors, publishers, charter] = await Promise.all([
    fetchEventOptions(),
    fetchFilteredBds('', {}, undefined, undefined),
    fetchAuthorOptions(),
    fetchPublishers(),
    fetchLegalPage(),
  ]);

  const paths = [
    '',
    '/events',
    '/bds',
    '/authors',
    '/publishers',
    '/contact',
    '/mentions-legales',
    ...(charter?.active ? [`/${charter.slug}`] : []),
    ...events.map(({ id }) => `/events/${id}`),
    ...bds.map(({ id }) => `/bds/${id}`),
    ...authors.map(({ id }) => `/authors/${id}`),
    ...publishers.map(({ id }) => `/publishers/${id}`),
  ];

  return paths.flatMap((path) => {
    const languages = Object.fromEntries(
      routing.locales.map((locale) => [locale, `https://${brand.domain}/${locale}${path}`]),
    );
    return Object.values(languages).map((url) => ({ url, alternates: { languages } }));
  });
}
