import '../globals.css';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { DICTS, isLang } from '@/lib/i18n';
import { I18nProvider } from '@/components/ui';

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#700124' };
export const metadata: Metadata = { icons: { icon: '/favicon.svg' }, robots: { index: false } };

export function generateStaticParams() {
  return [{ lang: 'bn' }, { lang: 'en' }];
}

export default async function LangLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang}>
      <body>
        <I18nProvider lang={lang} dict={DICTS[lang]}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
