// Obhoy Triage: one sign-in per hospital.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Desk from '@/components/Desk';
import SignIn from '@/components/SignIn';
import ServiceDown from '@/components/ServiceDown';
import { rpc } from '@/lib/db';
import { DICTS, isLang } from '@/lib/i18n';
import { realtimeClientConfig } from '@/lib/realtime';
import { currentSession } from '@/lib/session';
import { broadcastTicks, isOffline } from '@/lib/server';
import type { DeskView } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? DICTS[lang]['title.triage'] : 'Obhoy Triage' };
}

export default async function TriagePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const session = await currentSession();
  if (session?.role !== 'triage' || !session.hospital_id) return <SignIn app="triage" offline={isOffline()} />;
  const view = await rpc<DeskView>('api_desk_view', { hospital_id: session.hospital_id }).catch(() => null);
  if (!view) return <ServiceDown app="triage" />;
  await broadcastTicks(view.ticked);
  return <Desk initial={view} realtime={realtimeClientConfig()} />;
}
