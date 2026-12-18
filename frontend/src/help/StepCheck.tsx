"use client";
// Screen 2: what we think (type, urgency colour, one-line why), one
// right-now question when the words hold a danger word, the type's danger
// questions on the same screen, and the blood chips only after a bleeding yes
// (or a bleeding danger word).
import type { Assessment, Level } from "./api";
import { TYPE_ICON } from "./icons";
import { Note } from "./Shell";
import { DANGER, NOW_QUESTION, NOW_QUESTION_ANY, TYPE_NAME, pick, t, type Lang, type TextKey } from "./texts";

/** Same order as the Triage desk: A+ B+ O+ AB+ / A- B- O- AB-. */
const BLOOD_CHIPS = ["A+", "B+", "O+", "AB+", "A-", "B-", "O-", "AB-"];
const TIME_CRITICAL = new Set(["heart", "stroke", "snakebite", "poisoning"]);
const AI_NAME = { openrouter: "OpenRouter", gemini: "Gemini", groq: "Groq", cerebras: "Cerebras", "obhoy-ai": "Obhoy word model" } as const;

const LEVEL_STYLE: Record<Level, string> = {
  red: "bg-danger text-white",
  amber: "bg-amber-soft text-amber border border-amber/40",
  // Help uses no green (CLAUDE.md): wine for a good state.
  green: "bg-wine-soft text-wine border border-wine/30",
};

/** The one line that best explains the colour. */
function why(lang: Lang, a: Assessment): string {
  if (a.dangerWords.length && !a.wordsDenied) return t(lang, "check.why.words", { words: a.dangerWords.map((w) => w.words).join(", ") });
  if (a.yes.length) return t(lang, "check.why.yes");
  if (a.unanswered.length) return t(lang, "check.why.unanswered");
  if (TIME_CRITICAL.has(a.type)) return t(lang, "check.why.timeCritical");
  return t(lang, "check.why.green");
}

