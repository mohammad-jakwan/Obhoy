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
    <form onSubmit={submit} className="t-panel mx-auto mt-16 flex w-full max-w-[420px] flex-col gap-3 bg-white/90 p-6">
      <h1 className="text-2xl font-bold leading-tight text-t-ink">{tt(lang, "signin.title")}</h1>
      <p className="text-sm text-t-ink-2">{tt(lang, "signin.note")}</p>
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {tt(lang, "signin.email")}
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-12 rounded-[4px] border border-t-line bg-white px-3 text-base font-normal text-t-ink outline-none focus:border-t-ink-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-t-ink-2">
        {tt(lang, "signin.password")}
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="h-12 rounded-[4px] border border-t-line bg-white px-3 text-base font-normal text-t-ink outline-none focus:border-t-ink-2"
        />
      </label>
      {error ? (
        <p role="alert" className="rounded-[4px] border border-t-line bg-t-hover px-3 py-2 text-sm text-t-ink">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} aria-busy={busy} className="h-12 rounded-[4px] bg-t-wine text-base font-semibold text-white hover:brightness-110 disabled:opacity-50">
        {tt(lang, "signin.go")}
      </button>
    </form>
  );
}
