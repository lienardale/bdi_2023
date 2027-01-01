import { resolveRobots } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data';
import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';
import { routes } from '@/vercel.json';

const META = 'Mozilla/5.0 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))';
const META_TRAINING = 'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)';
const OPENAI_SEARCH =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36; compatible; OAI-SearchBot/1.4; +https://openai.com/searchbot';
// Opens a page because someone asked ChatGPT for it.
const CHATGPT_USER = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot';
const LINK_PREVIEW = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

/** Whether Vercel refuses the request, as its firewall reads the routes. */
function isRefused(path: string, headers: Record<string, string>): boolean {
  return routes.some(
    ({ src, has }) =>
      new RegExp(src).test(path) &&
      has.every(({ key, value }) => key in headers && new RegExp(`^${value ?? '.*'}$`).test(headers[key])),
  );
}

describe("Meta's AI crawlers and OpenAI's search crawler", () => {
  it.each([META, META_TRAINING, OPENAI_SEARCH])('can read the public pages: %s', (agent) => {
    for (const path of ['/', '/fr', '/en/bds', '/fr/authors/1', '/fr/administration', '/brands/bdi/logo.jpg', '/robots.txt']) {
      expect(isRefused(path, { 'user-agent': agent }), path).toBe(false);
    }
  });

  it.each([META, META_TRAINING, OPENAI_SEARCH])('are refused on sign-in, admin and API addresses: %s', (agent) => {
    for (const path of ['/fr/login', '/en/login', '/login', '/fr/admin', '/en/admin/bds/create', '/api/event/1/ics']) {
      expect(isRefused(path, { 'user-agent': agent }), path).toBe(true);
    }
  });

  it.each([META, META_TRAINING, OPENAI_SEARCH])('cannot preload pages: %s', (agent) => {
    expect(isRefused('/fr/bds', { 'user-agent': agent, 'next-router-prefetch': '1' })).toBe(true);
  });

  it("get the same robots.txt rules as everyone, Meta's by name", () => {
    expect(resolveRobots(robots())).toMatch(/^User-Agent: \*\nUser-Agent: meta-webindexer\nUser-Agent: meta-externalagent\nAllow: /);
  });
});

it('leaves visitors, link previews and ChatGPT users alone', () => {
  for (const agent of [LINK_PREVIEW, CHATGPT_USER, 'Mozilla/5.0 (Macintosh) Safari/605.1.15']) {
    for (const path of ['/fr/login', '/fr/admin', '/api/event/1/ics', '/fr']) {
      expect(isRefused(path, { 'user-agent': agent, 'next-router-prefetch': '1' }), path).toBe(false);
    }
  }
});
