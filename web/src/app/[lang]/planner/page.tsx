// Obhoy Radar: for health officials.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Radar from '@/components/Radar';
import SignIn from '@/components/SignIn';
import ServiceDown from '@/components/ServiceDown';
import { DICTS, isLang } from '@/lib/i18n';
import { realtimeClientConfig } from '@/lib/realtime';
import { currentSession } from '@/lib/session';
import { isOffline, loadRadar } from '@/lib/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? DICTS[lang]['title.radar'] : 'Obhoy Radar' };
}

export default async function PlannerPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const session = await currentSession();
  if (session?.role !== 'radar') return <SignIn app="radar" offline={isOffline()} />;
  const data = await loadRadar().catch(() => null);
  if (!data) return <ServiceDown app="radar" />;
  return <Radar initial={data} realtime={realtimeClientConfig()} />;
}
