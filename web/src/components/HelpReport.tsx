'use client';
// Obhoy Help, first screen. A case that isn't red takes 3 taps:
//   1. the type tile  2. "None of these"  3. "Ask hospitals"
// (plus the phone number the first time; it is remembered on the phone).
// The area is pre-filled, with a link to change it.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  BLOOD_GROUPS,
  DANGER_QUESTIONS,
  DANGER_SIGNS_REVIEWED,
  EMERGENCY_TYPES,
  assessDanger,
  type BloodAnswer,
  type EmergencyType,
} from '@/lib/catalog';
import { isFamilyPhone, normalisePhone } from '@/lib/phone';
import { pct, phoneGroups } from '@/lib/format';
import { aiIsSure, aiUrgencyIsSure, aiWarns, whyWords } from '@/lib/ai-confidence';
import { dangerWordsToWarn, showMild, showOffTopic } from '@/lib/help-notes';
import { isInAppBrowser, listenOnce, savedVoiceLang, saveVoiceLang, type SpeechCtor, type SpeechRec, type VoiceEnd, type VoiceLang } from '@/lib/voice';
import type { Area, Classification, District } from '@/lib/types';
import { Call999, DemoBanner, Icon, TopBar, useLang, useT } from './ui';

type Loc = { kind: 'area'; id: string } | { kind: 'gps'; lat: number; lng: number };

