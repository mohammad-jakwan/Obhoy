import { describe, expect, it } from 'vitest';
import { isInAppBrowser, listenOnce, savedVoiceLang, saveVoiceLang, VOICE_LIMIT_MS, voiceEndFor, type SpeechRec, type VoiceEnd } from '@/lib/voice';
import en from '../messages/en.json';
import bn from '../messages/bn.json';

// A stand-in for the browser's speech recognition that the test drives by hand.
class FakeRec implements SpeechRec {
  static last: FakeRec | null = null;
  static failStart = false;
  lang = '';
  interimResults = true;
  continuous = true;
  started = false;
  stopped = false;
  onresult: SpeechRec['onresult'] = null;
  onend: SpeechRec['onend'] = null;
  onerror: SpeechRec['onerror'] = null;
  constructor() {
    FakeRec.last = this;
  }
  start() {
    if (FakeRec.failStart) throw new Error('InvalidStateError');
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
  say(...parts: string[]) {
    this.onresult?.({ results: parts.map((p) => [{ transcript: p }]) });
  }
}

function fakeTimers() {
  let fn: (() => void) | null = null;
  return {
    set: ((f: () => void) => {
      fn = f;
      return 1;
    }) as unknown as typeof setTimeout,
    clear: (() => {
      fn = null;
    }) as unknown as typeof clearTimeout,
    fire: () => fn?.(),
  };
}

function run(lang: 'bn' | 'en') {
  const heard: string[] = [];
  const ends: VoiceEnd[] = [];
  const timers = fakeTimers();
  const rec = listenOnce(FakeRec, lang, (s) => heard.push(s), (e) => ends.push(e), timers);
  return { rec: FakeRec.last!, returned: rec, heard, ends, timers };
}

describe('voice input', () => {
  it('listens in Bangla or English as picked, one final result at a time', () => {
    const b = run('bn');
    expect(b.rec.lang).toBe('bn-BD');
    expect(b.rec.interimResults).toBe(false);
    expect(b.rec.continuous).toBe(false);
    expect(b.rec.started).toBe(true);
    expect(run('en').rec.lang).toBe('en-US');
  });

  it('passes on what was heard, once, and ends as heard', () => {
    const r = run('bn');
    r.rec.say('আব্বু  অজ্ঞান', ' হয়ে গেছে');
    r.rec.say('আব্বু  অজ্ঞান', ' হয়ে গেছে'); // older Android Chrome repeats the final result
    r.rec.onend?.();
    r.rec.onend?.();
    expect(r.heard).toEqual(['আব্বু অজ্ঞান হয়ে গেছে']);
    expect(r.ends).toEqual(['heard']);
  });

  it('says nothing was heard when the browser hears nothing', () => {
    const r = run('en');
    r.rec.onerror?.({ error: 'no-speech' });
    r.rec.onend?.();
    expect(r.ends).toEqual(['nothing']);
    const q = run('en');
    q.rec.say('   ');
    q.rec.onend?.();
    expect(q.ends).toEqual(['nothing']);
  });

  it('tells a blocked mic, an unsupported language and other failures apart', () => {
    expect(voiceEndFor('not-allowed')).toBe('blocked');
    expect(voiceEndFor('service-not-allowed')).toBe('blocked');
    expect(voiceEndFor('audio-capture')).toBe('blocked');
    expect(voiceEndFor('language-not-supported')).toBe('nolang');
    expect(voiceEndFor('network')).toBe('failed');
    expect(voiceEndFor('aborted')).toBe('nothing');
    const r = run('bn');
    r.rec.onerror?.({ error: 'language-not-supported' });
    r.rec.onend?.();
    expect(r.ends).toEqual(['nolang']);
  });

  it('ends cleanly when start() throws (Safari with the mic busy)', () => {
    FakeRec.failStart = true;
    try {
      const r = run('bn');
      expect(r.returned).toBeNull();
      expect(r.ends).toEqual(['failed']);
    } finally {
      FakeRec.failStart = false;
    }
  });

  it('stops itself if the phone never ends the turn', () => {
    const r = run('bn');
    r.rec.say('বুকে ব্যথা');
    r.timers.fire();
    expect(r.rec.stopped).toBe(true);
    expect(r.ends).toEqual(['heard']);
    r.rec.onend?.();
    expect(r.ends).toEqual(['heard']);
    expect(VOICE_LIMIT_MS).toBeGreaterThanOrEqual(10000);
  });

  it('starts on Bangla on both pages and keeps the choice for this visit', () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    expect(savedVoiceLang(store)).toBe('bn');
    saveVoiceLang('en', store);
    expect(savedVoiceLang(store)).toBe('en');
    box.set('obhoy.voiceLang', 'fr');
    expect(savedVoiceLang(store)).toBe('bn');
    expect(savedVoiceLang(null)).toBe('bn');
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(savedVoiceLang(broken)).toBe('bn');
    expect(() => saveVoiceLang('en', broken)).not.toThrow();
  });

  it('has every voice message in both languages', () => {
    const keys = ['help.voice.lang', 'help.voice.name.bn', 'help.voice.name.en', 'help.voice.nothing', 'help.voice.blocked', 'help.voice.nolang', 'help.voice.failed', 'help.voice.none'];
    for (const k of keys) {
      expect((en as Record<string, string>)[k], k).toBeTruthy();
      expect((bn as Record<string, string>)[k], k).toBeTruthy();
    }
    expect((en as Record<string, string>)['help.voice.none']).toMatch(/type/i);
  });
});

describe('voice on real phones', () => {
  it('calls the timer the way browsers allow (no "Illegal invocation")', () => {
    // Browsers throw when setTimeout runs as a method of another object; Node doesn't, so act like a browser here.
    const realSet = globalThis.setTimeout;
    const realClear = globalThis.clearTimeout;
    function strict(this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      return 7 as unknown as ReturnType<typeof setTimeout>;
    }
    globalThis.setTimeout = strict as unknown as typeof setTimeout;
    globalThis.clearTimeout = strict as unknown as typeof clearTimeout;
    try {
      const ends: VoiceEnd[] = [];
      const rec = listenOnce(FakeRec, 'bn', () => {}, (e) => ends.push(e));
      expect(rec).not.toBeNull();
      expect(FakeRec.last!.started).toBe(true);
      FakeRec.last!.onend?.();
      expect(ends).toEqual(['nothing']);
    } finally {
      globalThis.setTimeout = realSet;
      globalThis.clearTimeout = realClear;
    }
  });

  it('spots in-app browsers, where the mic never hears', () => {
    const chromeAndroid = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
    const messenger = 'Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/470.0.0.0;]';
    const facebookIos = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]';
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
    const webview = 'Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36';
    expect(isInAppBrowser(chromeAndroid)).toBe(false);
    expect(isInAppBrowser(safari)).toBe(false);
    expect(isInAppBrowser(messenger)).toBe(true);
    expect(isInAppBrowser(facebookIos)).toBe(true);
    expect(isInAppBrowser(webview)).toBe(true);
  });

  it('has the listening and in-app messages in both languages', () => {
    for (const k of ['help.voice.listening', 'help.voice.inApp']) {
      expect((en as Record<string, string>)[k], k).toBeTruthy();
      expect((bn as Record<string, string>)[k], k).toBeTruthy();
    }
  });
});
