import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLegalPage } from '@/app/lib/public-data';

vi.mock('next/server', () => ({ connection: vi.fn() }));
vi.mock('@/app/lib/public-data', () => ({
  fetchEventOptions: async () => [{ id: 'e1', name: 'BDI #1' }],
  fetchFilteredBds: async () => [{ id: 'b1', title: 'Blacksad' }],
  fetchAuthorOptions: async () => [{ id: 'a1', name: 'Canales' }],
  fetchPublishers: async () => [{ id: 'p1', name: 'Dargaud' }],
  fetchLegalPage: vi.fn(),
}));

// next-intl's links do not load outside Next.js.
vi.mock('next-intl/navigation', () => ({ createNavigation: () => ({}) }));

const PATHS = ['', '/events', '/bds', '/authors', '/publishers', '/contact', '/mentions-legales', '/events/e1', '/bds/b1', '/authors/a1', '/publishers/p1'];

const charter = { slug: 'chartes', titleFr: null, titleEn: null, contentFr: null, contentEn: null };

beforeEach(() => {
  vi.resetModules(); // the brand is read from the environment on import
  vi.mocked(fetchLegalPage).mockResolvedValue(null);
});

describe.each([
  ['bdi', 'https://www.la-bdi.fr'],
  ['cmbd', 'https://www.cmarseillebd.fr'],
])('%s', (brand, site) => {
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_BRAND', brand));

  const sitemap = async () => (await import('@/app/sitemap')).default();

  it('lists the public pages in both languages, and nothing else', async () => {
    const urls = (await sitemap()).map(({ url }) => url);
    expect(urls.toSorted()).toEqual(
      PATHS.flatMap((path) => [`${site}/fr${path}`, `${site}/en${path}`]).toSorted(),
    );
  });

  it('gives each address its two languages', async () => {
    const languages = { fr: `${site}/fr/bds/b1`, en: `${site}/en/bds/b1` };
    const entries = (await sitemap()).filter(({ url }) => url.endsWith('/bds/b1'));
    expect(entries).toEqual([
      { url: languages.fr, alternates: { languages } },
      { url: languages.en, alternates: { languages } },
    ]);
  });

  it('has the charter only once it is active, at its own address', async () => {
    const charterUrls = async () => (await sitemap()).map(({ url }) => url).filter((url) => url.includes('chartes'));

    vi.mocked(fetchLegalPage).mockResolvedValue({ ...charter, active: false });
    expect(await charterUrls()).toEqual([]);

    vi.mocked(fetchLegalPage).mockResolvedValue({ ...charter, active: true });
    expect(await charterUrls()).toEqual([`${site}/fr/chartes`, `${site}/en/chartes`]);
  });

  it('is announced in robots.txt', async () => {
    const { default: robots } = await import('@/app/robots');
    expect(robots().sitemap).toBe(`${site}/sitemap.xml`);
  });
});
