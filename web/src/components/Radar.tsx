'use client';
// Obhoy Radar for health officials: a district map with circles, totals and
// shortfalls, the emergencies no hospital could take, and the AI's 7-day
// district forecast (or Obhoy's own estimate, labelled, when the AI is off).
import { useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { EMERGENCY_TYPES } from '@/lib/catalog';
import { clock, dayMonth, minutes, num, pct, weekday } from '@/lib/format';
import type { RadarPayload } from '@/lib/radar';
import { isUnplaced } from '@/lib/radar';
import { DemoBanner, TopBar, useLang, useT } from './ui';
import { useLive, type RealtimeConfig } from './useLive';
import type { MapCircle, MapPoint } from './MapView';

const MapView = dynamic(() => import('./MapView'), { ssr: false, loading: () => <div className="map map--tall" /> });

const colourFor = (share: number, hospitals: number) => (hospitals === 0 || share >= 0.1 ? '#af0a07' : share > 0 ? '#c98a12' : '#2f7a55');

export default function Radar({ initial, realtime }: { initial: RadarPayload; realtime: RealtimeConfig | null }) {
  const t = useT();
  const lang = useLang();
  const [data, setData] = useState(initial);
  const [online, setOnline] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [demo, setDemo] = useState(initial.raw.demo_mode);
  const { raw, summary, forecast } = data;
  const dName = useCallback((d: { name_bn: string; name_en: string } | undefined) => (d ? (lang === 'bn' ? d.name_bn : d.name_en) : '—'), [lang]);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/radar', { cache: 'no-store' });
      if (r.status === 401) return window.location.reload();
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as RadarPayload;
      setData(j);
      setDemo(j.raw.demo_mode);
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }, []);
  useLive({ topics: ['obhoy-radar'], realtime, refresh, pollMs: 20000 });

  async function toggleDemo(on: boolean) {
    setDemo(on);
    await fetch('/api/radar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'demo_mode', on }) });
  }
  async function signOut() {
    await fetch('/api/auth/sign-out', { method: 'POST' });
    window.location.reload();
  }

  const circles: MapCircle[] = useMemo(
    () =>
      summary.districts.map((d) => ({
        id: d.id,
        lat: d.lat,
        lng: d.lng,
        radiusPx: 10 + 2.4 * Math.sqrt(d.emergencies),
        color: colourFor(d.emergencies ? d.unplaced / d.emergencies : 0, d.hospitals),
        title: `${dName(d)}: ${d.emergencies} / ${d.unplaced}`,
      })),
    [summary.districts, dName],
  );
  const points: MapPoint[] = useMemo(
    () => [
      ...raw.hospitals.map((h) => ({ id: `h-${h.id}`, lat: h.lat, lng: h.lng, kind: 'dot' as const, label: '', title: lang === 'bn' ? h.name_bn : h.name_en })),
      ...raw.ambulances.filter((a) => a.free).map((a) => ({ id: `a-${a.code}`, lat: a.lat, lng: a.lng, kind: 'amb-dot' as const, label: '', title: a.code })),
    ],
    [raw.hospitals, raw.ambulances, lang],
  );

  const areaName = (id: string | null) => {
    const a = raw.areas.find((x) => x.id === id);
    return a ? (lang === 'bn' ? a.name_bn : a.name_en) : '';
  };
  const unplacedShown = showAll ? summary.unplaced : summary.unplaced.slice(0, 12);
  const byDistrict = new Map<string, typeof forecast.days>();
  for (const d of forecast.days) byDistrict.set(d.district_id, [...(byDistrict.get(d.district_id) ?? []), d]);
  const T = summary.totals;

  return (
    <>
      <TopBar
        app="radar"
        end={
          <button type="button" className="topbar__btn" onClick={signOut}>
            {t('common.signOut')}
          </button>
        }
      />
      <DemoBanner />
      <main className="page page--wide stack" id="main">
        {!online ? <p className="notice notice--amber">{t('common.reconnecting')}</p> : null}
        <div className="section-head">
          <h1>{t('app.radar')}</h1>
          <label className="switch">
            <input type="checkbox" checked={demo} onChange={(e) => toggleDemo(e.target.checked)} data-testid="demo-mode" />
            {t('radar.demoMode')}: {demo ? t('radar.on') : t('radar.off')}
          </label>
        </div>

        <section aria-labelledby="t30">
          <h2 id="t30">{t('radar.last30')}</h2>
          <p className="small muted" style={{ marginBottom: 8 }}>{t('radar.confirmed')}</p>
          <div className="tiles-stats">
            <div className="stat"><b>{num(lang, T.emergencies)}</b><span>{t('radar.emergencies')}</span></div>
            <div className="stat"><b>{T.emergencies ? pct(lang, T.placed / T.emergencies) : '—'}</b><span>{t('radar.placed')}</span></div>
            <div className="stat stat--red" data-testid="unplaced-count"><b>{num(lang, T.unplaced)}</b><span>{t('radar.unplaced')}</span></div>
            <div className="stat stat--red"><b>{num(lang, T.red)}</b><span>{t('radar.red')}</span></div>
            <div className="stat"><b>{T.medianAccept != null ? minutes(lang, T.medianAccept) : '—'}</b><span>{t('radar.medianAccept')}</span></div>
          </div>
        </section>

        <section aria-labelledby="tnow">
          <h2 id="tnow" style={{ marginBottom: 8 }}>{t('radar.now')}</h2>
          <div className="tiles-stats">
            <div className="stat"><b>{num(lang, summary.now.freeBeds)} / {num(lang, summary.now.totalBeds)}</b><span>{t('radar.freeBeds')}</span></div>
            <div className="stat"><b>{num(lang, summary.now.freeCritical)}</b><span>{t('radar.freeCritical')}</span></div>
            <div className="stat"><b>{num(lang, summary.now.ambulancesFree)} / {num(lang, summary.now.ambulancesTotal)}</b><span>{t('radar.ambulancesFree')}</span></div>
          </div>
        </section>

        <div className="radar-grid">
          <section className="card" aria-labelledby="map-h">
            <h2 id="map-h">{t('radar.map')}</h2>
            <MapView tall points={points} circles={circles} offlineNote={t('common.mapOffline')} credit={t('common.mapCredit')} label={t('radar.map')} />
            <p className="legend">
              <span><i style={{ background: '#2f7a55' }} />0%</span>
              <span><i style={{ background: '#c98a12' }} />&lt; 10%</span>
              <span><i style={{ background: '#af0a07' }} />≥ 10%</span>
              <span><i style={{ background: '#700124', width: 10, height: 10 }} />{t('radar.hospitals')}</span>
              <span><i style={{ background: '#1d4f91', width: 10, height: 10 }} />{t('radar.ambulancesFree')}</span>
            </p>
            <p className="small muted">{t('radar.map.legend')}</p>
          </section>

          <section className="card" aria-labelledby="sf-h" data-testid="shortfalls">
            <h2 id="sf-h">{t('radar.shortfalls')}</h2>
            <ul className="list" style={{ marginTop: 8 }}>
              {summary.districts.map((d) => (
                <li key={d.id} data-district={d.id}>
                  <strong>{dName(d)}</strong>{' '}
                  <span className="small muted">
                    · {t('radar.hospitals')}: {num(lang, d.hospitals)} · {t('radar.emergencies')}: {num(lang, d.emergencies)}
                  </span>
                  <ul className="signs" style={{ marginTop: 4 }}>
                    {d.shortfalls.length === 0 ? <li style={{ color: 'var(--green-ink)' }}>{t('radar.short.none')}</li> : null}
                    {d.shortfalls.map((s, i) => (
                      <li key={i}>
                        {s.kind === 'noHospital'
                          ? t('radar.short.noHospital')
                          : s.kind === 'type'
                            ? t('radar.short.type', { types: (s.types ?? []).map((x) => t(`type.${x}`)).join(', ') })
                            : s.kind === 'noIcu'
                              ? t('radar.short.noIcu')
                              : t('radar.short.unplaced', { n: num(lang, s.n ?? 0) })}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="card" aria-labelledby="ct-h">
          <h2 id="ct-h">{t('radar.canTreat')}</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('radar.district')}</th>
                  {EMERGENCY_TYPES.map((tp) => (
                    <th key={tp}>{t(`type.${tp}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.districts.map((d) => (
                  <tr key={d.id}>
                    <th scope="row">{dName(d)}</th>
                    {EMERGENCY_TYPES.map((tp) => (
                      <td key={tp} className={d.canTreat[tp] ? 'yes' : 'no'}>
                        {d.canTreat[tp] ? `✓ ${t('radar.yes')}` : `✗ ${t('radar.no')}`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card" aria-labelledby="fc-h" data-testid="forecast">
          <div className="section-head">
            <h2 id="fc-h">{t('radar.forecast')}</h2>
            <span className={`chip ${forecast.source === 'ai' ? 'chip--ai' : 'chip--estimate'}`} data-testid="forecast-source">
              {forecast.source === 'ai' ? t('radar.forecast.ai') : t('radar.forecast.estimate')}
            </span>
          </div>
          <p className="small muted">
            {t('radar.forecast.expected')} · {t('radar.forecast.note')} {t('radar.forecast.model', { model: forecast.model })}
          </p>
          <div className="fc" style={{ marginTop: 10 }}>
            {summary.districts.map((d) => {
              const days = (byDistrict.get(d.id) ?? []).slice(0, 7);
              const max = Math.max(1, ...days.map((x) => x.high));
              return (
                <div key={d.id} className="fc__row">
                  <div>
                    <strong>{dName(d)}</strong>
                    <div className="small muted">
                      {t('radar.forecast.perDay', { n: num(lang, days.length ? days.reduce((n, x) => n + x.expected, 0) / days.length : 0, 1) })}
                    </div>
                    <div className="small" style={{ color: 'var(--red-ink)' }}>
                      {t('radar.forecast.unplacedWeek', { n: num(lang, days.reduce((n, x) => n + x.expected_unplaced, 0), 1) })}
                    </div>
                  </div>
                  <svg viewBox="0 0 350 104" role="img" aria-label={`${dName(d)} ${t('radar.forecast')}`}>
                    {days.map((x, i) => {
                      const bx = 4 + i * 49;
                      const top = 18;
                      const base = 84;
                      const span = base - top;
                      const h = Math.max(2, (x.expected / max) * span);
                      const lo = base - (x.low / max) * span;
                      const hi = base - (x.high / max) * span;
                      return (
                        <g key={x.date}>
                          <rect x={bx} y={base - h} width={34} height={h} rx={5} fill={forecast.source === 'ai' ? '#700124' : '#8f7a80'} opacity={0.88} />
                          <line x1={bx + 36} x2={bx + 36} y1={lo} y2={hi} stroke="#2a1b20" strokeWidth={1.5} opacity={0.35} />
                          <line x1={bx + 33} x2={bx + 39} y1={hi} y2={hi} stroke="#2a1b20" strokeWidth={1.5} opacity={0.35} />
                          <text x={bx + 18} y={Math.max(12, base - h - 5)} fontSize={12} fontWeight={700} textAnchor="middle" fill="#2a1b20">
                            {num(lang, x.expected, 1)}
                          </text>
                          <text x={bx + 20} y={100} fontSize={11} textAnchor="middle" fill="#4a3439">
                            {weekday(lang, x.date)}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              );
            })}
          </div>
        </section>

        <section className="card" aria-labelledby="un-h" data-testid="unplaced">
          <h2 id="un-h">
            {t('radar.unplacedList')} ({num(lang, summary.unplaced.length)})
          </h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('radar.when')}</th>
                  <th>{t('radar.where')}</th>
                  <th>{t('radar.type')}</th>
                  <th>{t('radar.why')}</th>
                </tr>
              </thead>
              <tbody>
                {unplacedShown.map((e, i) => (
                  <tr key={i} data-reason={e.closed_reason ?? ''}>
                    <td>
                      {dayMonth(lang, e.created_at)}, {clock(lang, e.created_at)}
                    </td>
                    <td>
                      {areaName(e.area_id) || dName(raw.districts.find((d) => d.id === e.district_id))}
                    </td>
                    <td>
                      {t(`type.${e.type}`)} {e.red ? <span className="chip chip--red">{t('status.red')}</span> : null}
                    </td>
                    <td>{isUnplaced(e) && e.closed_reason ? t(`radar.reason.${e.closed_reason}`) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!showAll && summary.unplaced.length > 12 ? (
            <button type="button" className="btn btn--quiet btn--small" style={{ marginTop: 10 }} onClick={() => setShowAll(true)}>
              {t('radar.showMore', { n: num(lang, summary.unplaced.length) })}
            </button>
          ) : null}
        </section>
      </main>
    </>
  );
}
