import { AsyncLocalStorage } from 'node:async_hooks';
import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';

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
 * inside `unstable_cache`, where `cachedRead` has already awaited it.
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

/**
 * Cache a public read across requests. The arguments are part of the key.
 * A failed read is not stored, so an outage is never cached as content.
 */
export function cachedRead<Args extends unknown[], Result>(
  name: string,
  read: (...args: Args) => Promise<Result>,
): (...args: Args) => Promise<Result> {
  const cached = unstable_cache(
    (...args: any[]) =>
      insideCachedRead.run(true, async () => serialize(await read(...(args as Args)))),
    [name, DEPLOYMENT],
    { tags: [PUBLIC_CONTENT_TAG], revalidate: MAX_AGE_SECONDS },
  );
  return async (...args) => {
    await connection();
    return deserialize<Result>(await cached(...args));
  };
}