const noSubscribe = () => () => {};
function speechCtor(): SpeechCtor | null {
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  if (isInAppBrowser(navigator.userAgent ?? '')) return null;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
const inAppBrowser = () => isInAppBrowser(navigator.userAgent ?? '');
/** Remembered on this phone only (the last phone number and area). */
function remembered(key: string): string | null {
  try {
    return typeof window === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The family's words with the AI's reason words marked. */
export function Highlighted({ text, words }: { text: string; words: string[] }) {
  const clean = words.filter((w) => w.trim().length > 1);
  if (!clean.length) return <>{text}</>;
  const esc = clean.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const parts = text.split(new RegExp(`(${esc.join('|')})`, 'giu'));
  return (
    <>
      {parts.map((p, i) =>
        clean.some((w) => w.toLowerCase() === p.toLowerCase()) ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>,
      )}
    </>
  );
}

export default function HelpReport({ areas, districts, offline }: { areas: Area[]; districts: District[]; offline: boolean }) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();

  const [type, setType] = useState<EmergencyType | null>(null);
  const [typeSource, setTypeSource] = useState<'tile' | 'ai'>('tile');
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [noneChosen, setNoneChosen] = useState(false);
  const [blood, setBlood] = useState<BloodAnswer | null>(null);
  const [text, setText] = useState('');
  const [ai, setAi] = useState<Classification | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<VoiceLang>(() => savedVoiceLang());
  const [voiceEnd, setVoiceEnd] = useState<VoiceEnd | null>(null);
  const voice = useSyncExternalStore(noSubscribe, speechCtor, () => null);
  const onClient = useSyncExternalStore(noSubscribe, () => true, () => false);
  const inApp = useSyncExternalStore(noSubscribe, inAppBrowser, () => false);
  const [loc, setLoc] = useState<Loc>(() => {
    const a = remembered('obhoy.area');
    return { kind: 'area', id: a && areas.some((x) => x.id === a) ? a : (areas[0]?.id ?? 'aftabnagar') };
  });
  const [showAreas, setShowAreas] = useState(false);
  const [gpsFail, setGpsFail] = useState(false);
  const [phone, setPhone] = useState(() => {
    const p = remembered('obhoy.phone');
    return p && isFamilyPhone(p) ? p : '';
  });
  const [editPhone, setEditPhone] = useState(() => !isFamilyPhone(remembered('obhoy.phone') ?? ''));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const dangerRef = useRef<HTMLElement>(null);
  const sendRef = useRef<HTMLElement>(null);
  const recRef = useRef<SpeechRec | null>(null);

  // Ask Obhoy's AI what the words describe (600 ms after typing stops).
  useEffect(() => {
    const q = text.trim();
    if (q.length < 3) return;
    const ctl = new AbortController();
    const id = setTimeout(async () => {
      setAiBusy(true);
      try {
        const r = await fetch('/api/help/classify', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ text: q, lang }),
          signal: ctl.signal,
        });
        if (r.ok) setAi((await r.json()) as Classification);
      } catch {
        /* typing on; the tiles always work */
      } finally {
        if (!ctl.signal.aborted) setAiBusy(false);
      }
    }, 600);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [text, lang]);

  const danger = useMemo(() => (type ? assessDanger(type, answers) : { red: false, bleeding: false, yes: [] as string[] }), [type, answers]);
  const answered = danger.red || noneChosen;
  const phoneOk = isFamilyPhone(phone);
  const ready = Boolean(type && answered && (!danger.bleeding || blood) && phoneOk);
  const need = !type ? 'help.need.type' : !answered ? 'help.need.danger' : danger.bleeding && !blood ? 'help.need.blood' : !phoneOk ? 'help.need.phone' : '';

  const area = loc.kind === 'area' ? areas.find((a) => a.id === loc.id) : null;
  const district = area ? districts.find((d) => d.id === area.district_id) : null;
  const placeName = area ? `${lang === 'bn' ? area.name_bn : area.name_en}${district && district.id !== area.id ? `, ${lang === 'bn' ? district.name_bn : district.name_en}` : ''}` : t('help.area.gpsName');

  function chooseType(next: EmergencyType, source: 'tile' | 'ai') {
    setType(next);
    setTypeSource(source);
    setAnswers({});
    setNoneChosen(false);
    setBlood(null);
    setError('');
    setTimeout(() => dangerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  function toggle(id: string) {
    setAnswers((a) => ({ ...a, [id]: !a[id] }));
    setNoneChosen(false);
  }

  function chooseNone() {
    setAnswers({});
    setNoneChosen(true);
    setBlood(null);
    setTimeout(() => sendRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  function takeGps() {
    setGpsFail(false);
    if (!navigator.geolocation) return setGpsFail(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLoc({ kind: 'gps', lat: pos.coords.latitude, lng: pos.coords.longitude });
        setShowAreas(false);
      },
      () => setGpsFail(true),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function toggleVoice() {
    if (!voice) return;
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const before = text;
    setVoiceEnd(null);
    setListening(true);
    try {
      recRef.current = listenOnce(
        voice,
        voiceLang,
        (said) => setText(`${before}${before ? ' ' : ''}${said}`.trim()),
        (how) => {
          setListening(false);
          setVoiceEnd(how === 'heard' ? null : how);
        },
      );
    } catch {
      // Never a silent tap: whatever went wrong, say so.
      recRef.current = null;
      setListening(false);
      setVoiceEnd('failed');
    }
  }

  function pickVoiceLang(l: VoiceLang) {
    if (listening) recRef.current?.stop();
    setVoiceLang(l);
    saveVoiceLang(l);
    setVoiceEnd(null);
  }

  async function send() {
    if (!ready || !type || sending) return;
    setSending(true);
    setError('');
    const qs = DANGER_QUESTIONS[type];
    const body = {
      lang,
      type,
      typeSource,
      ai: ai && text.trim().length >= 3 ? ai : null,
      danger: Object.fromEntries(qs.map((q) => [q.id, answers[q.id] === true])),
      bloodGroup: danger.bleeding ? blood : null,
      location: loc.kind === 'area' ? { areaId: loc.id } : { lat: loc.lat, lng: loc.lng },
      phone: normalisePhone(phone),
      consent: true,
    };
    try {
      const r = await fetch('/api/help/emergencies', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = (await r.json()) as { code?: string };
      if (r.status === 429) {
        setError(t('help.tooMany'));
        setSending(false);
        return;
      }
      if (!r.ok || !j.code) throw new Error('send failed');
      try {
        localStorage.setItem('obhoy.phone', normalisePhone(phone));
        if (loc.kind === 'area') localStorage.setItem('obhoy.area', loc.id);
      } catch {
        /* not remembered */
      }
      router.push(`/${lang}/status/${j.code}`);
    } catch {
      setError(t('common.error'));
      setSending(false);
    }
  }

  const aiConfident = aiIsSure(ai);
  const why = whyWords(ai);
  const notes = { text, ai, type, red: danger.red };
  const dangerWords = dangerWordsToWarn(notes);

  return (
    <>
      <TopBar app="help" />
      <DemoBanner />
      <main className="page" id="main">
        <h1 className="help-h1">{t('help.title')}</h1>
        <p className="lead">{t('help.pickType')}</p>

        <div className="tiles" role="radiogroup" aria-label={t('help.title')}>
          {EMERGENCY_TYPES.map((tp) => (
            <button
              key={tp}
              type="button"
              role="radio"
              aria-checked={type === tp}
              className={`tile${type === tp ? ' is-on' : ''}`}
              data-type={tp}
              onClick={() => chooseType(tp, 'tile')}
            >
              <Icon name={tp} />
              <span>{t(`type.${tp}`)}</span>
            </button>
          ))}
        </div>

        {type ? (
          <section ref={dangerRef} className={`card danger${danger.red ? ' danger--red' : ''}`} aria-labelledby="danger-h" style={{ scrollMarginTop: 72 }}>
            <div className="section-head">
              <h2 id="danger-h">{t('help.danger.title')}</h2>
            </div>
            <p className="muted small">{t('help.danger.hint')}</p>
            {!DANGER_SIGNS_REVIEWED ? <p className="draft-note">{t('help.danger.draft')}</p> : null}
            <div className="checks">
              {DANGER_QUESTIONS[type].map((q) => (
                <button key={q.id} type="button" role="checkbox" aria-checked={answers[q.id] === true} className={`check${answers[q.id] ? ' is-on' : ''}`} data-q={q.id} onClick={() => toggle(q.id)}>
                  <span className="check__box" aria-hidden="true">{answers[q.id] ? '✓' : ''}</span>
                  <span>{t(`danger.${q.id}`)}</span>
                </button>
              ))}
            </div>
            {danger.red ? (
              <div className="redbox" role="alert">
                <strong>{t('help.red.title')}</strong>
                <p>{t('help.red.body')}</p>
              </div>
            ) : (
              <button type="button" className={`btn btn--outline btn--block${noneChosen ? ' is-on' : ''}`} style={{ marginTop: 12 }} aria-pressed={noneChosen} onClick={chooseNone} data-testid="none">
                {noneChosen ? `✓ ${t('help.danger.noneChosen')}` : t('help.danger.none')}
              </button>
            )}
            {danger.bleeding ? (
              <fieldset className="card card--flat" style={{ marginTop: 12, border: '2px solid var(--line-strong)' }}>
                <legend style={{ fontWeight: 800, padding: '0 6px' }}>{t('help.blood.title')}</legend>
                <div className="chips" role="radiogroup" aria-label={t('help.blood.title')}>
                  {[...BLOOD_GROUPS, 'unknown' as const].map((g) => (
                    <button key={g} type="button" role="radio" aria-checked={blood === g} className={`pick${blood === g ? ' is-on' : ''}`} data-blood={g} onClick={() => setBlood(g)}>
                      {g === 'unknown' ? t('help.blood.unknown') : g.replace('-', '−')}
                    </button>
                  ))}
                </div>
                <p className="muted small" style={{ marginTop: 8 }}>{t('help.blood.note')}</p>
              </fieldset>
            ) : null}
            {aiWarns(ai) && !danger.red && !dangerWords.length && text.trim().length >= 3 ? <p className="notice notice--red" style={{ marginTop: 12 }}>{t('help.aiWarn')}</p> : null}
            <p className="tip" style={{ marginTop: 12 }}>
              <strong>{t('tip.title')}</strong>
              {t(`tip.${type}`)}
            </p>
          </section>
        ) : null}

        <section className="describe" style={{ marginTop: 18 }}>
          <label htmlFor="describe" style={{ fontWeight: 700 }}>
            {t('help.describe')}
          </label>
          <div className="describe__row">
            <textarea id="describe" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('help.describe.placeholder')} maxLength={500} lang={lang} />
            {voice ? (
              <div className="mic-box">
                <button type="button" className={`mic${listening ? ' is-on' : ''}`} onClick={toggleVoice} aria-pressed={listening} data-testid="mic">
                  <Icon name="mic" />
                  {listening ? t('help.voice.stop') : t('help.voice')}
                </button>
                <div className="mic-lang" role="group" aria-label={t('help.voice.lang')}>
                  {(['bn', 'en'] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      className={voiceLang === l ? 'is-on' : ''}
                      aria-pressed={voiceLang === l}
                      onClick={() => pickVoiceLang(l)}
                      lang={l}
                      data-testid={`mic-lang-${l}`}
                    >
                      {l === 'bn' ? 'বাং' : 'EN'}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          {voice && listening ? (
            <p className="muted small" role="status" style={{ marginTop: 6 }} data-testid="voice-listening">
              {t('help.voice.listening', { lang: t(`help.voice.name.${voiceLang}`) })}
            </p>
          ) : null}
          {voice && voiceEnd ? (
            <p className="notice notice--amber small" role="status" style={{ marginTop: 6 }} data-testid="voice-hint">
              {t(`help.voice.${voiceEnd}`, { lang: t(`help.voice.name.${voiceLang}`), other: t(`help.voice.name.${voiceLang === 'bn' ? 'en' : 'bn'}`) })}
            </p>
          ) : null}
          {voice ? <p className="muted small" style={{ marginTop: 4 }}>{t('help.voice.note')}</p> : null}
          {onClient && !voice ? (
            <p className="muted small" style={{ marginTop: 4 }} data-testid="voice-none">
              {t(inApp ? 'help.voice.inApp' : 'help.voice.none')}
            </p>
          ) : null}
          {aiBusy && !(ai && text.trim().length >= 3) ? <p className="muted" style={{ marginTop: 8 }}>{t('help.ai.thinking')}</p> : null}
          {ai && text.trim().length >= 3 ? (
            <div className="card ai" aria-live="polite" data-testid="ai-card">
              <div className="ai__head">
                <span className={`chip ${ai.source === 'ai' ? 'chip--ai' : 'chip--estimate'}`}>{ai.source === 'ai' ? 'AI' : t('status.pSource.estimate')}</span>
                <span>{t('help.ai.title')}</span>
                <span className="muted small">· {ai.source === 'ai' ? t('help.ai.source.ai') : t('help.ai.source.rules')}</span>
              </div>
              {aiConfident ? (
                <>
                  <p className="ai__type">{t('help.ai.suggests', { type: t(`type.${ai.suggested_type}`) })}</p>
                  <div className="kv" style={{ alignItems: 'center' }}>
                    <span>{t('help.ai.sure', { pct: pct(lang, ai.confidence) })}</span>
                    <span className="meter" style={{ flex: 1, minWidth: 100 }} aria-hidden="true">
                      <span style={{ width: `${Math.round(ai.confidence * 100)}%` }} />
                    </span>
                  </div>
                  {why.length ? (
                    <>
                      <p style={{ marginTop: 6 }} data-testid="ai-why">{t('help.ai.because', { words: why.map((r) => `“${r}”`).join(', ') })}</p>
                      <p className="ai__words ai-words">
                        <Highlighted text={text} words={why} />
                      </p>
                    </>
                  ) : null}
                  {aiUrgencyIsSure(ai) ? <p style={{ marginTop: 6 }}>{t('help.ai.urgency', { urgency: t(`urgency.${ai.urgency}`) })}</p> : null}
                  <div className="btn-row" style={{ marginTop: 10 }}>
                    {type === ai.suggested_type ? (
                      <span className="chip chip--green">✓ {t('help.ai.using')}</span>
                    ) : (
                      <button type="button" className="btn btn--small" onClick={() => chooseType(ai.suggested_type, 'ai')} data-testid="use-ai">
                        {t('help.ai.use')}
                      </button>
                    )}
                  </div>
                  {type && type !== ai.suggested_type ? <p className="muted small" style={{ marginTop: 6 }}>{t('help.ai.youChose', { type: t(`type.${type}`) })}</p> : null}
                </>
              ) : (
                <p style={{ marginTop: 6 }}>{t('help.ai.low')}</p>
              )}
            </div>
          ) : null}
          {dangerWords.length ? (
            <p className="notice notice--red" role="alert" style={{ marginTop: 10 }} data-testid="note-danger-words">
              {t('help.dangerWords', { words: dangerWords.map((w) => `“${w}”`).join(', ') })}{' '}
              <a className="linkish" href="tel:999">
                {t('common.call999')}
              </a>
            </p>
          ) : null}
          {showOffTopic(notes) ? (
            <p className="notice notice--soft" style={{ marginTop: 10 }} data-testid="note-off-topic">
              {t('help.offTopic')}
            </p>
          ) : null}
          {showMild(notes) ? (
            <p className="notice notice--soft" style={{ marginTop: 10 }} data-testid="note-mild">
              {t('help.mild')}{' '}
              <a className="linkish" href="tel:16263">
                {t('help.mild.call')}
              </a>
            </p>
          ) : null}
        </section>

        {type && answered ? (
          <section ref={sendRef} className="card send stack" style={{ marginTop: 18, scrollMarginTop: 72 }} aria-label={t('help.send')}>
            <div className="row">
              <Icon name="pin" />
              <div>
                <span className="label">{t('help.where')}</span>
                <strong data-testid="place">{placeName}</strong>
              </div>
              <button type="button" className="linkish" onClick={() => setShowAreas((s) => !s)} aria-expanded={showAreas} data-testid="change-area">
                {t('help.change')}
              </button>
            </div>
            {showAreas ? (
              <div>
                <span className="label">{t('help.area.pick')}</span>
                <div className="areas">
                  {areas.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={loc.kind === 'area' && loc.id === a.id ? 'is-on' : ''}
                      data-area={a.id}
                      onClick={() => {
                        setLoc({ kind: 'area', id: a.id });
                        setShowAreas(false);
                      }}
                    >
                      {lang === 'bn' ? a.name_bn : a.name_en}
                    </button>
                  ))}
                  <button type="button" className="areas__gps" onClick={takeGps}>
                    {t('help.area.gps')}
                  </button>
                </div>
                {gpsFail ? <p className="error small">{t('help.area.gpsFail')}</p> : null}
              </div>
            ) : null}

            {editPhone ? (
              <label className="field">
                <span className="label">{t('help.phone')}</span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  aria-invalid={phone.length >= 11 && !phoneOk}
                  data-testid="phone"
                />
                {phone.length >= 11 && !phoneOk ? <span className="error small">{t('help.phone.invalid')}</span> : null}
              </label>
            ) : (
              <div className="row">
                <Icon name="phone" />
                <div>
                  <span className="label">{t('help.phone')}</span>
                  <strong>{t('help.phone.saved', { phone: phoneGroups(phone) })}</strong>
                </div>
                <button type="button" className="linkish" onClick={() => setEditPhone(true)}>
                  {t('help.change')}
                </button>
              </div>
            )}

            <p className="consent">
              {t('help.consent')} <a href={`/${lang}/privacy`}>{t('help.consent.more')}</a>
            </p>
            {error ? <p className="error" role="alert">{error}</p> : null}
            <button type="button" className={`btn btn--block btn--big${danger.red ? ' btn--red' : ''}`} disabled={!ready || sending} onClick={send} data-testid="send">
              {sending ? t('help.sending') : danger.red ? t('help.send.red') : t('help.send')}
            </button>
            {need ? <p className="need">{t(need)}</p> : null}
          </section>
        ) : null}

        <nav className="footer-links" aria-label="Obhoy">
          <a href={`/${lang}/privacy`}>{t('common.privacy')}</a>
          <a href={`/${lang}/triage`}>{t('app.triage')}</a>
          <a href={`/${lang}/radar`}>{t('app.radar')}</a>
          {offline ? <span className="muted">offline</span> : null}
        </nav>
      </main>
      <Call999 />
    </>
  );
}
