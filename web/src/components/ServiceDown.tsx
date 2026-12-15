'use client';
// Shown when the database can't be reached: never a dead end, always 999.
import { DemoBanner, TopBar, useLang, useT } from './ui';

export default function ServiceDown({ app, notFound = false }: { app: 'help' | 'triage' | 'radar'; notFound?: boolean }) {
  const t = useT();
  const lang = useLang();
  return (
    <>
      <TopBar app={app} />
      <DemoBanner />
      <main className="page stack" id="main">
        <p className="notice notice--red" role="alert" style={{ fontSize: 19 }}>
          {notFound ? t('status.notFound') : t('common.error')}
        </p>
        <a className="btn btn--red btn--block btn--big" href="tel:999">
          {t('common.call999')}
        </a>
        <a className="btn btn--outline btn--block" href={`/${lang}`}>
          {t('status.newRequest')}
        </a>
      </main>
    </>
  );
}
