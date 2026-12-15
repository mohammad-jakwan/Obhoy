import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DICTS, isLang, makeT } from '@/lib/i18n';
import { Call999, DemoBanner, TopBar } from '@/components/ui';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? DICTS[lang]['title.privacy'] : 'Obhoy' };
}

export default async function PrivacyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = makeT(lang);
  return (
    <>
      <TopBar app="help" />
      <DemoBanner />
      <main className="page stack" id="main">
        <h1>{t('privacy.title')}</h1>
        {['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'].map((p) => (
          <p key={p} className={p === 'p2' || p === 'p7' ? 'notice notice--wine' : ''} style={{ fontSize: 18 }}>
            {t(`privacy.${p}`)}
          </p>
        ))}
        <a className="btn btn--outline btn--block" href={`/${lang}`}>
          {t('privacy.back')}
        </a>
      </main>
      <Call999 />
    </>
  );
}
