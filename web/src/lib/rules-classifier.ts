// Obhoy's keyword rules: the fallback when the AI service is off, slow or
// wrong. Plain and explainable: the words that matched are the reasons.
import { EMERGENCY_TYPES, type EmergencyType, type Urgency } from './catalog';
import { hasDangerWords } from './danger-words';
import type { Classification } from './types';

// Bangla, English and Banglish words and stems for each type.
const KEYWORDS: Record<EmergencyType, string[]> = {
  maternal: [
    'pregnan*', 'deliver*', 'labour', 'labor pain', 'childbirth', 'gave birth', 'after birth', 'miscarr*', 'water broke',
    'contraction*', 'গর্ভ', 'প্রসব', 'ডেলিভারি', 'সন্তান হওয়া', 'বাচ্চা হওয়া', 'বাচ্চা প্রসব', 'প্রসূতি', 'পানি ভেঙ', 'সিজার',
    'pregnent*', 'prosob', 'proshob', 'delivery', 'gorbhoboti*', 'gorvoboti*', 'pani venge', 'pani bhenge', 'baccha hoyar', 'sizar',
  ],
  injury: [
    'accident*', 'crash', 'fell from', 'fell down', 'hit by', 'injur*', 'wound', 'fracture*', 'broken', 'stab', 'cut his', 'cut her',
    'দুর্ঘটনা', 'এক্সিডেন্ট', 'অ্যাক্সিডেন্ট', 'আঘাত', 'পড়ে গেছে', 'পড়ে গিয়ে', 'ভেঙে গেছে', 'কেটে গেছে', 'ধাক্কা', 'ছুরি', 'মাথা ফেটে',
    'akshident*', 'eksident*', 'accidnt', 'pore geche', 'pore giye', 'bhenge geche', 'venge geche', 'kete geche', 'dhakka', 'matha fete',
  ],
  child: [
    'child*', 'baby', 'infant', 'newborn', 'toddler', 'my son', 'my daughter', 'kid', 'month old', 'year old boy', 'year old girl',
    'শিশু', 'বাচ্চা', 'নবজাতক', 'মাসের', 'বছরের ছেলে', 'বছরের মেয়ে', 'খোকা', 'খুকি',
    'baccha', 'bachcha', 'bacha', 'shishu', 'sishu', 'nobojatok', 'masher', 'mash er', 'bochorer chele', 'bochorer meye',
  ],
  heart: [
    'chest pain', 'chest', 'heart', 'chest tight', 'cardiac', 'left arm', 'chest pressure', 'palpitation*',
    'বুকে ব্যথা', 'বুক ব্যথা', 'বুকে চাপ', 'বুক', 'হার্ট', 'হৃদ', 'বুক ধড়ফড়', 'বাম হাত',
    'buke betha', 'buke batha', 'buke byatha', 'buk betha', 'buke chap', 'buke', 'buk', 'hart attack', 'heart attack', 'buk dhorfor',
  ],
  stroke: [
    'stroke', 'face droop', 'drooping*', 'slurred', 'one side', 'paralys*', 'numb', "can't speak", 'cannot speak',
    'স্ট্রোক', 'মুখ বেঁকে', 'মুখ বাঁকা', 'বেঁকে', 'বাঁকা', 'এক পাশ', 'অবশ', 'কথা জড়িয়ে', 'জড়িয়ে', 'কথা বলতে পারছে না', 'প্যারালাইসিস',
    'strok', 'mukh beke', 'mukh banka', 'ek pash', 'ek pashe', 'obosh', 'kotha joriye', 'kotha bolte parche na',
  ],
  burns: [
    'burn*', 'fire', 'scald*', 'boiling', 'acid', 'electric shock', 'flame', 'hot oil', 'hot water',
    'পুড়ে', 'পোড়া', 'আগুন', 'গরম পানি', 'গরম তেল', 'এসিড', 'বিদ্যুৎ', 'ঝলসে',
    'pure geche', 'puri geche', 'pora', 'agun', 'gorom pani', 'gorom tel', 'esid', 'current', 'bidyut', 'jholse',
  ],
  dengue: [
    'dengue', 'platelet*', 'mosquito', 'rash', 'high fever',
    'ডেঙ্গু', 'ডেঙ্গি', 'প্লাটিলেট', 'প্লেটলেট', 'মশা', 'জ্বর',
    'dengu*', 'dengi', 'platilet*', 'mosha', 'jor', 'jwor', 'jvor', 'jor ase',
  ],
  other: [
    'unconscious', 'fainted', 'seizure', 'poison', 'snake', 'drown', 'asthma', "can't breathe", 'not breathing',
    'অজ্ঞান', 'বিষ', 'সাপ', 'ডুবে', 'খিঁচুনি', 'শ্বাসকষ্ট', 'হাঁপানি',
    'ogyan', 'oggan', 'ojnan', 'bish', 'shap', 'sap kamor', 'dube', 'khichuni', 'shashkoshto', 'hapani',
  ],
};

const EMERGENCY_WORDS = [
  'not breathing', 'unconscious', 'heavy bleeding', 'lots of blood', 'not stopping', 'fits', 'seizure', 'fainted', 'severe',
  'অজ্ঞান', 'প্রচুর রক্ত', 'রক্ত থামছে না', 'শ্বাস নিচ্ছে না', 'খিঁচুনি', 'তীব্র',
  'ogyan', 'onek rokto', 'rokto thamche na', 'shash nicche na', 'khichuni', 'tibro',
];
const QUESTION_WORDS = ['how to', 'how do', 'what is', 'what are', 'prevent', 'should i', 'কীভাবে', 'কিভাবে', 'কী করব', 'কেন', 'kivabe', 'ki korbo', 'keno', 'ki khabo'];
const MILD_WORDS = ['mild', 'small', 'slight', 'a little', 'check-up', 'checkup', 'হালকা', 'সামান্য', 'অল্প', 'halka', 'samanno', 'olpo'];

