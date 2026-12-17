// Voice input for the Help page. The browser's speech recognition hears one
// language at a time and can't tell which one is being spoken, so the family
// picks it with a small EN / বাং switch next to the mic. It starts on Bangla on
// both pages (Bangla recognition also writes common English words such as
// "বিপি" or "প্রেশার"), and the choice is kept for this visit only.

export type VoiceLang = 'bn' | 'en';

export const VOICE_LOCALE: Record<VoiceLang, string> = { bn: 'bn-BD', en: 'en-US' };

const KEY = 'obhoy.voiceLang';

export function isVoiceLang(v: unknown): v is VoiceLang {
  return v === 'bn' || v === 'en';
}

/** The language the mic listens in: the one chosen earlier in this visit, else Bangla. */
export function savedVoiceLang(store: Pick<Storage, 'getItem'> | null | undefined = safeSession()): VoiceLang {
  try {
    const v = store?.getItem(KEY);
    return isVoiceLang(v) ? v : 'bn';
  } catch {
    return 'bn';
  }
}

export function saveVoiceLang(l: VoiceLang, store: Pick<Storage, 'setItem'> | null | undefined = safeSession()): void {
  try {
    store?.setItem(KEY, l);
  } catch {
    // Private mode or storage off: the switch still works for this page.
  }
}

function safeSession(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export interface SpeechRec {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e?: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}
export type SpeechCtor = new () => SpeechRec;

/**
 * Whether this page is inside another app's built-in browser (Messenger,
 * Facebook, Instagram, WhatsApp, an Android WebView). Those often expose
 * speech recognition but never hear anything, so we say to open the page in
 * Chrome or type instead.
 */
export function isInAppBrowser(ua: string): boolean {
  return /\bFBAN\b|\bFBAV\b|FB_IAB|Messenger|Instagram|WhatsApp|Line\/|; wv\)/i.test(ua);
}

/** What one turn of the mic ended with. */
export type VoiceEnd = 'heard' | 'nothing' | 'blocked' | 'nolang' | 'failed';

/** How long one turn may run before we stop it ourselves (some phones never end it). */
export const VOICE_LIMIT_MS = 15000;

/** Map the browser's error code to what we tell the family. */
export function voiceEndFor(code: string | undefined): VoiceEnd {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
    case 'audio-capture':
      return 'blocked';
    case 'language-not-supported':
      return 'nolang';
    case 'no-speech':
    case 'aborted':
    case undefined:
    case '':
      return 'nothing';
    default:
      return 'failed'; // "network" (Brave, offline), "bad-grammar" and the rest
  }
}

/**
 * Listen once in the chosen language. `onText` gets what was heard; `onEnd`
 * says how it ended, exactly once, so the page can say "Nothing heard, try the
 * other language", "Allow the microphone" or "Please type instead".
 * Handles the browser quirks we know of: start() throwing (Safari when the mic
 * is busy), onend never firing (some Android phones), and the same final
 * result arriving twice (older Chrome on Android).
 */
export function listenOnce(
  Ctor: SpeechCtor,
  lang: VoiceLang,
  onText: (said: string) => void,
  onEnd: (how: VoiceEnd) => void,
  // Wrapped, not passed bare: browsers throw "Illegal invocation" when setTimeout
  // is called as a method of another object (timers.set(...)), Node doesn't.
  timers: { set: typeof setTimeout; clear: typeof clearTimeout } = {
    set: ((fn: () => void, ms: number) => setTimeout(fn, ms)) as typeof setTimeout,
    clear: ((id: ReturnType<typeof setTimeout>) => clearTimeout(id)) as typeof clearTimeout,
  },
): SpeechRec | null {
  let rec: SpeechRec;
  try {
    rec = new Ctor();
  } catch {
    onEnd('failed');
    return null;
  }
  rec.lang = VOICE_LOCALE[lang];
  rec.interimResults = false;
  rec.continuous = false;
  let said = '';
  let how: VoiceEnd | null = null;
  let done = false;
  const finish = (end: VoiceEnd) => {
    if (done) return;
    done = true;
    timers.clear(limit);
    onEnd(end);
  };
  rec.onresult = (e) => {
    const now = Array.from(e.results)
      .map((r) => r[0]?.transcript ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (now && now !== said) {
      said = now;
      onText(now);
    }
  };
  rec.onerror = (e) => {
    how = voiceEndFor(e?.error);
  };
  rec.onend = () => finish(said ? 'heard' : (how ?? 'nothing'));
  const limit = timers.set(() => {
    try {
      rec.stop();
    } catch {
      // already stopped
    }
    finish(said ? 'heard' : 'nothing');
  }, VOICE_LIMIT_MS);
  try {
    rec.start();
  } catch {
    finish('failed');
    return null;
  }
  return rec;
}
