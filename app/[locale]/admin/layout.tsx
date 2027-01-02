import AdminSidebar from '@/app/ui/admin/sidebar';
import { RememberSession } from '@/app/ui/home/session-link';
import { Link } from '@/i18n/routing';
import { auth, signOut } from '@/auth';
import { redirect } from 'next/navigation';
import { ArrowUturnLeftIcon, PowerIcon } from '@heroicons/react/24/outline';
import { getTranslations, getLocale } from 'next-intl/server';
import { brand } from '@/config/brand';
import { isAdminEditingPaused } from '@/app/lib/auth-utils';
import { fetchLegalPage } from '@/app/lib/data';
import { resolveLegalTitle } from '@/app/lib/legal-page';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  const locale = await getLocale();

  if (!session?.user) {
    redirect(`/${locale}/login`);
  }

  if (session.user.role !== 'admin') {
    redirect(`/${locale}/forbidden`);
  }

  const t = await getTranslations('admin');
  const tCommon = await getTranslations('common');

  // The legal page's name is admin-editable, so the sidebar entry follows it
  // instead of the fixed translation. AdminSidebar is a client component.
  const legalPage = await fetchLegalPage();
  const legalLabel = resolveLegalTitle(legalPage, locale, t('legal'));

  return (
    <div className="flex h-screen flex-col md:flex-row md:overflow-hidden">
      <RememberSession signedIn />
      <div className="w-full flex-none md:w-64">
        <div className="flex h-full flex-col px-3 py-4 md:px-2 bg-sidebar text-sidebar-foreground">
          <Link
            className={`mb-2 ${brand.compactMobileNav ? 'hidden md:flex' : 'flex'} h-20 items-center justify-center rounded-md p-4 md:h-40`}
            href="/admin"
          >
            <img
              src={brand.assets.logo}
              alt={brand.longName}
              className="h-12 md:h-24 shrink-0 object-contain rounded-md"
            />
          </Link>
          <div className="flex grow flex-row justify-between space-x-2 overflow-x-auto md:flex-col md:space-x-0 md:space-y-2 md:overflow-x-visible">
            <AdminSidebar legalLabel={legalLabel} />
            <div className="hidden h-auto w-full grow rounded-md bg-sidebar-border/20 md:block"></div>
            <div className="flex items-center gap-2 md:flex-col md:items-stretch">
              <Link
                href="/"
                aria-label={t('backToSite')}
                className="flex h-[48px] items-center justify-center gap-2 rounded-md p-3 text-sm font-medium text-sidebar-foreground hover:bg-white hover:text-primary md:justify-start md:px-3"
              >
                <ArrowUturnLeftIcon className="w-6" aria-hidden="true" />
                <span className="hidden md:block">{t('backToSite')}</span>
              </Link>
              <form
                action={async () => {
                  'use server';
                  await signOut({ redirectTo: `/${locale}/login` });
                }}
              >
                <button className="flex h-[48px] w-full grow items-center justify-center gap-2 rounded-md p-3 text-sm font-medium text-sidebar-foreground hover:bg-white hover:text-primary md:flex-none md:justify-start md:p-2 md:px-3">
                  <PowerIcon className="w-6" />
                  <div className="hidden md:block">{tCommon('signOut')}</div>
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
      <div className="grow bg-background p-6 md:overflow-y-auto md:p-12">
        {isAdminEditingPaused() ? (
          <div role="status" className="max-w-xl">
            <h1 className="mb-4 text-2xl font-bold">{t('editingPausedTitle')}</h1>
            <p>{t('editingPausedBody')}</p>
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
