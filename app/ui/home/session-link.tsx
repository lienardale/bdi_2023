'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRightOnRectangleIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline';
import { Link } from '@/i18n/routing';

const KEY = 'admin';

const onStorage = (notify: () => void) => {
  window.addEventListener('storage', notify);
  return () => window.removeEventListener('storage', notify);
};

/**
 * The public pages are the same for everyone, so the server does not look at
 * who is signed in. The browser remembers that it has opened the back office
 * and shows a shortcut to it; the back office checks the session itself.
 */
export default function SessionLink() {
  const t = useTranslations('common');
  const isAdmin = useSyncExternalStore(
    onStorage,
    () => localStorage.getItem(KEY) !== null,
    () => false,
  );

  const label = isAdmin ? t('admin') : t('signIn');
  const Icon = isAdmin ? WrenchScrewdriverIcon : ArrowRightOnRectangleIcon;
  return (
    <Link
      href={isAdmin ? '/admin' : '/login'}
      aria-label={label}
      className="flex h-[48px] grow items-center justify-center gap-2 rounded-md p-3 text-sm font-medium text-sidebar-foreground hover:bg-white hover:text-primary md:flex-none md:justify-start md:p-2 md:px-3"
    >
      <Icon className="w-6" aria-hidden="true" />
      <span className="hidden md:block">{label}</span>
    </Link>
  );
}

/** Rendered by the back office (signed in) and the login page (signed out). */
export function RememberSession({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    if (signedIn) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  }, [signedIn]);
  return null;
}
