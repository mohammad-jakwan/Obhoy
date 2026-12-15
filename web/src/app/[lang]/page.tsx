// Obhoy Help: report an emergency.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import HelpReport from '@/components/HelpReport';
import ServiceDown from '@/components/ServiceDown';
import { rpc } from '@/lib/db';
import { DICTS, isLang } from '@/lib/i18n';
import { isOffline } from '@/lib/server';
import type { Area, District } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? DICTS[lang]['title.help'] : 'Obhoy Help' };
}

export default async function HelpPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const data = await rpc<{ areas: Area[]; districts: District[] }>('api_areas').catch(() => null);
  if (!data) return <ServiceDown app="help" />;
  return <HelpReport areas={data.areas} districts={data.districts} offline={isOffline()} />;
}
