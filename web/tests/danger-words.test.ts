import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DANGER_GROUPS, findDangerWords, hasDangerWords } from '@/lib/danger-words';
import { dangerWordsToWarn, showMild, showOffTopic } from '@/lib/help-notes';
import { rulesClassify, rulesUrgency } from '@/lib/rules-classifier';
import type { Classification } from '@/lib/types';

const groupsOf = (text: string) => findDangerWords(text).map((h) => h.group);

// Each danger in English, Bangla and Banglish, in a short sentence a family might type.
const SENTENCES: [string, 'en' | 'bn' | 'banglish', string][] = [
  ['acid', 'en', 'someone threw acid at my sister'],
  ['acid', 'en', 'acid attack on her face, burning'],
  ['acid', 'en', 'my son drank acid by mistake'],
  ['acid', 'bn', 'মেয়েটার মুখে এসিড ছুঁড়ে মেরেছে'],
  ['acid', 'bn', 'অ্যাসিডে পুড়ে গেছে হাত'],
  ['acid', 'bn', 'বাচ্চা এসিড খেয়ে ফেলেছে'],
  ['acid', 'banglish', 'mukhe acid chure mereche'],
  ['acid', 'banglish', 'acid e pure geche'],
  ['acid', 'banglish', 'baccha acid kheye felse'],
  ['unconscious', 'en', 'my father is unconscious'],
  ['unconscious', 'en', 'she fainted in the kitchen'],
  ['unconscious', 'en', 'he passed out after lunch'],
  ['unconscious', 'bn', 'আমার বাবা অজ্ঞান হয়ে গেছেন'],
  ['unconscious', 'bn', 'মা বেহুঁশ হয়ে পড়ে আছে'],
  ['unconscious', 'bn', 'হঠাৎ জ্ঞান হারিয়ে ফেলেছে'],
  ['unconscious', 'banglish', 'abbu oggan hoye gese'],
  ['unconscious', 'banglish', 'ammu ogyan hoye geche'],
  ['unconscious', 'banglish', 'bhai ogan hoye pore ache'],
  ['unconscious', 'banglish', 'nana behush hoye gese'],
  ['not responding', 'en', 'grandma is not responding to us'],
  ['not responding', 'bn', 'ডাকলে সাড়া দিচ্ছে না'],
  ['not responding', 'banglish', 'dakle sara dicche na'],
  ['not breathing', 'en', 'the baby is not breathing'],
  ['not breathing', 'en', "he can't breathe"],
  ['not breathing', 'bn', 'বাচ্চা শ্বাস নিচ্ছে না'],
  ['not breathing', 'bn', 'নানু শ্বাস নিতে পারছেন না'],
  ['not breathing', 'banglish', 'baccha shash nicche na'],
  ['not breathing', 'banglish', 'abbu shas nite parche na'],
  ['breathing stopped', 'en', 'the baby turned blue while feeding'],
  ['breathing stopped', 'bn', 'চাচার ঠোঁট নীল হয়ে গেছে'],
  ['breathing stopped', 'banglish', 'abbur dom bondho hoye asche'],
  ['numbness', 'en', 'my mother suddenly feels numb on her left side'],
  ['numbness', 'en', "he can't feel his arm"],
  ['numbness', 'bn', 'হাত-পা অবশ লাগছে, কি করা উচিত'],
  ['numbness', 'bn', 'হঠাৎ শরীরের একপাশ অবশ হয়ে গেল'],
  ['numbness', 'banglish', 'hat pa obosh lagche'],
  ['numbness', 'banglish', 'abbur ek pash durbol hoye gese'],
  ['no pulse', 'en', 'there is no pulse'],
  ['no pulse', 'bn', 'নাড়ি পাওয়া যাচ্ছে না'],
  ['no pulse', 'banglish', 'pulse pawa jacche na'],
  ['fits', 'en', 'my son is having a seizure'],
  ['fits', 'en', 'she has fits and is shaking'],
  ['fits', 'en', 'baby is convulsing'],
  ['fits', 'bn', 'বাচ্চার খিঁচুনি হচ্ছে'],
  ['fits', 'bn', 'ছেলের খিচুনি উঠেছে'],
  ['fits', 'banglish', 'baccha r onek jor ar khichuni hocche'],
  ['fits', 'banglish', 'bhaiyer mrigi uthche'],
  ['heavy bleeding', 'en', 'he is bleeding heavily from the head'],
  ['heavy bleeding', 'en', 'lots of blood after the accident'],
  ['heavy bleeding', 'bn', 'মাথা থেকে প্রচুর রক্ত পড়ছে'],
  ['heavy bleeding', 'banglish', 'matha theke onek rokto porche'],
  ['bleeding will not stop', 'en', "the cut won't stop bleeding"],
  ['bleeding will not stop', 'bn', 'হাত কেটে রক্ত বন্ধ হচ্ছে না'],
  ['bleeding will not stop', 'bn', 'রক্ত থামছে না'],
  ['bleeding will not stop', 'banglish', 'rokto thamche na'],
  ['bleeding will not stop', 'banglish', 'rokto bondho hocche na'],
  ['choking', 'en', 'my child is choking on a coin'],
  ['choking', 'bn', 'বাচ্চার গলায় কিছু আটকে গেছে'],
  ['choking', 'banglish', 'golay kichu atke geche'],
  ['drowning', 'en', 'my nephew nearly drowned in the pond'],
  ['drowning', 'bn', 'ছেলে পানিতে ডুবে গিয়েছিল'],
  ['drowning', 'banglish', 'pukure panite dube gesilo'],
];

