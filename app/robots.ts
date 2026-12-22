import type { MetadataRoute } from 'next';

/** Search and filter URLs multiply without end; crawlers get the plain pages. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      // Scripts, styles and resized images carry query strings but are needed to render.
      allow: '/_next/',
      disallow: ['/api/', '/*/admin', '/*/login', '/*?*'],
    },
  };
}
