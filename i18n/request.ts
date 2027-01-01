import { getRequestConfig } from 'next-intl/server';
import { locale as localeInUrl } from 'next/root-params';
import { routing } from './routing';

export default getRequestConfig(async (request) => {
  // Reading the URL instead of a request header lets pages be prerendered, and
  // lets public pages skip the proxy. Server actions have no URL parameters.
  let locale: string | undefined;
  try {
    locale = await localeInUrl();
  } catch {
    locale = await request.requestLocale; // reads the headers as soon as it is accessed
  }

  if (!locale || !routing.locales.includes(locale as any)) {
    locale = routing.defaultLocale;
  }

  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
