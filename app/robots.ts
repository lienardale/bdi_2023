import type { MetadataRoute } from 'next';

/**
 * Meta's AI crawlers made about four in five of BDI's requests in late December
 * 2026. Blocking them can keep the sites out of Meta AI's answers. Link previews
 * on Facebook come from another crawler, `facebookexternalhit`: leave it allowed.
 */
const META_AI_CRAWLERS = ['meta-webindexer', 'meta-externalagent'];

/** Search and filter URLs multiply without end; crawlers get the plain pages. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        // Scripts, styles and resized images carry query strings but are needed to render.
        allow: '/_next/',
        disallow: ['/api/', '/*/admin', '/*/login', '/*?*'],
      },
      { userAgent: META_AI_CRAWLERS, disallow: '/' },
    ],
  };
}
