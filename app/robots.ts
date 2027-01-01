import type { MetadataRoute } from 'next';
import { brand } from '@/config/brand';

/**
 * Search and filter URLs multiply without end; crawlers get the plain pages.
 *
 * Meta's AI crawlers are named because they kept requesting `/api/` while the
 * rules were only given to `*`. On Vercel, the `routes` in vercel.json also
 * refuse them there and on sign-in and admin pages, and refuse any preload they
 * make: in December 2026, preloads were nine in ten of their requests, and they
 * made about four in five of BDI's.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: ['*', 'meta-webindexer', 'meta-externalagent'],
      // Scripts, styles and resized images carry query strings but are needed to render.
      allow: '/_next/',
      disallow: ['/api/', '/*/admin', '/*/login', '/*?*'],
    },
    sitemap: `https://${brand.domain}/sitemap.xml`,
  };
}
