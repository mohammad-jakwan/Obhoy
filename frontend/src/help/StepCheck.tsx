"use client";
// Screen 2: what we think (type, urgency colour, one-line why), one
// right-now question when the words hold a danger word, the type's danger
// questions on the same screen, and the blood chips only after a bleeding yes
// (or a bleeding danger word).
import type { Assessment, Level } from "./api";
import { TYPE_ICON } from "./icons";
import { Note, ProblemNote } from "./Shell";
import { DANGER, NOW_QUESTION, NOW_QUESTION_ANY, TYPE_NAME, pick, t, type Lang, type TextKey } from "./texts";

/** Same order as the Triage desk: A+ B+ O+ AB+ / A- B- O- AB-. */
const BLOOD_CHIPS = ["A+", "B+", "O+", "AB+", "A-", "B-", "O-", "AB-"];
const TIME_CRITICAL = new Set(["heart", "stroke", "snakebite", "poisoning", "breathing"]);

const LEVEL_STYLE: Record<Level, string> = {
  red: "bg-danger text-white",
  amber: "bg-amber-soft text-amber border border-amber/40",
  // Green for a calm case, matching the screen's colour once the answers and the AI agree.
  green: "bg-ok-soft text-ok border border-ok/30",
};

const READERS = new Set(["openrouter", "gemini", "groq", "cerebras", "obhoy-ai"]);
const AGREES: Record<Level, readonly string[]> = { red: ["emergency"], amber: ["urgent"], green: ["routine", "general"] };

/**
 * The colour the whole screen takes, or null for neutral: only once the
 * answers are in (or it is already red) and they agree with the AI's reading.
 * A tile with no words has no AI reading, so the answers alone decide. Words
 * the AI couldn't read (failed, skipped or still reading) stay neutral.
 */
export function caseTone(a: Assessment): Level | null {
  if (!a.red && a.unanswered.length) return null;
  if (!a.ai) return a.aiPending || a.aiLimited ? null : a.level;
  if (!READERS.has(a.ai.source) || a.aiPending) return null;
  const u = a.wordsDenied ? a.ai.modelUrgency : a.ai.urgency;
  return AGREES[a.level].includes(u) ? a.level : null;
}

/** The name on the card: the AI's short name for it ("Headache") when it read the words, else the type. */
function label(lang: Lang, a: Assessment): string {
  if (a.typeSource !== "tile" && a.ai?.label) return a.ai.label[lang];
  return pick(lang, TYPE_NAME[a.type]);
}

/** What the family's answers (and words) say. */
function answersText(lang: Lang, a: Assessment): string {
  if (a.dangerWords.length && !a.wordsDenied && !a.yes.length) return t(lang, "check.answers.words");
  if (a.yes.length === 1) return t(lang, "check.answers.yes1");
  if (a.yes.length > 1) return t(lang, "check.answers.yesN", { n: a.yes.length });
  if (a.unanswered.length) return t(lang, "check.answers.open");
  return t(lang, "check.answers.none");
}
const answersTone = (a: Assessment) =>
  a.yes.length || (a.dangerWords.length && !a.wordsDenied) ? "text-danger" : a.unanswered.length ? "text-ink-2" : "text-ink";

const URGENCY_LEVEL = { emergency: 2, urgent: 1, routine: 0, general: 0 } as const;
const LEVEL_RANK: Record<Level, number> = { red: 2, amber: 1, green: 0 };

/**
 * The AI's guess to show, or null. Never one that plays the case down next to
 * a higher level (no "can wait for a clinic" beside "life may be at risk"):
 * the answers and danger words decide, so a milder guess is left out.
 */
function guess(a: Assessment): keyof typeof URGENCY_LEVEL | "unsure" | null {
  if (!a.ai || a.ai.source === "none" || a.aiPending) return null;
  // After a "No" to the right-now question, the danger words no longer raise it: the model's own reading.
  const u = a.wordsDenied ? a.ai.modelUrgency : a.ai.urgency;
  if (u === "unsure") return a.level === "red" ? null : "unsure";
  return URGENCY_LEVEL[u] >= LEVEL_RANK[a.level] ? u : null;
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
      <section className="glass flex flex-col gap-3 p-4" aria-live="polite">
        <p className="text-sm text-ink-2">{t(lang, "check.title")}</p>
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-line bg-white text-wine">{TYPE_ICON[a.type]}</span>
          <div className="min-w-0 flex-1">
            <p className="text-xl font-bold leading-tight">{label(lang, a)}</p>
            {a.typeSource !== "default" ? <p className="text-sm text-ink-2">{t(lang, a.typeSource === "tile" ? "check.from.tile" : "check.from.words")}</p> : null}
          </div>
          <button type="button" onClick={onChangeType} className="h-11 shrink-0 rounded-full border-2 border-wine bg-white/70 px-4 font-semibold text-wine">
            {t(lang, "check.change")}
          </button>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-y border-line py-3 text-[15px]">
          <dt className="text-ink-2">{t(lang, "check.answers")}</dt>
          <dd className={`font-semibold ${answersTone(a)}`}>{answersText(lang, a)}</dd>
          {guess(a) ? (
            <>
              <dt className="text-ink-2">{t(lang, "check.guess")}</dt>
              <dd>
                <span className="block font-semibold text-ink">{t(lang, `guess.${guess(a)}` as TextKey)}</span>
                {a.ai?.why ? <span className="block text-ink-2">{a.ai.why[lang]}</span> : null}
              </dd>
            </>
          ) : null}
        </dl>
        {/* Until the danger questions are answered, no colour: a neutral ask instead (red still shows at once). */}
        {!a.red && a.unanswered.length ? (
          <p className="self-start rounded-full border border-line px-3 py-1 text-sm font-semibold text-ink-2">{t(lang, "level.open")}</p>
        ) : (
          <p className={`self-start rounded-full px-3 py-1 text-sm font-semibold ${LEVEL_STYLE[a.level]}`}>{t(lang, `level.${a.level}` as TextKey)}</p>
        )}
        {!a.red && !a.unanswered.length && TIME_CRITICAL.has(a.type) ? <p className="text-sm text-ink">{t(lang, "check.why.timeCritical")}</p> : null}
        {a.typeSource === "default" ? <p className="text-xs text-ink-2">{t(lang, "check.why.default")}</p> : null}
        {a.aiPending ? <p className="text-sm text-ink-2">{t(lang, "check.ai.pending")}</p> : null}
        {a.aiLimited ? <p className="text-sm text-ink-2">{t(lang, "check.ai.limited")}</p> : null}
        {a.ai?.source === "none" ? <p className="text-sm text-ink-2">{t(lang, "check.ai.none")}</p> : null}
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

      {/* Danger signs: one small line at the bottom (the 999 button is always in the bar). */}
      {a.red ? <p className="px-1 text-sm font-semibold text-danger">{t(lang, "red.note")}</p> : null}

      {problem ? <ProblemNote>{problem}</ProblemNote> : null}
    </div>
  );
}