// Everyday complaints: these must not bring the warning.
const EVERYDAY = [
  'i have a headache',
  'im having a headache',
  'cough and cold',
  'toothache since morning',
  'stomach ache',
  'back pain',
  'small cut on my finger',
  'mild fever since yesterday',
  'আমার মাথা ব্যথা করছে',
  'সর্দি কাশি হয়েছে',
  'দাঁত ব্যথা',
  'পেট ব্যথা করছে',
  'matha betha korche',
  'shordi kashi hoyeche',
  'dat betha',
  'khichuri kheye pet betha', // khichuri (a dish) is not khichuni (fits)
  'hello',
  'order pizza',
];

describe('Danger-word safety net', () => {
  it.each(SENTENCES)('catches %s (%s): %s', (group, _lang, text) => {
    expect(groupsOf(text)).toContain(group);
    expect(hasDangerWords(text)).toBe(true);
  });

  it('covers every danger in all three ways of writing', () => {
    for (const g of DANGER_GROUPS) {
      const langs = new Set(SENTENCES.filter(([id]) => id === g.id).map(([, l]) => l));
      expect([g.id, [...langs].sort()]).toEqual([g.id, ['banglish', 'bn', 'en']]);
    }
  });

  it('catches every listed word on its own', () => {
    const missed = DANGER_GROUPS.flatMap((g) =>
      [...g.en, ...g.bn, ...g.banglish].map((w) => w.replace(/\*$/, '')).filter((w) => !groupsOf(`patient ${w}`).includes(g.id)),
    );
    expect(missed).toEqual([]);
  });

  it.each(EVERYDAY)('stays quiet for an everyday complaint: %s', (text) => {
    expect(findDangerWords(text)).toEqual([]);
  });

  it("stays quiet for every routine or general example in the AI's training data", () => {
    const dir = fileURLToPath(new URL('../../ai/data/examples/', import.meta.url));
    const rows = readdirSync(dir).flatMap((f) =>
      readFileSync(`${dir}${f}`, 'utf8')
        .split('\n')
        .filter((l) => l && !l.startsWith('#'))
        .map((l) => l.split('|')),
    );
    const calm = rows.filter(([, u]) => u === 'R' || u === 'G');
    expect(calm.length).toBeGreaterThan(250);
    expect(calm.filter(([, , text]) => hasDangerWords(text)).map(([, , text]) => text)).toEqual([]);
  });

  it('ignores a plain negation', () => {
    for (const text of ['he is not unconscious', 'no fits so far', 'did not faint, just dizzy', 'অজ্ঞান হয়নি', 'অজ্ঞান না, শুধু মাথা ঘুরছে', 'oggan hoy nai', 'khichuni nai', 'no heavy bleeding']) {
      expect([text, findDangerWords(text)]).toEqual([text, []]);
    }
  });

  it('ignores a "not" after a short verb, in Bangla and Banglish', () => {
    for (const text of [
      'she had a fever, khichuni hocche na',
      'khichuni hocchena',
      'jor ase kintu khichuni hoy nai',
      'বাচ্চার জ্বর, খিঁচুনি হচ্ছে না',
      'খিঁচুনি হয়নি',
      'abbu oggan hoy na, shudhu matha ghure',
      'onek rokto porche na',
      'অজ্ঞান হয়নি, কথা বলছে',
      'golay atke nai',
    ]) {
      expect([text, findDangerWords(text)]).toEqual([text, []]);
    }
  });

  it('turns off numbness and a stopped breath with a plain "not"', () => {
    for (const text of ['hat obosh na', 'hat pa obosh lagche na', 'অবশ লাগছে না', 'not numb, just tingling', 'নাক বাঁকা, কিন্তু শ্বাস বন্ধ হয় না']) {
      expect([text, findDangerWords(text)]).toEqual([text, []]);
    }
  });

  it('does not warn for numb fingers or toes alone', () => {
    for (const text of ['my fingertips go numb when I type', 'হাতের আঙুল অবশ হয়ে যায়', 'paer angul obosh lagche']) {
      expect([text, findDangerWords(text)]).toEqual([text, []]);
    }
    expect(groupsOf('numb fingers, and now my whole left arm is numb')).toContain('numbness');
  });

  it('does not read "অবশ্যই" (of course) as "অবশ" (numb)', () => {
    expect(findDangerWords('অবশ্যই ডাক্তার দেখাবো, অবশ্য এখন ভালো আছি')).toEqual([]);
  });

  it('still warns when the "not" belongs to something else', () => {
    expect(groupsOf('khichuni hocche, kotha bolte parche na')).toContain('fits');
    expect(groupsOf('oggan hoye gese, shash nicche na')).toEqual(['unconscious', 'not breathing']);
    expect(groupsOf('khichuni hocche ar thamche na')).toContain('fits');
    expect(groupsOf('অজ্ঞান হয়ে আছে, সাড়া দিচ্ছে না')).toEqual(['unconscious', 'not responding']);
  });

  it('never drops a word that carries its own "not"', () => {
    expect(groupsOf("No, he's not breathing")).toContain('not breathing');
    expect(groupsOf('no pulse')).toContain('no pulse');
    expect(groupsOf('রক্ত থামছে না')).toContain('bleeding will not stop');
    for (const [text, group] of [
      ['shash nicche na', 'not breathing'],
      ['শ্বাস নিচ্ছে না', 'not breathing'],
      ['he is not breathing', 'not breathing'],
      ['rokto thamche na', 'bleeding will not stop'],
      ['grandpa not responding', 'not responding'],
      ['জ্ঞান নেই', 'unconscious'],
      ['sara dicche na', 'not responding'],
    ]) {
      expect([text, groupsOf(text)]).toEqual([text, [group]]);
    }
  });

  it('does not match "জ্ঞান নেই" inside "অজ্ঞান নেই"', () => {
    expect(findDangerWords('অজ্ঞান নেই')).toEqual([]);
  });

  it('still warns when a negation sits in another clause', () => {
    expect(groupsOf('no, he fainted')).toContain('unconscious');
  });

  it('quotes the words as the family wrote them, one per danger, in order', () => {
    expect(findDangerWords('Oggan hoye gese ar shash nicche na, oggan').map((h) => h.words)).toEqual(['oggan', 'shash nicche na']);
    expect(findDangerWords('baby is Convulsing').map((h) => h.words)).toEqual(['convulsing']);
  });

  it('matches Bangla typed in other Unicode forms', () => {
    // য় typed as য + nukta, and a zero-width joiner, as some keyboards do.
    expect(groupsOf('ফিট হয়ে গেছে')).toContain('fits');
    expect(groupsOf('অজ্‍ঞান')).toContain('unconscious');
  });
});

