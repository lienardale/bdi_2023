import { createElement, type ComponentProps } from 'react';
import { defineRouting } from 'next-intl/routing';
import { createNavigation } from 'next-intl/navigation';

export const routing = defineRouting({
  locales: ['fr', 'en'],
  defaultLocale: 'fr',
});

const navigation = createNavigation(routing);
export const { redirect, usePathname, useRouter } = navigation;

/**
 * Links do not preload their page. Every public page renders on request, so a
 * preload brings about 500 bytes that save the visitor nothing, yet costs a
 * server call, and a list page holds thousands of links. In December 2026,
 * crawlers that run scripts made 3 out of 4 of the site's requests that way.
 */
export function Link(props: ComponentProps<typeof navigation.Link>) {
  return createElement(navigation.Link, { prefetch: false, ...props });
}
