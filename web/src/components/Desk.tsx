'use client';
// Obhoy Triage: one hospital's emergency desk. Incoming requests with the
// danger answers, blood group and what this hospital lacks; Accept (with the
// doctor's name) or Redirect (with a reason); the 30-minute bed hold and
// "Patient arrived"; and the form for beds, staff, equipment, blood and prices.
import { useCallback, useState } from 'react';
import { BLOOD_GROUPS, EMERGENCY_TYPES, EQUIPMENT, SPECIALTIES, UNITS, type Unit } from '@/lib/catalog';
import { ambulancePosition } from '@/lib/geo';
import { clock, countdown, km, minutes, num, pct, phoneGroups } from '@/lib/format';
import type { DeskItem, DeskView, Hospital } from '@/lib/types';
import { aiIsSure } from '@/lib/ai-confidence';
import { DemoBanner, Icon, TopBar, useLang, useMissingText, useNow, useT } from './ui';
import { useLive, type RealtimeConfig } from './useLive';

async function post(body: Record<string, unknown>) {
  const r = await fetch('/api/desk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return (await r.json().catch(() => ({ ok: false, error: 'network' }))) as { ok: boolean; error?: string; hospital?: Hospital };
}

export default function Desk({ initial, realtime }: { initial: DeskView; realtime: RealtimeConfig | null }) {
  const t = useT();
  const lang = useLang();
  const [view, setView] = useState(initial);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  const now = useNow(view.now, receivedAt);
  const h = view.hospital;

  const refresh = useCallback(async () => {
    try {
      const r = await fetch('/api/desk', { cache: 'no-store' });
      if (r.status === 401) return window.location.reload();
      if (!r.ok) throw new Error(String(r.status));
      setView((await r.json()) as DeskView);
      setReceivedAt(Date.now());
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }, []);
  useLive({ topics: [`obhoy-h-${h.id}`], realtime, refresh, pollMs: 3000 });

  async function signOut() {
    await fetch('/api/auth/sign-out', { method: 'POST' });
    window.location.reload();
  }

  const name = lang === 'bn' ? h.name_bn : h.name_en;
  return (
    <>
      <TopBar
        app="triage"
        end={
          <button type="button" className="topbar__btn" onClick={signOut}>
            {t('common.signOut')}
          </button>
        }
      />
      <DemoBanner />
      <nav className="desk-nav" aria-label={t('app.triage')}>
        <a href="#incoming">
          {t('triage.nav.incoming')} <span className={`count${view.incoming.length ? '' : ' count--zero'}`}>{num(lang, view.incoming.length)}</span>
        </a>
        <a href="#accepted">
          {t('triage.nav.accepted')} <span className={`count${view.accepted.length ? '' : ' count--zero'}`}>{num(lang, view.accepted.length)}</span>
        </a>
        <a href="#resources">{t('triage.resources')}</a>
      </nav>
      <main className="page page--wide" id="main">
        <div className="section-head" style={{ marginBottom: 12 }}>
          <h1 data-testid="hospital-name">{name}</h1>
          <span className="chip chip--green">
            <span className="pulse" aria-hidden="true" />
            {realtime ? t('common.live') : t('common.pollingNote')}
          </span>
        </div>
        {!online ? <p className="notice notice--amber">{t('common.reconnecting')}</p> : null}
        {view.demo_mode ? <p className="notice notice--wine" style={{ marginBottom: 12 }}>{t('status.demoTimers')}</p> : null}
        <div className="desk-grid">
          <div className="stack">
            <section id="incoming" aria-labelledby="in-h" style={{ scrollMarginTop: 130 }}>
              <h2 id="in-h">
                {t('triage.incoming')} <span className={`count${view.incoming.length ? '' : ' count--zero'}`}>{num(lang, view.incoming.length)}</span>
              </h2>
              <div className="stack" style={{ marginTop: 10 }}>
                {view.incoming.length === 0 ? <p className="card card--flat muted">{t('triage.incoming.none')}</p> : null}
                {view.incoming.map((it) => (
                  <Incoming key={it.request_id} item={it} now={now} hospitalId={h.id} onDone={refresh} />
                ))}
              </div>
            </section>
            <section id="accepted" aria-labelledby="acc-h" style={{ scrollMarginTop: 130 }}>
              <h2 id="acc-h">{t('triage.accepted')}</h2>
              <div className="stack" style={{ marginTop: 10 }}>
                {view.accepted.length === 0 ? <p className="card card--flat muted">{t('triage.accepted.none')}</p> : null}
                {view.accepted.map((it) => (
                  <Accepted key={it.request_id} item={it} now={now} onDone={refresh} />
                ))}
              </div>
            </section>
            {view.recent.length ? (
              <section className="card">
                <h2>{t('triage.recent')}</h2>
                <ul className="list recent" style={{ marginTop: 6 }}>
                  {view.recent.map((it) => (
                    <li key={it.request_id}>
                      <span>
                        <strong>{t(`type.${it.emergency.type}`)}</strong> {it.emergency.red ? <span className="chip chip--red">{t('status.red')}</span> : null}
                        <br />
                        <span className="small muted">{clock(lang, it.sent_at)}</span>
                      </span>
                      <span className="small" style={{ textAlign: 'right' }}>
                        {it.emergency.status === 'arrived' && it.emergency.accepted_here
                          ? t('triage.status.arrived')
                          : it.status === 'accepted'
                            ? t('triage.status.accepted', { doctor: it.doctor_name ?? '' })
                            : it.status === 'redirected'
                              ? t('triage.status.redirected', { reason: it.redirect_reason ?? '' })
                              : t(`triage.status.${it.status}`)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
          <Resources hospital={h} onSaved={(nh) => setView((v) => ({ ...v, hospital: nh }))} />
        </div>
      </main>
    </>
  );
}

function RequestFacts({ item }: { item: DeskItem }) {
  const t = useT();
  const lang = useLang();
  const missingText = useMissingText();
  const e = item.emergency;
  const yes = Object.entries(e.danger).filter(([, v]) => v).map(([k]) => k);
  return (
    <>
      <div className="kv">
        <span>{t('triage.round', { round: num(lang, item.round) })}</span>
        {item.t_min != null && item.km != null ? <span>{t('triage.eta', { time: minutes(lang, item.t_min), km: km(lang, item.km) })}</span> : null}
        {e.area ? <span>{lang === 'bn' ? e.area.name_bn : e.area.name_en}</span> : null}
        {item.unit ? <span>→ {t(`unit.${item.unit}`)}</span> : null}
      </div>
      {e.ai ? (
        <p className="small">
          <span className="chip chip--ai">AI</span>{' '}
          {aiIsSure(e.ai)
            ? t('triage.ai', { type: t(`type.${e.ai.suggested_type}`), urgency: t(`urgency.${e.ai.urgency}`), pct: pct(lang, e.ai.confidence) })
            : t('triage.aiUnsure')}
        </p>
      ) : null}
      {yes.length ? (
        <div>
          <strong>{t('triage.dangerYes')}</strong>
          <ul className="signs">
            {yes.map((k) => (
              <li key={k}>{t(`danger.${k}`)}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="muted">{t('triage.dangerNone')}</p>
      )}
      {e.bleeding ? (
        <p className="notice notice--wine">
          {t('triage.blood', {
            group: e.blood_group === 'unknown' || !e.blood_group ? `${t('help.blood.unknown')} → O−` : e.blood_group.replace('-', '−'),
            bags: num(lang, e.compatible_bags ?? 0),
          })}
        </p>
      ) : null}
      {item.missing.length ? (
        <div className="notice notice--amber">
          <strong>{t('triage.lacks', { items: missingText(item.missing) })}</strong>
          <p className="small">{t('triage.lacks.note')}</p>
        </div>
      ) : null}
      {e.phone ? (
        <div>
          <span className="label">{t('triage.phone')}</span>
          <a className="phone-link" href={`tel:${e.phone}`} data-testid="family-phone">
            <Icon name="phone" className="" />
            {phoneGroups(e.phone)}
          </a>
        </div>
      ) : null}
      {e.ambulance ? (
        <p className="small">
          <Icon name="ambulance" className="" /> {t('triage.ambulance', { code: e.ambulance.code, driver: e.ambulance.driver_name })}
        </p>
      ) : null}
    </>
  );
}

function Incoming({ item, now, hospitalId, onDone }: { item: DeskItem; now: number; hospitalId: string; onDone: () => void }) {
  const t = useT();
  const lang = useLang();
  const [mode, setMode] = useState<'none' | 'accept' | 'redirect'>('none');
  const [doctor, setDoctor] = useState(() => {
    try {
      return typeof window === 'undefined' ? '' : (localStorage.getItem(`obhoy.doctor.${hospitalId}`) ?? '');
    } catch {
      return '';
    }
  });
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const e = item.emergency;
  const total = Math.max(1, (Date.parse(item.deadline) - Date.parse(item.sent_at)) / 1000);
  const left = (Date.parse(item.deadline) - now) / 1000;

  async function act(action: 'accept' | 'redirect') {
    setBusy(true);
    setError('');
    const fullReason = [reason, note.trim()].filter(Boolean).join(': ');
    const r = await post(action === 'accept' ? { action, requestId: item.request_id, doctorName: doctor } : { action, requestId: item.request_id, reason: fullReason });
    setBusy(false);
    if (!r.ok) {
      const known = ['already_taken', 'not_waiting', 'closed', 'doctor_name', 'reason'];
      setError(known.includes(r.error ?? '') ? t(`triage.err.${r.error}`) : t('common.error'));
      onDone();
      return;
    }
    if (action === 'accept') {
      try {
        localStorage.setItem(`obhoy.doctor.${hospitalId}`, doctor.trim());
      } catch {
        /* fine */
      }
    }
    onDone();
  }

  return (
    <article className={`card req${e.red ? ' req--red' : ''}`} data-request={item.request_id} data-type={e.type}>
      <div className="req__top">
        <span className="req__type">
          <Icon name={e.type} />
          {t(`type.${e.type}`)}
        </span>
        {e.red ? <span className="chip chip--red">{t('status.red')}</span> : null}
        <span className={`timer${left < total * 0.3 ? ' timer--low' : ''}`} suppressHydrationWarning>
          {t('triage.answerIn', { time: countdown(lang, left) })}
        </span>
      </div>
      <RequestFacts item={item} />
      {error ? <p className="error" role="alert">{error}</p> : null}
      {mode === 'none' ? (
        <div className="btn-row">
          <button type="button" className="btn btn--green" onClick={() => setMode('accept')} data-testid="accept">
            {t('triage.accept')}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => setMode('redirect')} data-testid="redirect">
            {t('triage.redirect')}
          </button>
        </div>
      ) : mode === 'accept' ? (
        <div className="inline-form">
          <label className="field">
            <span className="label">{t('triage.doctor')}</span>
            <input value={doctor} onChange={(ev) => setDoctor(ev.target.value)} placeholder={t('triage.doctor.placeholder')} maxLength={80} data-testid="doctor" />
          </label>
          <div className="btn-row">
            <button type="button" className="btn btn--green" disabled={busy || doctor.trim().length < 2} onClick={() => act('accept')} data-testid="confirm-accept">
              {t('triage.confirmAccept')}
            </button>
            <button type="button" className="btn btn--quiet btn--small" onClick={() => setMode('none')}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="inline-form">
          <span className="label">{t('triage.reason')}</span>
          <div className="chips">
            {(['bed', 'doctor', 'equipment', 'other'] as const).map((k) => (
              <button key={k} type="button" data-reason={k} className={`pick${reason === t(`triage.reason.${k}`) ? ' is-on' : ''}`} style={{ fontSize: 16 }} onClick={() => setReason(t(`triage.reason.${k}`))}>
                {t(`triage.reason.${k}`)}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="sr-only">{t('triage.reason.placeholder')}</span>
            <input value={note} onChange={(ev) => setNote(ev.target.value)} placeholder={t('triage.reason.placeholder')} maxLength={120} style={{ fontSize: 18 }} />
          </label>
          <div className="btn-row">
            <button type="button" className="btn" disabled={busy || (!reason && note.trim().length < 2)} onClick={() => act('redirect')} data-testid="confirm-redirect">
              {t('triage.confirmRedirect')}
            </button>
            <button type="button" className="btn btn--quiet btn--small" onClick={() => setMode('none')}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function Accepted({ item, now, onDone }: { item: DeskItem; now: number; onDone: () => void }) {
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const e = item.emergency;
  const holdLeft = e.hold_until ? (Date.parse(e.hold_until) - now) / 1000 : 0;
  const pos = e.ambulance?.trip ? ambulancePosition(e.ambulance.trip, now) : null;
  async function arrived() {
    setBusy(true);
    await post({ action: 'arrived', requestId: item.request_id });
    setBusy(false);
    onDone();
  }
  return (
    <article className={`card req${e.red ? ' req--red' : ''}`} data-accepted={item.request_id}>
      <div className="req__top">
        <span className="req__type">
          <Icon name={e.type} />
          {t(`type.${e.type}`)}
        </span>
        {e.red ? <span className="chip chip--red">{t('status.red')}</span> : null}
        <span className={`timer${e.status === 'hold_expired' ? ' timer--low' : ''}`} suppressHydrationWarning>
          {e.status === 'hold_expired' ? t('triage.holdExpired') : t('triage.holdLeft', { time: countdown(lang, holdLeft) })}
        </span>
      </div>
      <p style={{ fontWeight: 700 }}>{t('triage.status.accepted', { doctor: item.doctor_name ?? '' })}</p>
      {pos && pos.leg !== 'arrived' ? (
        <p className="small" suppressHydrationWarning>
          {pos.leg === 'to_patient' ? t('status.amb.coming', { time: minutes(lang, pos.minutesLeft) }) : pos.leg === 'to_hospital' ? t('status.amb.toHospital', { time: minutes(lang, pos.minutesLeft) }) : t('status.amb.withYou')}
        </p>
      ) : null}
      <RequestFacts item={item} />
      <button type="button" className="btn btn--green btn--block" disabled={busy} onClick={arrived} data-testid="arrived">
        ✓ {t('triage.arrived')}
      </button>
    </article>
  );
}

function Resources({ hospital, onSaved }: { hospital: Hospital; onSaved: (h: Hospital) => void }) {
  const t = useT();
  const lang = useLang();
  const [units, setUnits] = useState(() => hospital.units.map((u) => ({ ...u })));
  const [staff, setStaff] = useState(() => Object.fromEntries(SPECIALTIES.map((s) => [s, hospital.staff.some((x) => x.specialty === s && x.on_duty)])));
  const [equip, setEquip] = useState(() => Object.fromEntries(EQUIPMENT.map((q) => [q, hospital.equipment.some((x) => x.equipment === q && x.working)])));
  const [blood, setBlood] = useState(() => Object.fromEntries(BLOOD_GROUPS.map((g) => [g, hospital.blood.find((b) => b.blood_group === g)?.bags ?? 0])));
  const [prices, setPrices] = useState(() => hospital.prices.map((p) => ({ ...p })));
  const [publish, setPublish] = useState(hospital.prices_published);
  const [load, setLoad] = useState(hospital.er_load);
  const [addUnit, setAddUnit] = useState<Unit | ''>('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const invalid = units.some((u) => u.free_beds > u.total_beds || u.free_beds < 0 || u.total_beds < 0);
  const missingUnits = UNITS.filter((u) => !units.some((x) => x.unit === u));

  const setUnit = (unit: Unit, patch: Partial<{ free_beds: number; total_beds: number }>) => {
    setUnits((us) => us.map((u) => (u.unit === unit ? { ...u, ...patch } : u)));
    setState('idle');
  };

  async function save() {
    if (invalid) return;
    setState('saving');
    const r = await post({
      action: 'update',
      er_load: load,
      prices_published: publish,
      units: units.map((u) => ({ unit: u.unit, total_beds: u.total_beds, free_beds: u.free_beds })),
      staff: SPECIALTIES.map((s) => ({ specialty: s, on_duty: staff[s] })),
      equipment: EQUIPMENT.map((q) => ({ equipment: q, working: equip[q] })),
      blood: BLOOD_GROUPS.map((g) => ({ blood_group: g, bags: blood[g] })),
      prices: prices.filter((p) => EMERGENCY_TYPES.includes(p.emergency_type)),
    });
    if (r.ok && r.hospital) {
      onSaved(r.hospital);
      setState('saved');
    } else setState('error');
  }

  return (
    <section id="resources" className="card stack" aria-labelledby="res-h" style={{ scrollMarginTop: 130 }} data-testid="resources">
      <div className="section-head">
        <h2 id="res-h">{t('triage.resources')}</h2>
        <span className="small muted">{t('triage.form.lastUpdate', { time: clock(lang, hospital.updated_at) })}</span>
      </div>

      <div>
        <h3>{t('triage.form.units')}</h3>
        {units.map((u) => (
          <div key={u.unit} className="unit-row" data-unit={u.unit}>
            <strong>{t(`unit.${u.unit}`)}</strong>
            <div style={{ textAlign: 'center' }}>
              <span className="label">{t('triage.form.free')}</span>
              <span className="stepper">
                <button type="button" aria-label="−" onClick={() => setUnit(u.unit, { free_beds: Math.max(0, u.free_beds - 1) })}>
                  −
                </button>
                <output aria-live="polite">{u.free_beds}</output>
                <button type="button" aria-label="+" onClick={() => setUnit(u.unit, { free_beds: Math.min(u.total_beds, u.free_beds + 1) })}>
                  +
                </button>
              </span>
            </div>
            <label style={{ textAlign: 'center' }}>
              <span className="label">{t('triage.form.total')}</span>
              <input className="num" type="number" min={0} max={2000} value={u.total_beds} onChange={(ev) => setUnit(u.unit, { total_beds: Math.max(0, Number(ev.target.value) || 0) })} />
            </label>
          </div>
        ))}
        {missingUnits.length ? (
          <div className="btn-row" style={{ marginTop: 8 }}>
            <select className="num" style={{ width: 'auto', flex: 1 }} value={addUnit} onChange={(ev) => setAddUnit(ev.target.value as Unit)} aria-label={t('triage.form.units')}>
              <option value="">+ {t('triage.form.units')}</option>
              {missingUnits.map((u) => (
                <option key={u} value={u}>
                  {t(`unit.${u}`)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn--small btn--quiet"
              disabled={!addUnit}
              onClick={() => {
                if (!addUnit) return;
                setUnits((us) => [...us, { unit: addUnit, total_beds: 1, free_beds: 0, updated_at: new Date().toISOString() }]);
                setAddUnit('');
              }}
            >
              +
            </button>
          </div>
        ) : null}
        {invalid ? <p className="error small">{t('triage.form.invalid')}</p> : null}
      </div>

      <div>
        <h3>{t('triage.form.staff')}</h3>
        {SPECIALTIES.map((s) => (
          <label key={s} className="toggle" data-specialty={s}>
            <span>{t(`spec.${s}`)}</span>
            <input type="checkbox" checked={staff[s]} onChange={(ev) => (setStaff({ ...staff, [s]: ev.target.checked }), setState('idle'))} />
          </label>
        ))}
      </div>

      <div>
        <h3>{t('triage.form.equipment')}</h3>
        {EQUIPMENT.map((q) => (
          <label key={q} className="toggle" data-equipment={q}>
            <span>{t(`equip.${q}`)}</span>
            <input type="checkbox" checked={equip[q]} onChange={(ev) => (setEquip({ ...equip, [q]: ev.target.checked }), setState('idle'))} />
          </label>
        ))}
      </div>

      <div>
        <h3>{t('triage.form.blood')}</h3>
        <div className="blood-grid">
          {BLOOD_GROUPS.map((g) => (
            <label key={g}>
              {g.replace('-', '−')}
              <input className="num" type="number" min={0} value={blood[g]} onChange={(ev) => (setBlood({ ...blood, [g]: Math.max(0, Number(ev.target.value) || 0) }), setState('idle'))} />
            </label>
          ))}
        </div>
      </div>

      <div>
        <h3>{t('triage.form.prices')}</h3>
        <label className="toggle">
          <span>{t('triage.form.publish')}</span>
          <input type="checkbox" checked={publish} onChange={(ev) => (setPublish(ev.target.checked), setState('idle'))} />
        </label>
        <div className="price-row small muted" aria-hidden="true">
          <span />
          <span>{t('triage.form.deposit')}</span>
          <span>{t('triage.form.min')}</span>
          <span>{t('triage.form.max')}</span>
        </div>
        {prices.map((p, i) => (
          <div key={p.emergency_type} className="price-row">
            <span>{t(`type.${p.emergency_type}`)}</span>
            {(['deposit_bdt', 'min_bdt', 'max_bdt'] as const).map((f) => (
              <input
                key={f}
                className="num"
                type="number"
                min={0}
                aria-label={`${t(`type.${p.emergency_type}`)} ${t(`triage.form.${f === 'deposit_bdt' ? 'deposit' : f === 'min_bdt' ? 'min' : 'max'}`)}`}
                value={p[f]}
                onChange={(ev) => {
                  const v = Math.max(0, Number(ev.target.value) || 0);
                  setPrices((ps) => ps.map((x, j) => (j === i ? { ...x, [f]: v } : x)));
                  setState('idle');
                }}
              />
            ))}
          </div>
        ))}
      </div>

      <label className="field">
        <span className="label">
          {t('triage.form.load')} — {t('triage.form.loadValue', { pct: pct(lang, load) })}
        </span>
        <input type="range" min={0} max={1} step={0.05} value={load} onChange={(ev) => (setLoad(Number(ev.target.value)), setState('idle'))} style={{ minHeight: 44, padding: 0, border: 'none' }} />
      </label>

      <button type="button" className="btn btn--block" disabled={invalid || state === 'saving'} onClick={save} data-testid="save">
        {t('triage.form.save')}
      </button>
      {state === 'saved' ? <p className="notice notice--green" role="status">{t('triage.form.saved')}</p> : null}
      {state === 'error' ? <p className="error" role="alert">{t('common.error')}</p> : null}
    </section>
  );
}