const ai = (suggested_type: Classification['suggested_type'], urgency: Classification['urgency'], confidence: number, lead: number, urgency_confidence: number): Classification => ({
  suggested_type,
  urgency,
  confidence,
  lead,
  urgency_confidence,
  reasons: [],
  source: 'ai',
  model: 'obhoy-classifier-3',
});

describe('Help page with the safety net', () => {
  const none = { type: null, red: false };

  it('warns when the AI is "Not sure"', () => {
    const notSure = ai('other', 'urgent', 0.4, 0.1, 0.4);
    expect(dangerWordsToWarn({ text: 'abbu oggan', red: false })).toEqual(['oggan']);
    expect(showOffTopic({ text: 'abbu oggan', ai: notSure, ...none })).toBe(false);
    expect(showMild({ text: 'abbu oggan', ai: notSure, ...none })).toBe(false);
  });

  it('warns when the AI is sure it is routine, and hides the pharmacy note', () => {
    const routine = ai('other', 'routine', 0.9, 0.85, 0.9);
    const text = 'she fainted, now headache';
    expect(dangerWordsToWarn({ text, red: false })).toEqual(['fainted']);
    expect(showMild({ text, ai: routine, ...none })).toBe(false);
    expect(showOffTopic({ text, ai: routine, ...none })).toBe(false);
  });

  it('warns when the AI service is off and the keyword rules answer', () => {
    const text = 'rokto thamche na';
    expect(dangerWordsToWarn({ text, red: false })).toEqual(['rokto thamche na']);
    expect(rulesClassify(text).urgency).toBe('emergency');
    expect(rulesUrgency('behush hoye gese')).toBe('emergency');
  });

  it('leaves the red box to say it once the danger answers made the report red', () => {
    expect(dangerWordsToWarn({ text: 'not breathing', red: true })).toEqual([]);
  });

  it('keeps the pharmacy note for an everyday complaint', () => {
    expect(dangerWordsToWarn({ text: 'i have a headache', red: false })).toEqual([]);
    expect(showMild({ text: 'i have a headache', ai: ai('other', 'routine', 0.9, 0.87, 0.87), ...none })).toBe(true);
  });
});

