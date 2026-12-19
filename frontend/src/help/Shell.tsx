"use client";
// The frame every Help screen shares: logo, language switch, back arrow,
// progress, and the bottom bar with the red 999 circle left of the wine pill.
import { useEffect, useRef, type ReactNode } from "react";
import { BackIcon, PhoneIcon } from "./icons";
import { t, type Lang } from "./texts";

export type CaseTone = "red" | "amber" | "green";

export function Shell({
  lang,
  setLang,
  step,
  onBack,
  children,
  action,
  tone = null,
  page,
}: {
  lang: Lang;
  setLang: (l: Lang) => void;
  /** 1 to 4; the status screen passes 4. */
  step: number;
  onBack?: () => void;
  children: ReactNode;
  /** The wine pill: label, what it does, and whether it can be pressed. */
  action?: { label: string; onClick: () => void; disabled?: boolean; busy?: boolean };
  /** The case colour on the whole screen, once the answers and the AI agree; null: neutral. */
  tone?: CaseTone | null;
  /** "start": the first page, with wine and amber a little dimmer. */
  page?: "start";
}) {
  return (
    <div lang={lang} className="help-shell mx-auto flex min-h-dvh max-w-[480px] flex-col" data-tone={tone ?? undefined} data-page={page}>
      {tone ? <div className="case-tone" data-tone={tone} aria-hidden /> : null}
      <header className="flex items-center gap-2 px-4 pt-4">
        {onBack ? (
          <button type="button" onClick={onBack} aria-label={t(lang, "common.back")} className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-white/60">
            <BackIcon />
          </button>
        ) : null}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/obhoy-logo.svg" alt="" width={34} height={34} className="h-[34px] w-[34px]" />
        <p className="text-[26px] font-bold leading-none tracking-tight">
          Obhoy <span className="text-base font-medium text-wine">{t(lang, "app.help")}</span>
        </p>
        <div className="ml-auto flex rounded-full border border-white bg-white/70 p-1 text-sm font-semibold" role="group" aria-label="Language">
          {(["en", "bn"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={lang === l}
              onClick={() => setLang(l)}
              className={`h-9 min-w-12 rounded-full px-3 ${lang === l ? "bg-wine text-white" : "text-ink-2"}`}
            >
              {l === "en" ? "EN" : "বাং"}
            </button>
          ))}
        </div>
      </header>

      <div className="px-4 pt-3" aria-hidden>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? "bg-wine" : "bg-line"}`} />
          ))}
        </div>
        <p className="mt-1 text-xs text-ink-2">{t(lang, "common.step", { n: step })}</p>
      </div>

      <main className="flex-1 px-4 pb-2 pt-1">{children}</main>

      {/* The bottom padding is the fixed bar's height, so nothing hides under it. */}
      <p className="px-4 pb-[86px] text-center text-[11px] leading-tight text-ink-2">{t(lang, "common.demo")}</p>

      <nav className="bottom-bar fixed inset-x-0 bottom-0 z-[1000]">
        <div className="mx-auto flex max-w-[480px] items-center gap-3 px-4 py-3">
          <a
            href="tel:999"
            aria-label={t(lang, "common.call999")}
            className="flex h-14 shrink-0 items-center gap-1.5 rounded-full bg-danger px-4 text-lg font-bold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_4px_0_#7a0b08,0_9px_18px_rgb(185_15_11/0.35)] active:translate-y-[2px] active:shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_2px_0_#7a0b08,0_5px_12px_rgb(185_15_11/0.35)]"
          >
            <PhoneIcon />
            <span>{lang === "bn" ? "৯৯৯" : "999"}</span>
          </a>
          {action ? (
            <button
              type="button"
              onClick={action.onClick}
              disabled={action.disabled || action.busy}
              aria-busy={action.busy}
              className="h-14 flex-1 rounded-full bg-wine text-lg font-semibold text-white shadow-[0_4px_14px_rgb(140_28_46/0.3)] disabled:opacity-50"
            >
              {action.label}
            </button>
          ) : null}
        </div>
      </nav>
    </div>
  );
}

/** A short note: grey by default, amber for warnings, red only for danger. */
export function Note({ tone = "grey", children }: { tone?: "grey" | "amber" | "red"; children: ReactNode }) {
  const cls =
    tone === "red"
      ? "border-danger/30 bg-danger-soft text-danger"
      : tone === "amber"
        ? "border-amber/30 bg-amber-soft text-amber"
        : "border-line bg-white/70 text-ink-2";
  return (
    <p role={tone === "grey" ? undefined : "alert"} className={`rounded-2xl border px-3 py-2 text-sm ${cls}`}>
      {children}
    </p>
  );
}

/**
 * A send or read problem. It scrolls itself above the bottom bar when it
 * appears, so the family sees why nothing happened (the bar would hide it).
 */
export function ProblemNote({ children }: { children: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [children]);
  return (
    <div ref={ref} className="scroll-mb-32">
      <Note tone="amber">{children}</Note>
    </div>
  );
}