function norm(s: string): string {
  return s.normalize('NFC').toLowerCase();
}

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Bangla words match anywhere (they are stems). Latin-script words match
 * whole words, so "jor" (fever) doesn't match "joruri"; a trailing * marks a
 * stem, so "pregnan*" matches "pregnant".
 */
function matches(text: string, word: string): boolean {
  const w = norm(word);
  if (!/[a-z]/.test(w)) return text.includes(w);
  const stem = w.endsWith('*');
  const core = escape(stem ? w.slice(0, -1) : w);
  return new RegExp(`(?<![a-z])${core}${stem ? '' : '(?![a-z])'}`).test(text);
}

function hits(text: string, words: string[]): string[] {
  return words.filter((w) => matches(text, w)).map((w) => w.replace(/\*$/, ''));
}

// Everyday health words beyond the type keywords above, so a note that says
// "this is for medical emergencies" never shows for a health complaint.
const HEALTH_WORDS = [
  'pain*', 'ache*', 'hurt*', 'sick', 'ill', 'fever*', 'cough*', 'cold', 'flu', 'vomit*', 'bleed*', 'blood', 'breath*', 'dizz*',
  'faint*', 'headache*', 'stomach', 'diarrh*', 'loose motion*', 'swell*', 'swollen', 'itch*', 'sore', 'cut', 'cuts', 'wound*',
  'doctor', 'hospital', 'medicine*', 'tablet*', 'pill*', 'emergency', 'ambulance', 'help', 'collaps*', 'weak*', 'tired', 'nause*',
  'head', 'allerg*', 'infect*', 'pressure', 'sugar', 'diabet*', 'cramp*', 'tooth*', 'throat', 'ear', 'eye*', 'fall', 'fell',
  'patient', 'hurts', 'sprain*', 'bite', 'bitten', 'sting*', 'urine', 'period*', 'pregnant', 'shiver*', 'sweat*', 'jaundice',
  'ব্যথা', 'ব্যাথা', 'কাশি', 'সর্দি', 'ঠান্ডা', 'ঠাণ্ডা', 'বমি', 'রক্ত', 'শ্বাস', 'মাথা', 'পেট', 'অসুস্থ', 'অসুখ', 'ডাক্তার',
  'হাসপাতাল', 'ওষুধ', 'ঔষধ', 'দুর্বল', 'মাথা ঘোর', 'ডায়রিয়া', 'পাতলা পায়খানা', 'ফুলে', 'চুলকা', 'কেটে', 'জরুরি', 'অ্যাম্বুলেন্স',
  'সাহায্য', 'রোগী', 'চোখ', 'কান', 'দাঁত', 'গলা', 'প্রেশার', 'ডায়াবেটিস', 'কামড়', 'জন্ডিস', 'ঘাম', 'কাঁপুনি',
  'betha', 'batha', 'byatha', 'kashi', 'shordi', 'sordi', 'thanda', 'bomi', 'rokto', 'shash', 'shas', 'matha',
  'osustho', 'oshustho', 'osukh', 'oshukh', 'daktar', 'dokter', 'hashpatal', 'haspatal', 'oshudh', 'osud', 'oshud', 'durbol',
  'patla paykhana', 'patla pykhana', 'fule', 'chulka*', 'kete', 'aghat', 'joruri', 'ambulans', 'shahajjo', 'sahajjo', 'rogi',
  'dat', 'daat', 'gola', 'presar', 'kamor', 'ghame', 'kapuni',
];

/** Whether the words sound like a health matter at all: any type keyword, danger word or everyday health word. */
export function soundsMedical(text: string): boolean {
  const t = norm(text);
  return [...Object.values(KEYWORDS).flat(), ...EMERGENCY_WORDS, ...HEALTH_WORDS].some((w) => matches(t, w));
}

export function rulesUrgency(text: string): Urgency {
  const t = norm(text);
  if (hits(t, EMERGENCY_WORDS).length || hasDangerWords(text)) return 'emergency';
  if (hits(t, QUESTION_WORDS).length || t.trim().endsWith('?')) return 'general';
  if (hits(t, MILD_WORDS).length) return 'routine';
  return 'urgent';
}

export function rulesClassify(text: string): Classification {
  const t = norm(text);
  const scored = EMERGENCY_TYPES.map((type) => ({ type, words: hits(t, KEYWORDS[type]) }))
    .map((x) => ({ ...x, n: x.words.length }))
    .sort((a, b) => b.n - a.n);
  const top = scored[0];
  const second = scored[1];
  if (!top || top.n === 0) {
    return { suggested_type: 'other', urgency: rulesUrgency(text), confidence: 0.2, reasons: [], source: 'rules', model: 'obhoy-keyword-rules' };
  }
  const confidence = Math.min(0.85, Math.max(0.3, 0.35 + 0.15 * (top.n - second.n) + 0.05 * top.n));
  return {
    suggested_type: top.type,
    urgency: rulesUrgency(text),
    confidence: Math.round(confidence * 100) / 100,
    // Keep the longest phrases: drop a word already inside a longer matched phrase.
    reasons: top.words.filter((w) => !top.words.some((o) => o !== w && o.includes(w))).slice(0, 4),
    source: 'rules',
    model: 'obhoy-keyword-rules',
  };
}
