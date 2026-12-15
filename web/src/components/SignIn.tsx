'use client';
import { useState } from 'react';
import { DemoBanner, TopBar, useT } from './ui';

export default function SignIn({ app, offline }: { app: 'triage' | 'radar'; offline: boolean }) {
  const t = useT();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/auth/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password, app }),
      });
      const j = (await r.json()) as { ok: boolean; error?: string };
      if (j.ok) {
        window.location.reload();
        return;
      }
      setError(j.error === 'wrong_app' ? t('signIn.wrongApp', { app: t(`app.${app}`) }) : t('signIn.failed'));
    } catch {
      setError(t('common.error'));
    }
    setBusy(false);
  }

  return (
    <>
      <TopBar app={app} />
      <DemoBanner />
      <main className="page" id="main">
        <section className="card signin">
          <h1 style={{ fontSize: 24, marginBottom: 12 }}>{t(app === 'triage' ? 'signIn.triage' : 'signIn.radar')}</h1>
          <form onSubmit={submit}>
            <label className="field">
              <span className="label">{t('signIn.email')}</span>
              <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} style={{ fontSize: 18 }} data-testid="email" />
            </label>
            <label className="field">
              <span className="label">{t('signIn.password')}</span>
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} style={{ fontSize: 18 }} data-testid="password" />
            </label>
            {error ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null}
            <button type="submit" className="btn btn--block" disabled={busy} data-testid="sign-in">
              {busy ? t('signIn.busy') : t('signIn.submit')}
            </button>
            {offline ? <p className="notice notice--wine small">{t('signIn.offlineHint')}</p> : null}
          </form>
        </section>
      </main>
    </>
  );
}
