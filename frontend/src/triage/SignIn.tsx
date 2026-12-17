"use client";
// One sign-in per hospital desk (authentication); the backend then shows each
// desk only its own hospital's patients (authorisation).
import { useState } from "react";
import type { Lang } from "@/help/texts";
import { ApiError, signIn, type Session } from "./api";
import { tt } from "./texts";

export function SignIn({ lang, onSignedIn, note }: { lang: Lang; onSignedIn: (s: Session) => void; note?: string | null }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(note ?? null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const s = await signIn(email.trim(), password);
      if (s.user.role !== "HOSPITAL_STAFF") {
        setError(tt(lang, "signin.admin"));
        return;
      }
      onSignedIn(s);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        const seconds = Number(err.body.retryAfterSeconds);
        setError(tt(lang, "signin.tooMany", { n: Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds / 60)) : 15 }));
      }
      else if (err instanceof ApiError) setError(tt(lang, "signin.wrong"));
      else setError(tt(lang, "signin.offline"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="glass mx-auto mt-10 flex w-full max-w-[420px] flex-col gap-3 p-6">
      <h1 className="text-2xl font-bold leading-tight">{tt(lang, "signin.title")}</h1>
      <p className="text-sm text-ink-2">{tt(lang, "signin.note")}</p>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {tt(lang, "signin.email")}
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-12 rounded-2xl border border-line bg-white/80 px-3 text-base font-normal outline-none focus:border-wine"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        {tt(lang, "signin.password")}
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-12 rounded-2xl border border-line bg-white/80 px-3 text-base font-normal outline-none focus:border-wine"
        />
      </label>
      {error ? (
        <p role="alert" className="rounded-2xl border border-amber/30 bg-amber-soft px-3 py-2 text-sm text-amber">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} aria-busy={busy} className="h-12 rounded-full bg-wine text-lg font-semibold text-white disabled:opacity-50">
        {tt(lang, "signin.go")}
      </button>
    </form>
  );
}
