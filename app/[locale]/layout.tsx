import '@/app/ui/global.css';
import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { Toaster } from 'sonner';
import { bodyFont } from '@/app/ui/fonts';
import { brand } from '@/config/brand';
import { routing } from '@/i18n/routing';

export const metadata: Metadata = {
  title: {
    template: brand.metadataTemplate,
    default: brand.shortName,
  },
  description: brand.description,
  icons: {
    icon: brand.assets.icon,
    apple: brand.assets.appleIcon,
    shortcut: brand.assets.favicon,
  },
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const messages = await getMessages();

  return (
    <html lang={locale} className={`brand-${brand.id}`}>
      <body className={`${bodyFont.className} antialiased`}>
        <NextIntlClientProvider messages={messages}>
          {children}
          <Toaster richColors position="top-right" />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
