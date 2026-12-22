import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}));

import { getAdminEmails, isAdminEmail, requireAdmin, requireAdminApi, requireImportApi } from '@/app/lib/auth-utils';
import { auth } from '@/auth';

const mockAuth = vi.mocked(auth);

describe('getAdminEmails', () => {
  it('parses ADMIN_EMAILS env var', () => {
    process.env.ADMIN_EMAILS = 'a@b.com, c@d.com';
    expect(getAdminEmails()).toEqual(['a@b.com', 'c@d.com']);
  });

  it('returns empty array when not set', () => {
    delete process.env.ADMIN_EMAILS;
    expect(getAdminEmails()).toEqual([]);
  });
});

describe('isAdminEmail', () => {
  beforeEach(() => {
    process.env.ADMIN_EMAILS = 'admin@test.com,other@test.com';
  });

  it('returns true for admin email', () => {
    expect(isAdminEmail('admin@test.com')).toBe(true);
  });

  it('returns false for non-admin email', () => {
    expect(isAdminEmail('user@test.com')).toBe(false);
  });
});

describe('requireAdmin', () => {
  it('does not throw for admin user', async () => {
    mockAuth.mockResolvedValue({
      user: { role: 'admin', email: 'a@b.com' },
      expires: '',
    });
    await expect(requireAdmin()).resolves.toBeUndefined();
  });

  it('throws for non-admin user', async () => {
    mockAuth.mockResolvedValue({
      user: { role: 'user', email: 'a@b.com' },
      expires: '',
    });
    await expect(requireAdmin()).rejects.toThrow('Unauthorized');
  });

  it('throws when no session', async () => {
    mockAuth.mockResolvedValue(null);
    await expect(requireAdmin()).rejects.toThrow('Unauthorized');
  });
});

describe('requireAdminApi', () => {
  it('returns null for admin user', async () => {
    mockAuth.mockResolvedValue({
      user: { role: 'admin', email: 'a@b.com' },
      expires: '',
    });
    const result = await requireAdminApi();
    expect(result).toBeNull();
  });

  it('returns 403 Response for non-admin', async () => {
    mockAuth.mockResolvedValue({
      user: { role: 'user', email: 'a@b.com' },
      expires: '',
    });
    const result = await requireAdminApi();
    expect(result).toBeInstanceOf(Response);
    expect(result!.status).toBe(403);
  });

  it('returns 403 Response when no session', async () => {
    mockAuth.mockResolvedValue(null);
    const result = await requireAdminApi();
    expect(result).toBeInstanceOf(Response);
    expect(result!.status).toBe(403);
  });
});

describe('while admin editing is paused', () => {
  beforeEach(() => {
    vi.stubEnv('ADMIN_EDITING_PAUSED', 'true');
    mockAuth.mockResolvedValue({
      user: { role: 'admin', email: 'alienard.dev@gmail.com' },
      expires: '',
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('blocks admin actions', async () => {
    await expect(requireAdmin()).rejects.toThrow('Admin editing is paused');
  });

  it('blocks imports', async () => {
    expect((await requireImportApi())?.status).toBe(503);
  });

  it('still allows read-only exports', async () => {
    expect(await requireAdminApi()).toBeNull();
  });

  it('lets imports through again once lifted', async () => {
    vi.stubEnv('ADMIN_EDITING_PAUSED', 'false');
    expect(await requireImportApi()).toBeNull();
  });
});
