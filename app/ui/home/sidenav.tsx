import { Link } from '@/i18n/routing';
import NavLinks from '@/app/ui/home/nav-links';
import LanguageSwitcher from '@/app/ui/language-switcher';
import SessionLink from '@/app/ui/home/session-link';
import { getTranslations, getLocale } from 'next-intl/server';
import { brand } from '@/config/brand';
import { fetchLegalPage } from '@/app/lib/public-data';
import { resolveLegalTitle } from '@/app/lib/legal-page';

export default async function SideNav() {
  const t = await getTranslations('common');
  const locale = await getLocale();
  // NavLinks is a client component and cannot query the database itself, so its
  // label and href — both admin-editable — are resolved here.
  const legalPage = await fetchLegalPage();
  const legalLink = legalPage?.active
    ? {
        name: resolveLegalTitle(legalPage, locale, t('legal')),
        href: `/${legalPage.slug}`,
      }
    : null;

  return (
    <nav aria-label="Main navigation" className={`flex h-full flex-col px-3 ${brand.compactMobileNav ? 'py-2 md:py-4' : 'py-4'} md:px-2 bg-sidebar text-sidebar-foreground`}>
      {/* Logo header. With compactMobileNav it's hidden on mobile (the home button
          below shows the logo instead, keeping the top bar thin); otherwise it
          shows at every breakpoint. */}
      <Link
        className={`mb-2 ${brand.compactMobileNav ? 'hidden md:flex' : 'flex'} h-20 items-center justify-center rounded-md p-4 md:h-40`}
        href="/"
      >
        <img
          src={brand.assets.logo}
          alt={brand.longName}
          className="h-12 md:h-24 shrink-0 object-contain rounded-md"
        />
      </Link>
      <div className="flex grow flex-row justify-between space-x-2 overflow-x-auto md:flex-col md:space-x-0 md:space-y-2 md:overflow-x-visible">
        <NavLinks legalLink={legalLink} />
        <div className="hidden h-auto w-full grow rounded-md bg-sidebar-border/20 md:block"></div>
        <div className="flex shrink-0 justify-center py-2">
          <LanguageSwitcher />
        </div>
        <SessionLink />
      </div>
    </nav>
  );
}
