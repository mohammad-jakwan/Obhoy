// Obhoy Help: the family's live status screen.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import StatusView from '@/components/StatusView';
import ServiceDown from '@/components/ServiceDown';
import { rpc } from '@/lib/db';
import { DICTS, isLang } from '@/lib/i18n';
import { realtimeClientConfig } from '@/lib/realtime';
import { broadcastTicks } from '@/lib/server';
import type { FamilyView } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: isLang(lang) ? DICTS[lang]['title.status'] : 'Obhoy Help' };
}

export default async function StatusPage({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!isLang(lang) || !/^[a-z0-9]{8,32}$/.test(id)) notFound();
  const view = await rpc<FamilyView | { ok: false }>('api_family_view', { code: id }).catch(() => null);
  if (!view) return <ServiceDown app="help" />;
  if (!view.ok) return <ServiceDown app="help" notFound />;
  await broadcastTicks(view.ticked);
  return <StatusView initial={view} realtime={realtimeClientConfig()} />;
}
