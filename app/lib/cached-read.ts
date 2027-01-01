import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { unstable_cache } from 'next/cache';
import { after, connection } from 'next/server';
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

/**
 * How long a server instance trusts its memory before asking the cache again.
 * Edits do not wait for this; it only lets `MAX_AGE_SECONDS` apply on a server
 * that runs for weeks.
 */
const KEEP_IN_MEMORY_MS = 6 * 60 * 60 * 1000;

/** A new deployment may select other columns, so it never reads old entries. */
const DEPLOYMENT = process.env.VERCEL_DEPLOYMENT_ID ?? 'local';

const insideCachedRead = new AsyncLocalStorage<true>();

/**
 * Keeps a database read out of the build's prerendering. `connection()` throws
 * inside `unstable_cache`. Whatever uses `cachedContent` must not be prerendered
 * during the build, where there is no database: see the pages' `generateStaticParams`.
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
type Content<R extends Reads> = { [Key in keyof R]: () => Promise<Awaited<ReturnType<R[Key]>>> };

/**
 * Cache everything the public pages show, in a few parts read together.
 *
 * Neon bills a wake-up as five minutes however small the query. Cached page by
 * page, a crawler opening 1,100 pages kept it awake for hours after each
 * deployment or admin edit. Now a visitor waits only for the parts of their own
 * page, and the others are read right after, while the database is awake.
 *
 * Two kinds of entries, because Vercel counts cache reads per 8 KB:
 * - a stamp, tiny, looked up once per request and renewed by every edit;
 * - the parts under that stamp (an entry may not exceed 2 MB), looked up once
 *   per server instance, then kept in memory.
 *
 * The stamp is renewed before the database is read, so a read that was under
 * way during an edit is stored under the old stamp and never shown again.
 *
 * The results are shared between requests: callers must not modify them.
 */
export function cachedContent<R extends Reads>(name: string, reads: R): Content<R> {
  const keys = Object.keys(reads);
  const tags = [PUBLIC_CONTENT_TAG];
  const held = new Map<string, { stamp: string; since: number; value: Promise<unknown> }>();
  let renewed = { stamp: '', at: -1 };
  /** Stamps for which this instance had to query the database. */
  const queried = new Set<string>();

  // Past its age, a part is still served while the database is read again, and
  // it stays if the database does not answer.
  const cachedPart = unstable_cache(
    (stamp: string, key: string) => {
      queried.add(stamp);
      return insideCachedRead.run(true, async () => serialize(await reads[key]()));
    },
    [name, 'part', DEPLOYMENT],
    { tags, revalidate: MAX_AGE_SECONDS },
  );

  // Requests that arrive together share one load.
  const load = (stamp: string, key: string): Promise<unknown> => {
    const kept = held.get(key);
    const current = kept?.stamp === stamp ? kept : undefined;
    if (current && Date.now() - current.since < KEEP_IN_MEMORY_MS) return current.value;

    const value = cachedPart(stamp, key).then(
      (text) => deserialize(text),
      (error) => {
        if (current) return current.value;
        throw error;
      },
    );
    held.set(key, { stamp, since: Date.now(), value });
    value.catch(() => {
      if (held.get(key)?.value === value) held.delete(key);
    });
    return value;
  };

  // `cache`: the layout and the page both ask, one lookup answers the request.
  const currentStamp = cache(async () => {
    const asked = performance.now();
    const renew = async () => {
      // Requests that find no stamp at the same moment take the same new one.
      // One made before this request asked may be older than an edit.
      if (renewed.at <= asked) renewed = { stamp: randomUUID(), at: performance.now() };
      return renewed.stamp;
    };
    return unstable_cache(renew, [name, 'stamp', DEPLOYMENT], { tags, revalidate: false })();
  });

  const read = async (key: string) => {
    const stamp = await currentStamp();
    const value = await load(stamp, key);
    if (queried.delete(stamp)) after(() => Promise.allSettled(keys.map((other) => load(stamp, other))));
    return value;
  };

  return Object.fromEntries(keys.map((key) => [key, () => read(key)])) as Content<R>;
}