export function StepCheck({
  lang,
  a,
  answers,
  setAnswer,
  setAllNo,
  blood,
  setBlood,
  onChangeType,
  problem,
  now,
  setNow,
}: {
  lang: Lang;
  a: Assessment;
  /** The answer to the right-now question, if given. */
  now: boolean | undefined;
  setNow: (v: boolean) => void;
  answers: Record<string, boolean>;
  setAnswer: (id: string, v: boolean) => void;
  setAllNo: () => void;
  blood: string | null;
  setBlood: (b: string) => void;
  onChangeType: () => void;
  problem: string | null;
}) {
  const allNo = a.questions.length > 0 && a.questions.every((q) => answers[q.id] === false);

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-[33px] font-bold leading-tight">{t(lang, "check.heading")}</h1>
      <section className="glass flex flex-col gap-2 p-4" aria-live="polite">
        <p className="text-sm text-ink-2">{t(lang, "check.title")}</p>
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-wine">{TYPE_ICON[a.type]}</span>
          <p className="flex-1 text-xl font-bold leading-tight">{pick(lang, TYPE_NAME[a.type])}</p>
          <button type="button" onClick={onChangeType} className="h-10 rounded-full px-3 text-sm font-semibold text-wine underline-offset-2 hover:underline">
            {t(lang, "check.change")}
          </button>
        </div>
        <p className={`self-start rounded-full px-3 py-1 text-sm font-semibold ${LEVEL_STYLE[a.level]}`}>{t(lang, `level.${a.level}` as TextKey)}</p>
        <p className="text-[15px] leading-snug text-ink">{why(lang, a)}</p>
        {a.typeSource === "ai" ? <p className="text-sm text-ink-2">{t(lang, "check.why.ai", { type: pick(lang, TYPE_NAME[a.type]) })}</p> : null}
        {a.typeSource === "default" ? <p className="text-xs text-ink-2">{t(lang, "check.why.default")}</p> : null}
        {a.aiPending ? <p className="text-sm text-ink-2">{t(lang, "check.ai.pending")}</p> : null}
        {a.aiLimited ? <p className="text-sm text-ink-2">{t(lang, "check.ai.limited")}</p> : null}
        {a.ai?.source === "none" ? <p className="text-sm text-ink-2">{t(lang, "check.ai.none")}</p> : null}
        {a.ai && a.ai.source !== "none" ? (
          <div className="rounded-2xl border border-line bg-white/70 px-3 py-2 text-sm text-ink-2">
            <p className="font-semibold text-ink">
              {t(lang, "check.ai.label", {
                source: AI_NAME[a.ai.source],
                // After a "No" to the right-now question, the danger words no longer raise it: show the model's own reading.
                urgency: t(lang, `urgency.${a.wordsDenied ? a.ai.modelUrgency : a.ai.urgency}` as TextKey),
              })}
            </p>
            {a.ai.why ? <p>{a.ai.why[lang]}</p> : null}
            <p className="text-xs">{t(lang, "check.ai.note")}</p>
          </div>
        ) : null}
      </section>

      {a.nowQuestion ? (
        <section className="glass flex flex-col gap-2 p-3" aria-live="polite">
          <h2 className="px-1 text-lg font-bold">{t(lang, "now.title")}</h2>
          <div className="tile flex items-center gap-2 p-2.5">
            <span className="flex-1 text-[15px] leading-snug">
              {pick(lang, NOW_QUESTION[a.nowQuestion] ?? NOW_QUESTION_ANY)}
              <span className="mt-0.5 block text-xs text-ink-2">{t(lang, "now.because", { words: a.dangerWords[0]?.words ?? "" })}</span>
            </span>
            <span className="flex shrink-0 gap-1.5" role="group">
              <button
                type="button"
                aria-pressed={now === true}
                onClick={() => setNow(true)}
                className={`h-11 min-w-14 rounded-full px-3 font-semibold ${now === true ? "bg-danger text-white" : "border border-line bg-white text-ink-2"}`}
              >
                {t(lang, "danger.yes")}
              </button>
              <button
                type="button"
                aria-pressed={now === false}
                onClick={() => setNow(false)}
                className={`h-11 min-w-14 rounded-full px-3 font-semibold ${now === false ? "bg-wine text-white" : "border border-line bg-white text-ink-2"}`}
              >
                {t(lang, "danger.no")}
              </button>
            </span>
          </div>
          {now === false ? <p className="px-1 text-sm text-ink-2">{t(lang, "now.no")}</p> : null}
        </section>
      ) : null}

      {a.red ? <Note tone="red">{t(lang, "red.note")}</Note> : null}

      <section className="glass flex flex-col gap-2 p-3">
        <h2 className="px-1 text-lg font-bold">{t(lang, "danger.title")}</h2>
        <ul className="flex flex-col gap-2">
          {a.questions.map((q) => {
            const v = answers[q.id];
            return (
              <li key={q.id} className="tile flex items-center gap-2 p-2.5">
                <span className="flex-1 text-[15px] leading-snug">{pick(lang, DANGER[q.id] ?? { en: q.id, bn: q.id })}</span>
                <span className="flex shrink-0 gap-1.5" role="group">
                  <button
                    type="button"
                    aria-pressed={v === true}
                    onClick={() => setAnswer(q.id, true)}
                    className={`h-11 min-w-14 rounded-full px-3 font-semibold ${v === true ? "bg-danger text-white" : "border border-line bg-white text-ink-2"}`}
                  >
                    {t(lang, "danger.yes")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={v === false}
                    onClick={() => setAnswer(q.id, false)}
                    className={`h-11 min-w-14 rounded-full px-3 font-semibold ${v === false ? "bg-wine text-white" : "border border-line bg-white text-ink-2"}`}
                  >
                    {t(lang, "danger.no")}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          aria-pressed={allNo}
          onClick={setAllNo}
          className={`h-12 rounded-full font-semibold ${allNo ? "border-2 border-wine bg-wine-soft text-wine" : "border border-line bg-white text-ink"}`}
        >
          {t(lang, "danger.none")}
        </button>
        <p className="px-1 text-xs text-ink-2">{t(lang, "danger.draft")}</p>
      </section>

      {a.bleeding ? (
        <section className="glass flex flex-col gap-2 p-3">
          <h2 className="px-1 text-lg font-bold">{t(lang, "blood.title")}</h2>
          <div className="grid grid-cols-4 gap-2">
            {[...BLOOD_CHIPS, "unknown"].map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={blood === g}
                onClick={() => setBlood(g)}
                className={`h-12 rounded-2xl text-lg font-semibold ${g === "unknown" ? "col-span-4 text-base" : ""} ${
                  blood === g ? "border-2 border-wine bg-wine-soft text-wine" : "border border-line bg-white text-ink"
                }`}
              >
                {g === "unknown" ? t(lang, "blood.unknown") : g}
              </button>
            ))}
          </div>
          {blood === "unknown" ? <Note>{t(lang, "blood.unknownNote")}</Note> : null}
        </section>
      ) : null}

      {problem ? <Note tone="amber">{problem}</Note> : null}
    </div>
  );
}
