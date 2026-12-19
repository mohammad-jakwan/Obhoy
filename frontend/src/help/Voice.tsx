"use client";
// The mic: a wide wine pill under the text box, with a small "Speaking:
// বাংলা · Change" line for the voice language (handover section 9). Uses the browser's Web Speech API; typing always works.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MicIcon } from "./icons";
import { Note } from "./Shell";
import { t, type Lang } from "./texts";

// The Web Speech API is not in TypeScript's DOM types everywhere.
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Messenger, Facebook, Instagram and other in-app browsers: no voice there. */
function inAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|; wv\)/i.test(navigator.userAgent);
}

const noSubscribe = () => () => {};
/** Each voice language in its own script, as on the "Speaking:" line. */
const NATIVE = { bn: "বাংলা", en: "English" } as const;

type VoiceNote = null | "listening" | "nothing" | "blocked" | "failed" | "none";

/** The longest one press keeps listening, pauses included. */
const MAX_LISTEN_MS = 60_000;

export function Voice({ lang, onText }: { lang: Lang; onText: (text: string) => void }) {
  // The speaking language starts as the screen's language and follows it, until the family changes it here.
  const [voiceLang, setVoiceLang] = useState<Lang>(lang);
  const [screenLang, setScreenLang] = useState<Lang>(lang);
  if (screenLang !== lang) {
    setScreenLang(lang);
    setVoiceLang(lang);
  }
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<VoiceNote>(null);
  const inApp = useSyncExternalStore(noSubscribe, inAppBrowser, () => false);
  const rec = useRef<Recognition | null>(null);
  const heard = useRef(false);
  /** The family wants it to listen: a pause ends the phone's session, and a new one starts at once. */
  const wanted = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(
    () => () => {
      wanted.current = false;
      clearTimers();
      rec.current?.stop();
    },
    [],
  );

  if (inApp) return <Note tone="amber">{t(lang, "voice.inApp")}</Note>;

  const names = { bn: t(lang, "voice.name.bn"), en: t(lang, "voice.name.en") };

  /** One recognition session. Phones end a session at the first pause; while `wanted`, the next one starts. */
  function session(Ctor: RecognitionCtor): boolean {
    const r = new Ctor();
    r.lang = voiceLang === "bn" ? "bn-BD" : "en-US";
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      const text = Array.from(e.results)
        .map((res) => res[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text) {
        heard.current = true;
        onText(text); // added to what is already in the box, so nothing said earlier is lost
      }
    };
    r.onerror = (e) => {
      // A pause with nothing said, or our own stop: keep going (or end) quietly.
      if (e.error === "no-speech" || e.error === "aborted") return;
      wanted.current = false;
      setNote(e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : "failed");
    };
    r.onend = () => {
      if (wanted.current) {
        timers.current.push(
          setTimeout(() => {
            if (wanted.current && !session(Ctor)) finish("failed");
          }, 250),
        );
        return;
      }
      finish(null);
    };
    // Start first; only then change the screen (v2 bug: never do anything that can throw before start()).
    try {
      r.start();
    } catch {
      return false;
    }
    rec.current = r;
    return true;
  }

  /** Listening has ended: by Stop, the 60-second cap, a refusal or a failure. */
  function finish(failure: VoiceNote) {
    wanted.current = false;
    clearTimers();
    setListening(false);
    setNote((n) => failure ?? (n === "listening" ? (heard.current ? null : "nothing") : n));
  }

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setNote("none");
      return;
    }
    heard.current = false;
    wanted.current = true;
    if (!session(Ctor)) {
      wanted.current = false;
      setNote("failed");
      return;
    }
    setListening(true);
    setNote("listening");
    timers.current.push(setTimeout(stop, MAX_LISTEN_MS));
  }

  function stop() {
    rec.current?.stop();
    // Also when between two sessions (no onend will come): finish now; a late onend changes nothing.
    finish(null);
  }

  const other = voiceLang === "bn" ? names.en : names.bn;
  const noteText =
    note === "listening"
      ? t(lang, "voice.listening", { lang: names[voiceLang] })
      : note === "nothing"
        ? t(lang, "voice.nothing", { other })
        : note === "blocked"
          ? t(lang, "voice.blocked")
          : note === "failed"
            ? t(lang, "voice.failed")
            : note === "none"
              ? t(lang, "voice.none")
              : null;

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={listening ? stop : start}
        aria-label={listening ? t(lang, "voice.stop") : t(lang, "voice.start")}
        aria-pressed={listening}
        className={`flex min-h-[64px] w-full items-center gap-3 rounded-full bg-wine py-2 pl-2.5 pr-5 text-left text-white shadow-[0_4px_14px_rgb(140_28_46/0.22)] ${listening ? "wave-on" : ""}`}
      >
        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-white/85 ${listening ? "bg-white/20" : ""}`}>
          <MicIcon />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-lg font-bold leading-tight">{t(lang, listening ? "voice.pill.on" : "voice.pill")}</span>
          <span className="text-sm leading-tight text-white/85">{t(lang, listening ? "voice.pill.onHint" : "voice.pill.hint")}</span>
        </span>
        {/* Sound-wave mark */}
        <span className="flex h-6 items-center gap-[3px]" aria-hidden>
          {[10, 18, 24, 16, 10].map((h, i) => (
            <span key={i} className="wave-bar w-[3px] rounded-full bg-white/90" style={{ height: h }} />
          ))}
        </span>
      </button>
      <p className="flex flex-wrap items-center gap-x-1.5 px-1 text-sm text-ink-2">
        <span>{t(lang, "voice.speaking")}</span>
        <span lang={voiceLang} className="font-bold text-ink">
          {NATIVE[voiceLang]}
        </span>
        <span aria-hidden>·</span>
        <button
          type="button"
          disabled={listening}
          onClick={() => setVoiceLang((v) => (v === "bn" ? "en" : "bn"))}
          aria-label={t(lang, "voice.change", { lang: NATIVE[voiceLang === "bn" ? "en" : "bn"] })}
          className="min-h-11 font-semibold text-wine disabled:opacity-50"
        >
          {t(lang, "voice.changeShort")}
        </button>
      </p>
      {noteText ? (
        <div className="fixed inset-x-4 bottom-24 z-[1001] mx-auto max-w-[448px]">
          <Note tone={note === "listening" ? "grey" : "amber"}>{noteText}</Note>
        </div>
      ) : null}
    </div>
  );
}
