// @vitest-environment node
import { createServer, type Server } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { encodeReply } from 'next/dist/compiled/react-server-dom-webpack/client.node';
import { encode } from 'next-auth/jwt';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brands, type BrandId } from '@/config/brand';

/**
 * What only the Docker image can get wrong: files left out of it, the wrong
 * brand, a covers folder it cannot write. scripts/smoke-image.sh starts the
 * containers and sets these variables; without them the file is skipped.
 */
const {
  TEST_BASE_URL: BASE_URL,
  TEST_BRAND: BRAND,
  TEST_AUTH_SECRET: AUTH_SECRET,
  TEST_ADMIN_EMAIL: ADMIN_EMAIL,
  TEST_EVENT_ID: EVENT_ID,
  TEST_COVERS_DIR: COVERS_DIR,
} = process.env;

// The public address, as the reverse proxy passes it on. The containers get the
// same one in AUTH_URL.
const PUBLIC_URL = 'https://www.example.test';
const PROXY_HEADERS = { 'x-forwarded-host': 'www.example.test', 'x-forwarded-proto': 'https' };
const SESSION_COOKIE = '__Secure-authjs.session-token';

describe.skipIf(!COVERS_DIR)('Docker image', () => {
  it('serves its own brand, with its styles and images', async () => {
    const html = await (await fetch(`${BASE_URL}/fr`)).text();
    expect(html).toContain(`brand-${BRAND}`);

    const css = html.match(/\/_next\/static\/[^"]+\.css/)?.[0];
    expect(css).toBeDefined();
    const { assets } = brands[BRAND as BrandId];
    for (const file of [css!, assets.logo, assets.hero]) {
      expect((await fetch(`${BASE_URL}${file}`)).status, file).toBe(200);
    }
  });

  it('keeps visitors on the public address when it redirects', async () => {
    for (const page of ['/', '/fr/admin']) {
      const res = await fetch(`${BASE_URL}${page}`, { redirect: 'manual', headers: PROXY_HEADERS });
      expect(res.status, page).toBe(307);
      const location = new URL(res.headers.get('location')!, PUBLIC_URL);
      expect(location.origin, page).toBe(PUBLIC_URL);
    }
  });

  it('gives Google the public callback address', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/providers`, { headers: PROXY_HEADERS });
    const { google } = await res.json();
    expect(google.callbackUrl).toBe(`${PUBLIC_URL}/api/auth/callback/google`);
  });

  it('keeps the main pages, the same for every visitor', async () => {
    for (const page of ['/fr', '/en', '/fr/contact', `/en/events/${EVENT_ID}`]) {
      await fetch(`${BASE_URL}${page}`);
      const again = await fetch(`${BASE_URL}${page}`);
      expect(again.headers.get('x-nextjs-cache'), page).toBe('HIT');
      expect(again.headers.get('set-cookie'), page).toBeNull();
      expect(await again.text(), page).toContain(`<html lang="${page.slice(1, 3)}"`);
    }
  });

  describe('saving an event in the admin', () => {
    // Stands in for Facebook: an event page, and the cover it points at.
    const cover = Buffer.from([0xff, 0xd8, 0xff, ...Array(64).fill(7)]);
    let facebook: Server;
    let facebookUrl: string;

    beforeAll(async () => {
      facebook = createServer((req, res) => {
        if (req.url === '/scontent/cover.jpg') {
          res.setHeader('content-type', 'image/jpeg').end(cover);
        } else {
          res.setHeader('content-type', 'text/html')
            .end(`<meta property="og:image" content="${facebookUrl}/scontent/cover.jpg">`);
        }
      });
      await new Promise<void>((resolve) => facebook.listen(0, '0.0.0.0', resolve));
      facebookUrl = `http://host.docker.internal:${(facebook.address() as AddressInfo).port}`;
    });

    afterAll(() => {
      facebook.close();
    });

    it('stores its cover in COVERS_DIR and shows it on the public page', async () => {
      const publicPage = `${BASE_URL}/fr/events/${EVENT_ID}`;
      const before = await fetch(publicPage);
      expect(before.status).toBe(200);
      expect(await before.text()).not.toContain('/media/covers/');

      const session = await encode({
        token: { name: 'Smoke test', email: ADMIN_EMAIL, role: 'admin' },
        secret: AUTH_SECRET!,
        salt: SESSION_COOKIE,
      });
      const headers = { ...PROXY_HEADERS, origin: PUBLIC_URL, cookie: `${SESSION_COOKIE}=${session}` };
      const editPage = `${BASE_URL}/fr/admin/events/${EVENT_ID}/edit`;
      const edit = await fetch(editPage, { headers, redirect: 'manual' });
      expect(edit.status).toBe(200);

      // Call the form's Server Action the way the browser does.
      const { document } = new JSDOM(await edit.text()).window;
      const { form } = document.querySelector<HTMLInputElement>('input[name=fb_event]')!;
      const action = form!.querySelector<HTMLInputElement>('input[name^="$ACTION_"][name$=":0"]')!;
      const fields = new FormData();
      for (const name of ['name', 'date', 'hour', 'place']) {
        fields.append(name, form!.querySelector<HTMLInputElement>(`[name=${name}]`)!.value);
      }
      fields.append('fb_event', `${facebookUrl}/facebook.com/events/1`);
      const saved = await fetch(editPage, {
        method: 'POST',
        headers: { ...headers, 'next-action': JSON.parse(action.value).id },
        body: await encodeReply([EVENT_ID, {}, fields]),
      });
      expect(saved.status).toBe(200);
      expect(await saved.text()).toContain('"success":true');

      const files = readdirSync(COVERS_DIR!);
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(new RegExp(`^${EVENT_ID}-[0-9a-f]{12}\\.jpg$`));
      expect(readFileSync(path.join(COVERS_DIR!, files[0]))).toEqual(cover);
      expect(await (await fetch(publicPage)).text()).toContain(`/media/covers/${files[0]}`);
    });
  });
});
