'use client';
// Shared pieces for every screen: the text context, icons, the top bar,
// the fictional-data banner and the 999 button.
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { format, type Dict } from '@/lib/i18n-core';
import type { Missing } from '@/lib/types';

type Lang = 'bn' | 'en';
type T = (key: string, vars?: Record<string, string | number>) => string;
const Ctx = createContext<{ lang: Lang; t: T }>({ lang: 'bn', t: (k) => k });

export function I18nProvider({ lang, dict, children }: { lang: Lang; dict: Dict; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: ((k, v) => format(dict, k, v)) as T }), [lang, dict]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx).t;
export const useLang = () => useContext(Ctx).lang;

const noSubscribe = () => () => {};
/** False while rendering on the server and hydrating, true after. */
export function useMounted(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

/** A clock that ticks every second, corrected to the server's time. */
export function useNow(serverNow?: string, receivedAt?: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const offset = serverNow && receivedAt ? Date.parse(serverNow) - receivedAt : 0;
  return now + offset;
}

/** "no anaesthetist on duty, no blood bank" in the page's language. */
export function useMissingText() {
  const t = useT();
  return (items: Missing[]) =>
    items
      .map((m) => {
        if (m.kind === 'specialist') return t('missing.specialist', { item: t(`spec.${m.item}`) });
        if (m.kind === 'equipment') return t('missing.equipment', { item: t(`equip.${m.item}`) });
        if (m.kind === 'bed') return t('missing.bed', { item: m.item.split(',').map((u) => t(`unit.${u}`)).join(t('common.or')) });
        if (m.kind === 'blood_bank') return t('missing.blood_bank');
        return t('missing.blood', { item: m.item === 'unknown' ? 'O−' : m.item });
      })
      .join(t('common.and'));
}

// ---------- Icons (drawn for Obhoy; stroke icons, 24 × 24) ----------
const paths: Record<string, ReactNode> = {
  maternal: (
    <>
      <circle cx="12" cy="4.5" r="2.2" />
      <path d="M10.2 8.4c-1.2.6-1.9 2-1.9 3.6V15h1.6v6h2.2v-4.4c2.7-.2 4.6-1.9 4.6-4.3 0-2-1.4-3.6-3.3-4" />
    </>
  ),
  injury: (
    <>
      <rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-45 12 12)" />
      <path d="M10.6 10.6h.01M13.4 13.4h.01M13.4 10.6h.01M10.6 13.4h.01" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  child: (
    <>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 5.5c0-1.6 1-2.5 2.4-2.5M9.5 12.5h.01M14.5 12.5h.01" strokeLinecap="round" strokeWidth="2.4" />
      <path d="M9.6 16c1.4 1.2 3.4 1.2 4.8 0" strokeLinecap="round" />
    </>
  ),
  heart: (
    <>
      <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8 3.6 4.5 7 4.5c2.1 0 3.4 1.2 5 3 1.6-1.8 2.9-3 5-3 3.4 0 5.5 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" />
      <path d="M5 12h3l1.5-2.5 2 5 1.6-2.5H19" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  stroke: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.8 10h.01M15.2 10h.01" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M8.5 15.2c1.6-.4 3.5-.2 5 .6.8.4 1.6 1 2 1.6" strokeLinecap="round" />
    </>
  ),
  burns: (
    <path d="M12 2.5c.6 3.2 4.8 5.2 4.8 10a4.8 4.8 0 0 1-9.6 0c0-2 .9-3.4 2-4.5.2 1.6 1 2.6 2.1 2.9-.4-3 .1-5.6.7-8.4zM12 21.5a3 3 0 0 0 3-3c0-1.8-1.6-2.6-3-4.5-1.4 1.9-3 2.7-3 4.5a3 3 0 0 0 3 3z" strokeLinejoin="round" />
  ),
  dengue: (
    <>
      <ellipse cx="12" cy="13" rx="2" ry="5" />
      <path d="M12 8V3.5M10.4 10 5 7.5M13.6 10 19 7.5M10.2 13.5l-5 1.5M13.8 13.5l5 1.5M10.6 17l-3.6 3.5M13.4 17l3.6 3.5" strokeLinecap="round" />
    </>
  ),
  other: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v9M7.5 12h9" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  phone: <path d="M6.6 3.5h3l1.5 4.2-2 1.4a11 11 0 0 0 5.8 5.8l1.4-2 4.2 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z" strokeLinejoin="round" />,
  pin: (
    <>
      <path d="M12 21.5s-6.5-6.2-6.5-11.2a6.5 6.5 0 0 1 13 0c0 5-6.5 11.2-6.5 11.2z" />
      <circle cx="12" cy="10.2" r="2.4" />
    </>
  ),
  ambulance: (
    <>
      <path d="M2.5 16.5V7.5h11v9M13.5 10.5h4l3.5 3.5v2.5h-1.5M2.5 16.5h2" strokeLinejoin="round" />
      <circle cx="7" cy="17.5" r="2" />
      <circle cx="17" cy="17.5" r="2" />
      <path d="M8 9.5v4M6 11.5h4" strokeLinecap="round" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" strokeLinecap="round" />
    </>
  ),
  bed: <path d="M3 18V6M3 14h18v4M21 14v-2.5a3 3 0 0 0-3-3h-7v5.5M7 11.5h.01" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />,
  alert: <path d="M12 3.5 2.5 20h19L12 3.5zM12 10v4.5M12 17.3h.01" strokeLinejoin="round" strokeLinecap="round" />,
};

export function Icon({ name, className, title }: { name: string; className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={`icon${className ? ` ${className}` : ''}`} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title ? <title>{title}</title> : null}
      {paths[name] ?? paths.other}
    </svg>
  );
}

// ---------- Frame ----------
export function TopBar({ app, end }: { app: 'help' | 'triage' | 'radar'; end?: ReactNode }) {
  const t = useT();
  const lang = useLang();
  const path = usePathname() ?? `/${lang}`;
  const other = lang === 'bn' ? 'en' : 'bn';
  const switched = path.replace(/^\/(bn|en)(?=\/|$)/, `/${other}`);
  const home = app === 'help' ? `/${lang}` : app === 'triage' ? `/${lang}/triage` : `/${lang}/radar`;
  return (
    <header className="topbar">
      <a className="topbar__mark" href={home} aria-label={t(`app.${app}`)}>
        অ
      </a>
      <div className="topbar__name">
        <strong>{t(`app.${app}`)}</strong>
        <span>{t(`app.${app}.for`)}</span>
      </div>
      <div className="topbar__end">
        {end}
        <a className="topbar__btn" href={switched} hrefLang={other} lang={other} aria-label={t('common.switchLabel')}>
          {t('common.switch')}
        </a>
      </div>
    </header>
  );
}

export function DemoBanner() {
  const t = useT();
  return (
    <div className="demo-banner" role="note">
      {t('common.demo')}
    </div>
  );
}

export function Call999() {
  const t = useT();
  return (
    <a className="fab-999" href="tel:999">
      <Icon name="phone" className="" />
      {t('common.call999')}
    </a>
  );
}
