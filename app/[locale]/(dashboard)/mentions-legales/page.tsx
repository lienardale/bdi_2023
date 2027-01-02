import { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { lusitana } from '@/app/ui/fonts';
import { brand } from '@/config/brand';
import type { Locale } from '@/config/brand/types';
import { hosting } from '@/config/hosting';
import { Link } from '@/i18n/routing';

/**
 * The legal notice French law requires (LCEN, article 1-1). The publisher comes
 * from the brand module and the host from config/hosting.ts. The data section
 * describes what the code does: keep it true when a cookie, an embed or a
 * statistics tool is added.
 */

// Built on the first visit, then served by the CDN: no server to start. An admin
// edit drops it, like all entries tagged with the public content.
export const generateStaticParams = () => [];
export const revalidate = 604800;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('legalNotice');
  return { title: t('title') };
}

export default async function Page() {
  const t = await getTranslations('legalNotice');
  const locale = (await getLocale()) as Locale;
  const { publisher } = brand;
  const { association } = publisher;

  const publisherRows = [
    [t('name'), publisher.name],
    [t('form'), publisher.form[locale]],
    ...(association
      ? [
          [t('address'), association.address],
          [t('phone'), association.phone],
          ...(association.rna ? [[t('rna'), association.rna]] : []),
          [t('publicationDirector'), association.publicationDirector],
        ]
      : []),
  ];
  const hosts = [
    { label: t('hostingSite'), host: hosting.site },
    ...(hosting.database ? [{ label: t('hostingDatabase'), host: hosting.database }] : []),
  ];
  const colon = locale === 'fr' ? '\u00a0:' : ':';

  return (
    <main>
      <h1 className={`${lusitana.className} mb-6 text-xl md:text-2xl`}>{t('title')}</h1>
      <div className="rich-text max-w-3xl text-sm md:text-base">
        <h2>{t('publisherTitle')}</h2>
        <ul>
          {publisherRows.map(([label, value]) => (
            <li key={label}>
              <strong>{label}{colon}</strong> {value}
            </li>
          ))}
          <li>
            <strong>{t('contact')}{colon}</strong> <Link href="/contact">{t('contactPage')}</Link>
          </li>
        </ul>
        {!association && <p>{t('publisherPrivate')}</p>}

        <h2>{t('hostingTitle')}</h2>
        <ul>
          {hosts.map(({ label, host }) => (
            <li key={label}>
              <strong>{label}{colon}</strong> <a href={host.url}>{host.name}</a>, {host.address}
              {host.phone && <>, <span className="whitespace-nowrap">{host.phone}</span></>}
            </li>
          ))}
        </ul>
        {hosting.outsideEu && <p>{t('outsideEu')}</p>}

        <h2>{t('contentTitle')}</h2>
        <p>{t('content')}</p>

        <h2>{t('dataTitle')}</h2>
        <ul>
          <li>{t('dataNone')}</li>
          <li>{t('dataHost', { host: hosting.site.name })}</li>
          <li>{t('dataCookie')}</li>
          <li>{t('dataEmbeds')}</li>
          <li>{t('dataAdmin')}</li>
        </ul>
        <p>
          {t.rich('dataRights', {
            contact: (chunks) => <Link href="/contact">{chunks}</Link>,
            cnil: (chunks) => <a href="https://www.cnil.fr">{chunks}</a>,
          })}
        </p>
      </div>
    </main>
  );
}
