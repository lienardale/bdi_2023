import { describe, it, expect, vi } from 'vitest';

// These tests talk to a real dev server, which compiles each route on its first
// request. On a cold cache that regularly exceeds vitest's 5s default — whichever
// route is hit first pays for the shared chunk graph (measured ~10s) — so the
// whole file gets a budget that reflects compile time rather than response time.
vi.setConfig({ testTimeout: 30000 });

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';
const SKIP = !process.env.TEST_BASE_URL && process.env.CI === 'true';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

async function fetchRoute(path: string) {
  return fetch(`${BASE_URL}${path}`, { redirect: 'manual' });
}

describe.skipIf(SKIP)('Public pages', () => {
  it('GET /fr returns 200', async () => {
    const res = await fetchRoute('/fr');
    expect(res.status).toBe(200);
  });

  it('GET /en returns 200', async () => {
    const res = await fetchRoute('/en');
    expect(res.status).toBe(200);
  });

  it('GET /fr/login returns 200', async () => {
    const res = await fetchRoute('/fr/login');
    expect(res.status).toBe(200);
  });

  it('GET /en/login returns 200', async () => {
    const res = await fetchRoute('/en/login');
    expect(res.status).toBe(200);
  });
});

describe.skipIf(SKIP)('Dashboard pages (public)', () => {
  it('GET /fr returns 200', async () => {
    const res = await fetchRoute('/fr');
    expect(res.status).toBe(200);
  });

  it('GET /en returns 200', async () => {
    const res = await fetchRoute('/en');
    expect(res.status).toBe(200);
  });

  it('GET /fr/events returns 200', async () => {
    const res = await fetchRoute('/fr/events');
    expect(res.status).toBe(200);
  });

  it('GET /fr/bds returns 200', async () => {
    const res = await fetchRoute('/fr/bds');
    expect(res.status).toBe(200);
  });

  it('GET /fr/authors returns 200', async () => {
    const res = await fetchRoute('/fr/authors');
    expect(res.status).toBe(200);
  });

  it('GET /fr/contact returns 200', async () => {
    const res = await fetchRoute('/fr/contact');
    expect(res.status).toBe(200);
  });

  it.each(['/fr/publishers', '/en/events', '/en/bds', '/en/authors', '/en/publishers', '/en/contact'])(
    'GET %s returns 200',
    async (path) => {
      const res = await fetchRoute(path);
      expect(res.status).toBe(200);
    },
  );

  it.each(['/fr/mentions-legales', '/en/mentions-legales'])('GET %s returns 200', async (path) => {
    const res = await fetchRoute(path);
    expect(res.status).toBe(200);
  });

  // The admin-managed page is hidden in a freshly migrated database, and /legal
  // is the slug it ships with: until an admin activates it, /legal is free.
  it.each([
    ['/mentions-legales', '/fr/mentions-legales'],
    ['/fr/legal', '/fr/mentions-legales'],
    ['/en/legal-notice', '/en/mentions-legales'],
  ])('GET %s leads to %s', async (path, target) => {
    const res = await fetchRoute(path);
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get('location') ?? '', BASE_URL).pathname).toBe(target);
  });

  // The admin-managed page is served by a dynamic segment at the top of the (dashboard)
  // group, so it sees every otherwise-unmatched single-segment URL. Those must
  // still 404 rather than render it.
  it('GET /fr/<unknown> returns 404', async () => {
    const res = await fetchRoute('/fr/pas-une-page');
    expect(res.status).toBe(404);
  });
});

