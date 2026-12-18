"use client";
// "This may not be an emergency": shown after step 2 only for a calm case
// (Stable, a sure AI, no danger word or yes answer; backend/src/lib/calm.ts).
// It offers the 16263 helpline and a clinic. The 999 circle stays in the
// bottom bar, and the wine pill still finds a hospital, exactly as before.
import { useState } from "react";
import type { Assessment } from "./api";
import { PhoneIcon } from "./icons";
import { t, type Lang, type TextKey } from "./texts";

export function StepCalm({
  lang,
  a,
  onChoice,
}: {
  lang: Lang;
  a: Assessment;
  /** Counted once per choice for Radar; never blocks the family. */
  onChoice: (choice: "helpline" | "clinic") => void;
}) {
  const [clinic, setClinic] = useState(false);
  const urgency = a.ai ? t(lang, `urgency.${a.ai.modelUrgency}` as TextKey) : null;

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-[33px] font-bold leading-tight">{t(lang, "calm.heading")}</h1>
      <section className="glass flex flex-col gap-2 p-4">
        <p className="text-[15px] leading-snug text-ink">{urgency ? t(lang, "calm.because", { urgency }) : t(lang, "calm.because.tile")}</p>
        <p className="text-sm leading-snug text-ink-2">{t(lang, "calm.better")}</p>
      </section>

      <a
        href="tel:16263"
        onClick={() => onChoice("helpline")}
        className="glass flex items-center gap-3 p-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-wine"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-wine text-white">
          <PhoneIcon />
        </span>
        <span className="flex flex-col">
          <span className="text-lg font-bold leading-tight text-ink">{t(lang, "calm.helpline")}</span>
          <span className="text-sm text-ink-2">{t(lang, "calm.helpline.hint")}</span>
        </span>
      </a>

      <section className="glass flex flex-col gap-2 p-4">
        <p className="text-lg font-bold leading-tight text-ink">{t(lang, "calm.clinic")}</p>
        {clinic ? (
          <p className="text-[15px] leading-snug text-ink" aria-live="polite">{t(lang, "calm.clinic.done")}</p>
        ) : (
          <button
            type="button"
            onClick={() => {
              setClinic(true);
              onChoice("clinic");
            }}
            className="h-11 self-start rounded-full border border-wine px-4 text-[15px] font-semibold text-wine"
          >
            {t(lang, "calm.clinic.go")}
          </button>
        )}
      </section>

      <p className="text-[15px] font-semibold text-danger">{t(lang, "calm.worse")}</p>
    </div>
  );
}
