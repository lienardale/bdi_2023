import { resolveRobots } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data';
import { describe, expect, it } from 'vitest';
import robots from '@/app/robots';

describe('robots.txt', () => {
  const groups = resolveRobots(robots()).trim().split('\n\n');

  it("keeps Meta's AI crawlers out of the whole site", () => {
    expect(groups).toContain('User-Agent: meta-webindexer\nUser-Agent: meta-externalagent\nDisallow: /');
  });

  it('leaves the plain pages open to every other crawler, link previews included', () => {
    const everyone = groups.find((group) => group.startsWith('User-Agent: *\n'));
    expect(everyone?.split('\n')).not.toContain('Disallow: /');
    expect(groups.join('\n')).not.toMatch(/facebookexternalhit/i);
  });
});
