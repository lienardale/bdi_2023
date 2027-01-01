import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';
import { cache } from 'react';

/** Every cached public read carries this tag; admin writes expire it. */
export const PUBLIC_CONTENT_TAG = 'public-content';

/**
 * Admin writes expire the cache immediately, but only their own deployment's.
 * This bounds how long production can miss a change made elsewhere: in SQL, by
 * a script, or from a preview (which shares the production database). It is
 * long on purpose: each expiry wakes the database, and the free plan's compute
 * allowance is what took the site down in autumn 2026.
 */
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/** A new deployment may select other columns, so it never reads old entries. */
const DEPLOYMENT = process.env.VERCEL_DEPLOYMENT_ID ?? 'local';

const insideCachedRead = new AsyncLocalStorage<true>();

/**
 * Keeps a database read out of the build's prerendering. `connection()` throws
 * inside `unstable_cache`, where `cachedContent` has already awaited it.
 */
export async function requestTime(): Promise<void> {
  if (!insideCachedRead.getStore()) await connection();
}

const DATE_KEY = '$date';

/** JSON that brings `Date`s back as `Date`s; a Prisma `Decimal` becomes a string. */
export function serialize(value: unknown): string {
  return JSON.stringify(value, function (this: any, key, current) {
    // `Date#toJSON` has already run on `current`; the holder has the original.
    const original = this[key];
    return original instanceof Date ? { [DATE_KEY]: original.toISOString() } : current;
  });
}

export function deserialize<T>(text: string): T {
  return JSON.parse(text, (_key, current) =>
    current && typeof current === 'object' && typeof current[DATE_KEY] === 'string'
      ? new Date(current[DATE_KEY])
      : current,
  );
}

type Reads = Record<string, () => Promise<unknown>>;
type Content<R extends Reads> = { [Key in keyof R]: Awaited<ReturnType<R[Key]>> };

/**
 * Cache everything the public pages show, read from the database in one go.
 *
 * Neon bills a wake-up as five minutes however small the query. Cached page by
 * page, a crawler opening 1,100 pages kept it awake for hours after each
 * deployment or admin edit. Read together, one wake-up fills the whole cache.
 *
 * Two kinds of entries, because Vercel counts cache reads per 8 KB:
 * - a version, tiny, looked up on every call;
 * - the content of that version, one entry per key of `reads` (an entry may
 *   not exceed 2 MB), looked up once per server instance, then kept in memory.
 *
 * The result is shared between requests: callers must not modify it.
 */
export function cachedContent<R extends Reads>(name: string, reads: R): () => Promise<Content<R>> {
  const keys = Object.keys(reads);
  const options = { tags: [PUBLIC_CONTENT_TAG], revalidate: MAX_AGE_SECONDS };
  const readParts = async (wanted: string[]) =>
    new Map(await Promise.all(wanted.map(async (key) => [key, serialize(await reads[key]())] as const)));

  // What the latest version was made from, until it is stored under that version.
  let unsaved: { version: string; parts: Map<string, string> } | undefined;
  let held: { version: string; content: Promise<Content<R>> } | undefined;

  // A version only exists once its content has been read. While the database is
  // down, the expired version and its content therefore keep being served.
  const cachedVersion = unstable_cache(
    () =>
      insideCachedRead.run(true, async () => {
        const parts = await readParts(keys);
        const version = randomUUID();
        unsaved = { version, parts };
        return version;
      }),
    [name, 'version', DEPLOYMENT],
    options,
  );

  const cachedPart = unstable_cache(
    (version: string, key: string) =>
      insideCachedRead.run(true, async () => {
        const parts = unsaved?.version === version ? unsaved.parts : await readParts([key]);
        return parts.get(key)!;
      }),
    [name, 'part', DEPLOYMENT],
    options,
  );

  const load = async (version: string) => {
    const parts = await Promise.all(
      keys.map(async (key) => [key, deserialize(await cachedPart(version, key))] as const),
    );
    if (unsaved?.version === version) unsaved = undefined;
    return Object.fromEntries(parts) as Content<R>;
  };

  // `cache`: the layout and the page both ask, one lookup answers the request.
  return cache(async () => {
    await connection();
    const version = await cachedVersion();
    if (held?.version !== version) {
      const loading = { version, content: load(version) };
      held = loading;
      loading.content.catch(() => {
        if (held === loading) held = undefined;
      });
    }
    return held.content;
  });
}