describe('English words written in Bangla letters (what Bangla voice typing gives)', () => {
  it('warns on the danger ones', () => {
    for (const t of ['আব্বু আনকনশাস হয়ে গেছে', 'ব্লিডিং থামছে না', 'ব্লিডিং বন্ধ হচ্ছে না', 'হাত নাম্ব হয়ে গেছে', 'প্রেশার কমে গেছে, অজ্ঞান হয়ে গেছে'])
      expect(hasDangerWords(t), t).toBe(true);
  });
  it('stays quiet on everyday ones', () => {
    for (const t of ['বিপি লো', 'প্রেশার কমে গেছে', 'আমার হেডেক হচ্ছে', 'বেবির হাই ফিভার', 'সুগার লো হয়ে গেছে', 'ব্লিডিং থেমে গেছে', 'আনকনশাস হয়নি', 'আমার ফোন নাম্বার দিন', 'নাম্বারটা কত'])
      expect(hasDangerWords(t), t).toBe(false);
  });
});

describe('acid', () => {
  it('stays quiet on acidity and everyday acid', () => {
    for (const t of ['I have acidity', 'acid reflux after dinner', 'stomach acid is burning my chest', 'took an antacid', 'আমার এসিডিটি হয়েছে', 'এসিডের ওষুধ খেয়েছি', 'অ্যাসিডিটির সমস্যা', 'acidity hocche', 'acid er oshudh khaisi', 'gastric acid'])
      expect(hasDangerWords(t), t).toBe(false);
  });
  it('is turned off by a plain no', () => {
    for (const t of ['no acid burn, only a scratch', 'it was not an acid attack', 'never drank acid'])
      expect(hasDangerWords(t), t).toBe(false);
  });
  it('still warns when the no is inside the verb (when in doubt, it warns)', () => {
    for (const t of ['acid chure mareni', 'এসিড ছুঁড়ে মারেনি']) expect(hasDangerWords(t), t).toBe(true);
  });
});
