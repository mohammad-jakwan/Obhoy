'use client';
// Obhoy Help, live status: what is happening now, the ambulance, every
// hospital asked (with where its bed chance came from), the nearer hospitals
// that were skipped and why, what the AI did, and the timeline.
import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { ambulancePosition } from '@/lib/geo';
import { clock, countdown, km, minutes, money, num, pct } from '@/lib/format';
import type { AmbulanceView, FamilyRequest, FamilyView, HospitalBrief, TimelineEvent } from '@/lib/types';
import { aiUrgencyIsSure } from '@/lib/ai-confidence';
import { Call999, DemoBanner, Icon, TopBar, useLang, useMissingText, useMounted, useNow, useT } from './ui';
import { useLive, type RealtimeConfig } from './useLive';
import type { MapPoint } from './MapView';

const MapView = dynamic(() => import('./MapView'), { ssr: false, loading: () => <div className="map" /> });

export default function StatusView({ initial, realtime }: { initial: FamilyView; realtime: RealtimeConfig | null }) {
  const t = useT();
  const lang = useLang();
  const missingText = useMissingText();
  const mounted = useMounted();
  const [view, setView] = useState(initial);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const now = useNow(view.now, receivedAt);
  const e = view.emergency;
  const code = e.code;

  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/help/status/${code}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      setView((await r.json()) as FamilyView);
      setReceivedAt(Date.now());
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }, [code]);

  useLive({ topics: [`obhoy-e-${code}`], realtime, refresh, pollMs: 3000 });

  // Fetch again the moment a round or a bed hold runs out.
  useEffect(() => {
    const target = e.status === 'asking' ? e.round_deadline : e.status === 'accepted' ? e.accepted?.hold_until : null;
    if (!target) return;
    const wait = Math.max(400, Date.parse(target) - now + 700);
    const id = setTimeout(refresh, wait);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.status, e.round_deadline, e.accepted?.hold_until, refresh]);

  const names = useMemo(() => {
    const m = new Map<string, HospitalBrief>();
    for (const r of view.requests) m.set(r.hospital.id, r.hospital);
    for (const s of e.skipped) m.set(s.hospital.id, s.hospital);
    if (e.nearest_er) m.set(e.nearest_er.hospital.id, e.nearest_er.hospital);
    return m;
  }, [view.requests, e.skipped, e.nearest_er]);
  const hName = (h: HospitalBrief | undefined) => (h ? (lang === 'bn' ? h.name_bn : h.name_en) : '');
  const nameOf = (id: unknown) => hName(names.get(String(id)));

  const accepted = view.requests.find((r) => r.status === 'accepted');
  const amb = view.ambulance;
  const ambPos = amb?.trip ? ambulancePosition(amb.trip, now) : null;

  async function requestAmbulance(ambulanceCode?: string) {
    setBusy(true);
    try {
      await fetch(`/api/help/status/${code}/ambulance`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(ambulanceCode ? { ambulanceCode } : {}),
      });
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  // ---------- hero ----------
  let hero;
  if (e.status === 'asking') {
    const left = e.round_deadline ? (Date.parse(e.round_deadline) - now) / 1000 : 0;
    const clockText = mounted ? countdown(lang, left) : '–:––';
    hero = (
      <section className="hero" aria-live="polite" data-status="asking">
        <h1>
          <span className="pulse" aria-hidden="true" />
          {t('status.asking')}
        </h1>
        <p className="hero__sub">{t('status.round', { round: num(lang, e.round), max: num(lang, e.max_rounds) })}</p>
        <p className="hero__label">{t('status.answerWithin')}</p>
        <p className="hero__big" data-testid="countdown">{clockText}</p>
        {e.demo_mode ? <p className="small" style={{ marginTop: 6 }}>{t('status.demoTimers')}</p> : null}
      </section>
    );
  } else if (e.status === 'accepted' && accepted) {
    const left = e.accepted ? (Date.parse(e.accepted.hold_until) - now) / 1000 : 0;
    hero = (
      <section className="hero hero--green" aria-live="polite" data-status="accepted">
        <h1>✓ {t('status.accepted')}</h1>
        <p className="hero__sub" style={{ fontSize: 20 }}>{t('status.acceptedBy', { doctor: e.accepted?.doctor_name ?? '', hospital: hName(accepted.hospital) })}</p>
        <p className="hero__label">{t('status.holdUntil')}</p>
        <p className="hero__big" data-testid="hold">{mounted ? countdown(lang, left) : '–:––'}</p>
        <p className="hero__sub">{t('status.goNow', { hospital: hName(accepted.hospital) })}</p>
        <a className="btn btn--block btn--onhero" href={`tel:${accepted.hospital.phone}`}>
          <Icon name="phone" /> {t('common.call')} · {hName(accepted.hospital)}
        </a>
      </section>
    );
  } else if (e.status === 'arrived') {
    hero = (
      <section className="hero hero--green" data-status="arrived">
        <h1>✓ {t('status.arrived', { hospital: hName(accepted?.hospital) })}</h1>
      </section>
    );
  } else if (e.status === 'hold_expired') {
    hero = (
      <section className="hero hero--amber" data-status="hold_expired">
        <h1>{t('status.holdExpired')}</h1>
        <p className="hero__sub">{t('status.holdExpired.body')}</p>
        {accepted ? (
          <a className="btn btn--block" href={`tel:${accepted.hospital.phone}`}>
            <Icon name="phone" /> {t('common.call')} · {hName(accepted.hospital)}
          </a>
        ) : null}
      </section>
    );
  } else {
    const none = e.status === 'no_hospital';
    hero = (
      <section className="hero hero--red" role="alert" data-status={e.status}>
        <h1>{t(none ? 'status.noHospital' : 'status.noAnswer')}</h1>
        <p className="hero__sub">{t(none ? 'status.noHospital.body' : 'status.noAnswer.body')}</p>
        <a className="btn btn--block btn--onhero btn--big" href="tel:999">
          <Icon name="phone" /> {t('common.call999')}
        </a>
      </section>
    );
  }

  // ---------- map ----------
  const points: MapPoint[] = [{ id: 'patient', lat: e.lat, lng: e.lng, kind: 'patient', label: '+', title: t('common.patient') }];
  for (const r of view.requests) {
    points.push({
      id: `h-${r.hospital.id}`,
      lat: r.hospital.lat,
      lng: r.hospital.lng,
      kind: r.status === 'accepted' ? 'hosp-ok' : r.status === 'waiting' ? 'hosp' : 'hosp-dim',
      label: r.status === 'accepted' ? '✓' : String(r.rank),
      title: hName(r.hospital),
    });
  }
  if (amb && ambPos) points.push({ id: 'amb', lat: ambPos.lat, lng: ambPos.lng, kind: 'amb', label: amb.code.slice(-2), title: amb.code });

  const pSources = new Set(view.requests.map((r) => r.p_source).filter(Boolean));
  const others = view.other_ambulances;

  return (
    <>
      <TopBar app="help" />
      <DemoBanner />
      <main className="page stack" id="main">
        {!online ? <p className="notice notice--amber">{t('common.reconnecting')}</p> : null}
        {hero}

        <div className="kv" style={{ alignItems: 'center' }}>
          <span className="chip">{t(`type.${e.type}`)}</span>
          {e.red ? <span className="chip chip--red">{t('status.red')}</span> : null}
          {e.blood_group ? <span className="chip chip--wine">{t('status.blood', { group: e.blood_group === 'unknown' ? `${t('help.blood.unknown')} → O−` : e.blood_group.replace('-', '−') })}</span> : null}
          <span className="muted small">{e.area ? (lang === 'bn' ? e.area.name_bn : e.area.name_en) : t('help.area.gpsName')}</span>
        </div>

        {e.match === 'partial' ? <p className="notice notice--amber">{t('status.partial')}</p> : null}

        {e.nearest_er && (e.match !== 'full' || e.status === 'no_answer' || e.status === 'hold_expired') ? (
          <section className="card" data-testid="nearest-er">
            <h2>{t('status.nearestEr')}</h2>
            <p className="hospital__name">{hName(e.nearest_er.hospital)}</p>
            <p className="kv">
              <span>{t('status.travel', { time: minutes(lang, e.nearest_er.t_min), km: km(lang, e.nearest_er.km) })}</span>
              <span>{lang === 'bn' ? e.nearest_er.hospital.address_bn : e.nearest_er.hospital.address_en}</span>
            </p>
            <a className="btn btn--block btn--quiet" style={{ marginTop: 10 }} href={`tel:${e.nearest_er.hospital.phone}`}>
              <Icon name="phone" /> {t('common.call')}
            </a>
          </section>
        ) : null}

        {amb ? (
          <section className="card amb" data-testid="ambulance">
            <div className="section-head">
              <h2>
                {t('status.ambulance')} {amb.code}
              </h2>
              <span className="chip">{t(`status.amb.kind.${amb.kind}`)}</span>
            </div>
            <p className="amb__eta">
              {!ambPos || !mounted
                ? '…'
                : ambPos.leg === 'to_patient'
                  ? t('status.amb.coming', { time: minutes(lang, ambPos.minutesLeft) })
                  : ambPos.leg === 'with_patient'
                    ? t('status.amb.withYou')
                    : ambPos.leg === 'to_hospital'
                      ? t('status.amb.toHospital', { time: minutes(lang, ambPos.minutesLeft) })
                      : t('status.amb.arrived')}
            </p>
            <p>
              {t('status.amb.driver', { name: amb.driver_name })} · {t('status.amb.fare', { fare: money(lang, amb.fare_bdt) })}
            </p>
            <a className="btn btn--block" href={`tel:${amb.phone}`}>
              <Icon name="phone" /> {t('common.call')} · {amb.driver_name}
            </a>
            <p className="muted small">{t('common.simulated')}</p>
            {others.length && e.status !== 'arrived' ? <OtherAmbulances list={others} onChoose={requestAmbulance} busy={busy} /> : null}
          </section>
        ) : e.status !== 'arrived' ? (
          <section className="card amb" data-testid="ambulance-offer">
            <h2>{t('status.amb.need')}</h2>
            {others.length ? (
              <>
                <button type="button" className="btn btn--block" disabled={busy} onClick={() => requestAmbulance()}>
                  <Icon name="ambulance" /> {t('status.amb.request')}
                </button>
                <OtherAmbulances list={others} onChoose={requestAmbulance} busy={busy} />
              </>
            ) : (
              <p className="notice notice--red">{t('status.amb.none')}</p>
            )}
          </section>
        ) : null}

        {view.requests.length || amb ? (
          <MapView points={points} offlineNote={t('common.mapOffline')} credit={t('common.mapCredit')} label={t('status.hospitals')} />
        ) : null}

        {view.requests.length ? (
          <section aria-labelledby="hosp-h">
            <h2 id="hosp-h" style={{ marginBottom: 10 }}>
              {t('status.hospitals')}
            </h2>
            <ul className="list">
              {view.requests.map((r) => (
                <HospitalCard key={r.id} r={r} />
              ))}
            </ul>
            <p className="muted small" style={{ marginTop: 8 }}>{t('status.cost.note')}</p>
          </section>
        ) : null}

        {e.skipped.length ? (
          <section className="card" data-testid="skipped">
            <h2>{t('status.skipped')}</h2>
            <ul className="list" style={{ marginTop: 8 }}>
              {e.skipped.map((s) => (
                <li key={s.hospital_id}>
                  <strong>{hName(s.hospital)}</strong> <span className="muted small">· {minutes(lang, s.t_min)}</span>
                  <p className="lacks">{t('status.skipped.why', { items: missingText(s.missing) })}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="card ai" data-testid="ai-box">
          <div className="ai__head">
            <span className="chip chip--ai">AI</span>
            <h2 style={{ margin: 0 }}>{t('status.ai.title')}</h2>
          </div>
          {e.ai ? (
            <>
              <p style={{ marginTop: 8 }}>
                {t('status.ai.text', {
                  type: t(`type.${e.ai.suggested_type}`),
                  pct: pct(lang, e.ai.confidence),
                  words: e.ai.reasons.length ? e.ai.reasons.map((w) => `“${w}”`).join(', ') : '—',
                })}{' '}
                {e.ai.source === 'rules' ? t('status.ai.rules') : null}
              </p>
              {aiUrgencyIsSure(e.ai) ? <p>{t('status.ai.urgency', { urgency: t(`urgency.${e.ai.urgency}`) })}</p> : null}
              <p style={{ fontWeight: 700 }}>{e.ai.suggested_type === e.type ? t('status.ai.followed') : t('status.ai.overridden', { type: t(`type.${e.type}`) })}</p>
            </>
          ) : (
            <p style={{ marginTop: 8 }}>{t('status.ai.none')}</p>
          )}
          {pSources.size ? (
            <p className="small" style={{ marginTop: 6 }}>
              {t('status.ai.beds', {
                source: [...pSources].map((s) => t(s === 'ai' ? 'status.pSource.ai' : 'status.pSource.estimate')).join(' + '),
              })}
            </p>
          ) : null}
        </section>

        <p className="tip">
          <strong>{t('tip.title')}</strong>
          {t(`tip.${e.type}`)}
        </p>

        <section className="card">
          <h2>{t('status.timeline')}</h2>
          <ol className="timeline" style={{ marginTop: 10 }}>
            {view.timeline.map((ev, i) => (
              <li key={i}>
                <time dateTime={ev.at}>{clock(lang, ev.at)}</time>
                {timelineText(ev, t, lang, nameOf)}
              </li>
            ))}
          </ol>
        </section>

        <a className="btn btn--outline btn--block" href={`/${lang}`}>
          {t('status.newRequest')}
        </a>
        <p className="muted small" style={{ textAlign: 'center' }}>
          {realtime ? t('common.live') : t('common.pollingNote')} · <a href={`/${lang}/privacy`}>{t('common.privacy')}</a>
        </p>
      </main>
      <Call999 />
    </>
  );

}


function HospitalCard({ r }: { r: FamilyRequest }) {
  const t = useT();
  const lang = useLang();
  const missingText = useMissingText();
  const hName = (h: HospitalBrief) => (lang === 'bn' ? h.name_bn : h.name_en);
  const out = r.status === 'withdrawn' || r.status === 'timed_out' || r.status === 'redirected';
  const chip =
    r.status === 'waiting' ? (
      <span className="chip chip--wine">
        <span className="pulse" aria-hidden="true" />
        {t('status.req.waiting')}
      </span>
    ) : r.status === 'accepted' ? (
      <span className="chip chip--green">✓ {t('status.req.accepted')}</span>
    ) : r.status === 'redirected' ? (
      <span className="chip chip--amber">{t('status.req.redirected', { reason: r.redirect_reason ?? '' })}</span>
    ) : (
      <span className="chip">{t(`status.req.${r.status}`)}</span>
    );
  return (
    <li className={`card hospital${r.status === 'accepted' ? ' hospital--accepted' : ''}${out ? ' hospital--out' : ''}`} data-hospital={r.hospital.id} data-status={r.status}>
      <div className="hospital__top">
        <div>
          <div className="hospital__name">{hName(r.hospital)}</div>
          <div className="kv">
            <span>{t(r.hospital.kind === 'government' ? 'common.government' : 'common.private')}</span>
            {r.t_min != null && r.km != null ? <span>{t('status.travel', { time: minutes(lang, r.t_min), km: km(lang, r.km) })}</span> : null}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>{chip}</div>
      </div>
      {r.status === 'accepted' && r.doctor_name ? <p style={{ fontWeight: 700 }}>{t('triage.status.accepted', { doctor: r.doctor_name })}</p> : null}
      {r.p_free != null ? (
        <div className="bed">
          <Icon name="bed" className="" />
          <span>{t('status.bedChance', { pct: pct(lang, r.p_free) })}</span>
          <span className={`chip ${r.p_source === 'ai' ? 'chip--ai' : 'chip--estimate'}`} data-testid="p-source">
            {t(r.p_source === 'ai' ? 'status.pSource.ai' : 'status.pSource.estimate')}
          </span>
        </div>
      ) : null}
      {r.score != null ? <p className="small muted">{t('status.score', { score: num(lang, Math.round(r.score * 100)) })}</p> : null}
      <p className="small">
        {r.price
          ? t('status.cost', { deposit: money(lang, r.price.deposit_bdt), min: money(lang, r.price.min_bdt), max: money(lang, r.price.max_bdt) })
          : t('status.cost.none')}
      </p>
      {r.missing.length ? <p className="lacks">{t('status.lacks', { items: missingText(r.missing) })}</p> : null}
    </li>
  );
}

function OtherAmbulances({ list, onChoose, busy }: { list: AmbulanceView[]; onChoose: (code: string) => void; busy: boolean }) {
  const t = useT();
  const lang = useLang();
  return (
    <details className="others">
      <summary>
        {t('status.amb.others')} ({list.length})
      </summary>
      <ul className="list" style={{ marginTop: 6 }}>
        {list.map((a) => (
          <li key={a.code} className="kv" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <span>
              <strong>{a.code}</strong> · {t(`status.amb.kind.${a.kind}`)} · {t('status.amb.away', { time: minutes(lang, a.eta_min ?? 0) })} · {money(lang, a.fare_bdt)}
            </span>
            <span className="btn-row">
              <a className="btn btn--small btn--quiet" href={`tel:${a.phone}`}>
                {t('common.call')}
              </a>
              <button type="button" className="btn btn--small btn--outline" disabled={busy} onClick={() => onChoose(a.code)}>
                {t('status.amb.choose')}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function timelineText(
  ev: TimelineEvent,
  t: (k: string, v?: Record<string, string | number>) => string,
  lang: 'bn' | 'en',
  nameOf: (id: unknown) => string,
): string {
  const d = ev.data as Record<string, unknown>;
  switch (ev.kind) {
    case 'reported':
      return t('status.tl.reported', { type: t(`type.${String(d.type)}`) });
    case 'ambulance_sent':
      return t('status.tl.ambulance_sent', { code: String(d.code), time: minutes(lang, Number(d.eta_min)) });
    case 'round_sent':
      return t('status.tl.round_sent', { round: num(lang, Number(d.round)), hospitals: ((d.hospitals as string[]) ?? []).map(nameOf).join(', ') });
    case 'redirected':
      return t('status.tl.redirected', { hospital: nameOf(d.hospital_id), reason: String(d.reason ?? '') });
    case 'round_timed_out':
      return t('status.tl.round_timed_out', { round: num(lang, Number(d.round)) });
    case 'accepted':
      return t('status.tl.accepted', { hospital: nameOf(d.hospital_id), doctor: String(d.doctor_name ?? '') });
    case 'arrived':
      return t('status.tl.arrived', { hospital: nameOf(d.hospital_id) });
    case 'withdrawn':
    case 'ambulance_destination':
    case 'no_answer':
    case 'no_hospital':
    case 'hold_expired':
    case 'no_ambulance':
      return t(`status.tl.${ev.kind}`);
    default:
      return ev.kind;
  }
}