// Regression guard for the la-bdi.fr outage (P2022 "column does not exist").
// A column present in the Prisma client but missing from the DB (i.e. a
// migration that never reached the DB) makes DB-backed pages throw. The list
// AND detail pages for authors select the affected column, so both 500 — we
// assert the list is 200 *first* so the test fails loudly instead of skipping
// when there's nothing to scrape. The homepage streams its shell before the
// failing query, so it returns 200 even on error; we still assert it isn't the
// Next.js production server-error page (the exact symptom seen on prod).
describe.skipIf(SKIP)('Detail pages (DB-backed) render without server errors', () => {
  async function firstId(listPath: string, segment: string, ctx: { skip: () => void }) {
    const list = await fetchRoute(listPath);
    expect(list.status).toBe(200); // a missing DB column 500s the list page — fail, don't skip
    const id = (await list.text()).match(new RegExp(`/${segment}/(${UUID})`, 'i'))?.[1];
    if (!id) ctx.skip(); // list is healthy but the DB is empty — nothing to open
    return id as string;
  }

  it('GET /fr/authors/[id] returns 200', async (ctx) => {
    const id = await firstId('/fr/authors', 'authors', ctx);
    const res = await fetchRoute(`/fr/authors/${id}`);
    expect(res.status).toBe(200);
  }, 20000); // DB-backed list + detail can be slow against a dev server with full seed data

  it('GET /fr/bds/[id] returns 200', async (ctx) => {
    const id = await firstId('/fr/bds', 'bds', ctx);
    const res = await fetchRoute(`/fr/bds/${id}`);
    expect(res.status).toBe(200);
  }, 20000);

  it('GET /fr homepage does not render the server-error page', async () => {
    const res = await fetchRoute('/fr');
    const html = await res.text();
    // Next.js prints this when a Server Component render throws in production.
    expect(html).not.toContain('Application error');
    expect(html).not.toContain('server-side exception');
  });
});

describe.skipIf(SKIP)('Admin pages (unauthenticated → redirect)', () => {
  it('GET /fr/admin redirects to login', async () => {
    const res = await fetchRoute('/fr/admin');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });

  it('GET /fr/admin/events redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/events');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });

  it('GET /fr/admin/bds redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/bds');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });

  it('GET /fr/admin/authors redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/authors');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });

  it('GET /fr/admin/import-export redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/import-export');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  }, 15000);

  it('GET /fr/admin/contact redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/contact');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });

  it('GET /fr/admin/legal redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/legal');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });

  it('GET /fr/admin/home redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/home');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });

  it('GET /fr/admin/home?section=instagram redirects to login', async () => {
    const res = await fetchRoute('/fr/admin/home?section=instagram');
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toContain('/fr/login');
  });
});

describe.skipIf(SKIP)('API routes', () => {
  // Also fails if proxy.ts starts redirecting it to a locale.
  it('GET /api/health returns 200', async () => {
    const res = await fetchRoute('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('GET /api/auth/providers returns 200', async () => {
    const res = await fetchRoute('/api/auth/providers');
    expect(res.status).toBe(200);
  });

  it('GET /api/admin/export/events returns 403 when unauthenticated', async () => {
    const res = await fetchRoute('/api/admin/export/events');
    expect(res.status).toBe(403);
  });
});

// proxy.ts sends the addresses it handles to a language, where these do not
// exist: that broke robots.txt until December 2026.
describe.skipIf(SKIP)('Files for search engines', () => {
  it('GET /robots.txt gives the address of the site map', async () => {
    const res = await fetchRoute('/robots.txt');
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/^Sitemap: https:\/\/www\.[a-z-]+\.fr\/sitemap\.xml$/m);
  });

  it('GET /sitemap.xml lists pages that open', async () => {
    const res = await fetchRoute('/sitemap.xml');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/xml');

    const urls = [...(await res.text()).matchAll(/<loc>(.+?)<\/loc>/g)].map(([, url]) => new URL(url));
    const first = ['events', 'bds', 'authors', 'publishers'].map((list) =>
      urls.find(({ pathname }) => pathname.startsWith(`/fr/${list}/`)),
    );
    // An empty database has no such page to open.
    for (const url of [urls[0], ...first.filter((url) => url !== undefined)]) {
      expect((await fetchRoute(url.pathname)).status, url.pathname).toBe(200);
    }
  });
});

describe.skipIf(SKIP)('Security headers', () => {
  it('includes X-Frame-Options: DENY', async () => {
    const res = await fetchRoute('/fr');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });

  it('includes X-Content-Type-Options: nosniff', async () => {
    const res = await fetchRoute('/fr');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('includes Strict-Transport-Security', async () => {
    const res = await fetchRoute('/fr');
    const hsts = res.headers.get('strict-transport-security');
    expect(hsts).toBeTruthy();
    expect(hsts).toContain('max-age=');
  });

  it('includes Referrer-Policy', async () => {
    const res = await fetchRoute('/fr');
    expect(res.headers.get('referrer-policy')).toBeTruthy();
  });

  it('includes Permissions-Policy', async () => {
    const res = await fetchRoute('/fr');
    expect(res.headers.get('permissions-policy')).toBeTruthy();
  });
});
