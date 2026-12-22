'use client';

import { useTranslations } from 'next-intl';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { brand } from '@/config/brand';

/**
 * Shown when a page cannot load its data, typically because the database is
 * unavailable. It sits above the `(dashboard)` layout because the side nav
 * reads the database too, so it must not rely on that layout.
 */
export default function ErrorPage() {
  const t = useTranslations('error');

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center">
      <img src={brand.assets.logo} alt={brand.longName} className="h-24 object-contain" />
      <ExclamationTriangleIcon className="w-10 text-muted-foreground" aria-hidden="true" />
      <h1 className="text-xl font-semibold">{t('title')}</h1>
      <p className="max-w-md text-muted-foreground">{t('description')}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground transition-colors hover:bg-primary/90"
      >
        {t('retry')}
      </button>
    </main>
  );
}
