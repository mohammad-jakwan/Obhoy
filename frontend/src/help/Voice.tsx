"use client";
// The small mic beside the text box, with the EN / বাং voice switch
// (handover section 9). Uses the browser's Web Speech API; typing always works.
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

type VoiceNote = null | "listening" | "nothing" | "blocked" | "failed" | "none";

export function Voice({ lang, onText }: { lang: Lang; onText: (text: string) => void }) {
  const [voiceLang, setVoiceLang] = useState<Lang>("bn");
  const [listening, setListening] = useState(false);
  const [note, setNote] = useState<VoiceNote>(null);
  const inApp = useSyncExternalStore(noSubscribe, inAppBrowser, () => false);
  const rec = useRef<Recognition | null>(null);
  const heard = useRef(false);

  useEffect(() => () => rec.current?.stop(), []);

  if (inApp) return <Note tone="amber">{t(lang, "voice.inApp")}</Note>;

  const names = { bn: t(lang, "voice.name.bn"), en: t(lang, "voice.name.en") };

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setNote("none");
      return;
    }
    const r = new Ctor();
    r.lang = voiceLang === "bn" ? "bn-BD" : "en-US";
    r.interimResults = false;
    r.continuous = false;
    r.maxAlternatives = 1;
    heard.current = false;
    r.onresult = (e) => {
      const text = Array.from(e.results)
        .map((res) => res[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (text) {
        heard.current = true;
        onText(text);
      }
    };
    r.onerror = (e) => {
      setNote(e.error === "not-allowed" || e.error === "service-not-allowed" ? "blocked" : e.error === "no-speech" ? "nothing" : "failed");
    };
    r.onend = () => {
      setListening(false);
      setNote((n) => (n === "listening" ? (heard.current ? null : "nothing") : n));
    };
    // Start first; only then change the screen (v2 bug: never do anything that can throw before start()).
    try {
      r.start();
    } catch {
      setNote("failed");
      return;
    }
    rec.current = r;
    setListening(true);
    setNote("listening");
  }

  function stop() {
    rec.current?.stop();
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
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={listening ? stop : start}
        aria-label={listening ? t(lang, "voice.stop") : t(lang, "voice.start")}
        aria-pressed={listening}
        className={`flex h-[46px] w-[46px] items-center justify-center rounded-full ${listening ? "animate-pulse bg-wine text-white" : "border border-line bg-white text-wine"}`}
      >
        <MicIcon />
      </button>
      <div className="flex rounded-full border border-line bg-white/80 p-0.5 text-[11px] font-semibold" role="group" aria-label={t(lang, "voice.lang")}>
        {(["en", "bn"] as const).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={voiceLang === l}
            onClick={() => setVoiceLang(l)}
            className={`h-6 rounded-full px-2 ${voiceLang === l ? "bg-wine text-white" : "text-ink-2"}`}
          >
            {l === "en" ? "EN" : "বাং"}
          </button>
        ))}
      </div>
      {noteText ? (
        <div className="fixed inset-x-4 bottom-24 z-[1001] mx-auto max-w-[448px]">
          <Note tone={note === "listening" ? "grey" : "amber"}>{noteText}</Note>
        </div>
      ) : null}
    </div>
  );
}
