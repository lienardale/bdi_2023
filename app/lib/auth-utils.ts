import { auth } from '@/auth';

// Re-export pure helpers so existing imports keep working
export { getAdminEmails, isAdminEmail } from './admin-emails';

const IMPORT_EMAIL = 'alienard.dev@gmail.com';

/**
 * True while admin editing is paused (ADMIN_EDITING_PAUSED=true), for example
 * when the site runs on interim data that a full import will replace.
 */
export function isAdminEditingPaused(): boolean {
  return process.env.ADMIN_EDITING_PAUSED === 'true';
}

/** Guards every admin Server Action, so a pause blocks all of them here. */
export async function requireAdmin(): Promise<void> {
  const session = await auth();
  if (!session?.user || session.user.role !== 'admin') {
    throw new Error('Unauthorized');
  }
  if (isAdminEditingPaused()) {
    throw new Error('Admin editing is paused');
  }
}

export async function requireAdminApi(): Promise<Response | null> {
  const session = await auth();
  if (!session?.user || session.user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return null;
}

export async function requireImportApi(): Promise<Response | null> {
  const session = await auth();
  if (!session?.user || session.user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (session.user.email !== IMPORT_EMAIL) {
    return new Response(JSON.stringify({ error: 'Import restricted' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (isAdminEditingPaused()) {
    return new Response(JSON.stringify({ error: 'Admin editing is paused' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return null;
}

export async function canImport(): Promise<boolean> {
  const session = await auth();
  return session?.user?.email === IMPORT_EMAIL;
}
