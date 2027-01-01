export const dynamic = 'force-dynamic';

/**
 * Says that the server answers, nothing more. It must not query the database:
 * on Vercel, an uptime check would keep Neon awake and use up its free quota.
 */
export function GET() {
  return Response.json({ status: 'ok' });
}
