// The danger-word safety net, on the server. A short, fixed list of words
// that mean a life may be at risk right now (unconscious, not breathing, no
// pulse, fits, heavy bleeding, sudden numbness, choking, drowning, acid thrown
// or swallowed, snakebite, an overdose) in English, Bangla and Banglish. Word list and negation rules
// ported from v2 (web/src/lib/danger-words.ts); the Bangla and Banglish
// spellings still await a native speaker's and the team's doctors' check.
//
// A match in the family's own words makes the case red (call 999), whatever
// the AI says, and a red case is never refused by the case limit. It is a
// fixed rule a person can read, not the AI: the AI never decides red alone.
//
// Matching:
// - Latin-script words match whole words; a trailing * marks a stem
//   ("convuls*" matches "convulsing").
// - Bangla words match at the start of a word and may carry endings
//   ("অজ্ঞান" matches "অজ্ঞানের"), but not inside another word ("জ্ঞান নেই"
//   is not found in "অজ্ঞান নেই") and not before a joined letter ("অবশ",
//   numb, is not found in "অবশ্যই").
// - A plain negation turns a word off: "not unconscious", "no fits",
//   "অজ্ঞান হয়নি", "oggan hoy nai", "kamray ni". Phrases that carry their own "not"
//   ("not breathing", "রক্ত থামছে না") are never turned off. When in doubt, it warns.
// - Something that came and went is not a danger now: for a passing state
//   (fainting, fits, numbness, a stroke sign, chest pain), a word in the past
//   ("kal oggan hoyechilo", "fainted yesterday") followed by "now fine"
//   ("ekhon thik", "এখন ভালো") turns it off. A bite, a poison, a burn or
//   bleeding never turns off this way: their harm can come later.
// - Chest pain counts only together with sweating ("buke betha, ghamche").
// - Whole phrases only: "sap" or "betha" alone never match.
//
// A match here is red unless the family answers "No" to the one right-now
// question Help asks next ("Is the patient unconscious right now?").

export interface DangerGroup {
  /** Short English name, used in tests, logs and the case's timeline. */
  id: string;
  /** Whether a plain "not" / "no" / "না" next to the word turns it off. */
  negatable: boolean;
  en: string[];
  bn: string[];
  /** Bangla typed in Latin letters, with common spellings. */
  banglish: string[];
  /** Words that, in the same clause, turn it off (numb fingers alone aren't a stroke sign). */
  unlessWith?: string[];
  /** Counts like a "yes" to a bleeding question: ask the blood group, need a blood bank. */
  bleeding?: boolean;
  /** Counts only when one of these is also in the text, not negated (chest pain with sweating). */
  alsoNeeds?: string[];
  /** A passing state: "yesterday ... now fine" turns it off (see the header). */
  passing?: boolean;
}

export const DANGER_GROUPS: DangerGroup[] = [
  {
    id: "unconscious",
    passing: true,
    negatable: true,
    en: ["unconscious", "unconcious", "unconsious", "passed out", "blacked out", "knocked out", "fainted", "fainting", "collapsed", "unresponsive", "lost consciousness", "senseless"],
    bn: ["অজ্ঞান", "বেহুঁশ", "বেহুশ", "জ্ঞান হার", "জ্ঞান নেই", "জ্ঞান নাই", "জ্ঞান ফিরছে না", "মূর্ছা", "সেন্সলেস", "আনকনশাস", "আনকনসাস", "আনকনশিয়াস"],
    banglish: ["oggan", "ogan", "ogyan", "oggyan", "oggaan", "ogyaan", "ojnan", "ognan", "behush", "behosh", "behus", "gyan nai", "gyan nei", "gyan hara*", "gyan hariye*", "sensless"],
  },
  {
    id: "not responding",
    passing: true,
    negatable: false,
    en: ["not responding", "not waking", "hard to wake", "won't wake", "wont wake", "can't wake", "cant wake", "cannot wake", "no response", "doesn't respond", "does not respond"],
    bn: ["সাড়া দিচ্ছে না", "সাড়া দিচ্ছেন না", "সাড়া দেয় না", "সাড়া দেন না", "সাড়া নেই", "সাড়া নাই", "জাগছে না"],
    banglish: ["sara dicche na", "sara dicchena", "sara dichche na", "sara dey na", "sara dicchen na", "sara dichchen na", "sara nai", "sara nei", "shara dicche na", "shara nai", "jagche na", "jaagche na"],
  },
  {
    id: "not breathing",
    passing: true,
    negatable: false,
    en: ["not breathing", "isn't breathing", "can't breathe", "cant breathe", "cannot breathe", "can not breathe", "unable to breathe", "struggling to breathe", "no breathing"],
    bn: ["শ্বাস নিচ্ছে না", "শ্বাস নিচ্ছেন না", "শ্বাস নিতে পারছে না", "শ্বাস নিতে পারছেন না", "নিঃশ্বাস নিচ্ছে না", "নিশ্বাস নিচ্ছে না", "নিঃশ্বাস নিতে পারছে না", "নিশ্বাস নিতে পারছে না", "দম নিতে পারছে না", "শ্বাস নেই", "নিঃশ্বাস নেই"],
    banglish: ["shash nicche na", "shash nicchen na", "shas nicchen na", "shas nicche na", "sash nicche na", "shash niche na", "shwash nicche na", "shash nite parche na", "shas nite parche na", "shash nite parchen na", "shas nite parchen na", "shash nite pare na", "nishash nicche na", "nisshash nicche na", "dom nite parche na", "shash nai", "shas nai"],
  },
  {
    id: "breathing stopped",
    passing: true,
    negatable: true,
    en: ["stopped breathing", "gasping", "turning blue", "lips are blue", "blue lips", "lips blue", "turned blue"],
    bn: ["শ্বাস বন্ধ", "নিঃশ্বাস বন্ধ", "নিশ্বাস বন্ধ", "দম বন্ধ", "নীল হয়ে", "ঠোঁট নীল", "হাঁসফাঁস"],
    banglish: ["shash bondho", "shas bondho", "dom bondho", "nil hoye", "thot nil", "hashfash", "hasfas"],
  },
  {
    id: "no pulse",
    passing: true,
    negatable: false,
    en: ["no pulse", "no heartbeat", "heart stopped", "heart has stopped", "cardiac arrest", "weak pulse"],
    bn: ["পালস নেই", "পালস নাই", "পালস পাওয়া যাচ্ছে না", "নাড়ি নেই", "নাড়ি পাওয়া যাচ্ছে না", "হার্ট বন্ধ", "হৃদস্পন্দন নেই", "পালস দুর্বল", "নাড়ি দুর্বল"],
    banglish: ["pulse nai", "pulse nei", "pals nai", "pulse pawa jacche na", "pulse paowa jacche na", "heart bondho", "nari pawa jacche na", "pulse durbol"],
  },
  {
    id: "fits",
    passing: true,
    negatable: true,
    en: ["seizure*", "fits", "fitting", "having a fit", "had a fit", "convuls*", "epilep*", "jerking"],
    bn: ["খিঁচুনি", "খিচুনি", "খিঁচুনী", "খিচুনী", "খিঁচ ধর", "খিচ ধর", "মৃগী", "ফিট হয়ে"],
    banglish: ["khichuni", "khicuni", "khichni", "khisuni", "kichuni", "khichunee", "khich dhor*", "mrigi", "mrighi", "fit hoye", "fit hoise"],
  },
  {
    id: "heavy bleeding",
    bleeding: true,
    negatable: true,
    en: ["heavy bleeding", "bleeding heavily", "bleeding a lot", "bleeding badly", "bleeding profusely", "lots of blood", "a lot of blood", "so much blood", "too much blood", "blood everywhere", "losing blood", "losing a lot of blood", "spurting", "vomiting blood"],
    // "ফিনকি দিয়ে" (spurting) alone: "ফিনকি দিয়ে তাজা রক্ত পড়ছে" put a word before রক্ত.
    // "ফিনকি দিয়া" is the spoken form.
    bn: ["প্রচুর রক্ত", "অনেক রক্ত", "খুব রক্ত", "রক্তে ভেসে", "ফিনকি দিয়ে", "ফিনকি দিয়া", "রক্ত বমি"],
    banglish: ["onek rokto", "prochur rokto", "khub rokto", "onek rakto", "rokto onek", "onek blood", "fhinki diye", "finki diye", "rokto bomi"],
  },
  {
    id: "bleeding will not stop",
    bleeding: true,
    negatable: false,
    en: ["won't stop bleeding", "wont stop bleeding", "bleeding won't stop", "bleeding wont stop", "bleeding not stopping", "bleeding is not stopping", "bleeding will not stop", "bleeding doesn't stop", "bleeding does not stop"],
    bn: ["রক্ত থামছে না", "রক্ত বন্ধ হচ্ছে না", "রক্ত পড়া বন্ধ হচ্ছে না", "রক্ত পড়া থামছে না", "রক্ত বন্ধ হয় না", "রক্তপাত থামছে না", "রক্তপাত বন্ধ হচ্ছে না", "ব্লিডিং থামছে না", "ব্লিডিং বন্ধ হচ্ছে না", "ব্লিডিং থামে না"],
    banglish: ["rokto thamche na", "rokto thamchena", "rokto bondho hocche na", "rokto bondho hochche na", "rokto bondho hoy na", "rokto pora bondho hocche na", "rokto thamtese na", "rokto thamtesena", "blood bondho hocche na", "blood thamche na", "bleeding thamche na", "bleeding bondho hocche na"],
  },
  {
    id: "numbness",
    passing: true,
    negatable: true,
    en: ["numb", "numbness", "can't feel my", "can't feel his", "can't feel her", "cant feel", "cannot feel", "no feeling in", "one side weak", "weak on one side", "weakness on one side", "one side of the body"],
    bn: ["অবশ", "নাম্ব হয়ে", "নাম্ব হচ্ছে", "নাম্ব লাগ", "অনুভূতি পাচ্ছি না", "অনুভূতি পাচ্ছে না", "অনুভূতি নেই", "এক পাশ দুর্বল", "একপাশ দুর্বল", "এক পাশে দুর্বল"],
    banglish: ["obosh", "obos", "abosh", "onuvuti pacchi na", "onubhuti pacchi na", "onuvuti nai", "onubhuti nai", "ek pash durbol", "ekpash durbol", "ek pashe durbol"],
    unlessWith: ["finger", "fingers", "fingertip", "fingertips", "toe", "toes", "আঙুল", "আঙ্গুল", "angul", "aangul"],
  },
  {
    id: "choking",
    passing: true,
    negatable: true,
    en: ["choking", "choked", "stuck in throat", "stuck in his throat", "stuck in her throat", "stuck in the throat", "stuck in my throat"],
    bn: ["গলায় আটকে", "গলায় কিছু আটকে", "শ্বাসনালীতে আটকে"],
    banglish: ["golay atke", "golai atke", "galay atke", "golay kichu atke"],
  },
  {
    // Acid thrown at someone or swallowed. Never "acid" alone: acidity, acid reflux
    // and এসিডিটি are everyday complaints, so only acid with a throw, burn or drink word.
    id: "acid",
    negatable: true,
    en: ["acid attack*", "threw acid", "thrown acid", "throwing acid", "acid thrown", "acid was thrown", "acid splash*", "splashed with acid", "acid burn*", "burned by acid", "burnt by acid", "burned with acid", "burnt with acid", "acid in the eye*", "acid in his eye*", "acid in her eye*", "acid in my eye*", "acid in the face", "acid on the face", "acid on his face", "acid on her face", "acid on my face", "drank acid", "drunk acid", "swallowed acid"],
    bn: ["এসিড মের", "এসিড ছুড়", "এসিড ছুঁড়", "এসিড ছোড়", "এসিড ছোঁড়", "এসিড নিক্ষেপ", "এসিড সন্ত্রাস", "এসিড হামলা", "এসিডে পুড়", "এসিডে ঝলস", "এসিডে দগ্ধ", "এসিড দগ্ধ", "এসিড খেয়", "এসিড খাইছে", "এসিড খেয়েছে", "অ্যাসিড মের", "অ্যাসিড ছুড়", "অ্যাসিড ছুঁড়", "অ্যাসিড ছোড়", "অ্যাসিড ছোঁড়", "অ্যাসিড নিক্ষেপ", "অ্যাসিড সন্ত্রাস", "অ্যাসিড হামলা", "অ্যাসিডে পুড়", "অ্যাসিডে ঝলস", "অ্যাসিডে দগ্ধ", "অ্যাসিড দগ্ধ", "অ্যাসিড খেয়"],
    banglish: ["acid mer*", "acid chur*", "acid chhur*", "acid chor*", "acid chhor*", "acid nikkhep*", "acid sontras", "acid shontrash", "acid hamla", "acide pur*", "acid e pur*", "acid diye pur*", "acide jhols*", "acid e jhols*", "acid dogdho", "acide dogdho", "acid khey*", "acid khay*", "acid khaise", "acid khaiche", "esid mer*", "esid chur*", "esid khey*", "asid mer*", "asid chur*"],
  },
  {
    id: "drowning",
    negatable: true,
    en: ["drown*", "pulled from water", "pulled out of the water"],
    bn: ["পানিতে ডুব", "পানিতে পড়ে ডুব"],
    banglish: ["panite dube", "pani te dube", "panite dub*", "dube gese", "dube geche"],
  },
  {
    // Antivenom is needed fast: always red, even when the AI reads it as minor.
    id: "snakebite",
    negatable: true,
    en: ["snake bite", "snakebite", "snake bit*", "bitten by a snake", "bit by a snake"],
    bn: ["সাপে কামড়েছে", "সাপে কামড়", "সাপ কামড়", "সাপের কামড়", "সাপে কেটেছে", "সাপে কাট"],
    banglish: ["sap kamorese", "sap kamor*", "sape kamor*", "sap kamr*", "sape kamr*", "shap kamor*", "shape kamor*", "shap kamr*", "shape kamr*", "saper kamor", "sape kat*", "shape kat*"],
  },
  {
    id: "overdose",
    negatable: true,
    en: ["overdose*", "over dose", "sleeping pills", "sleeping pill", "sleeping tablets", "too many pills", "too many tablets"],
    bn: ["ঘুমের ওষুধ", "ঘুমের ঔষধ", "অনেক ওষুধ খেয়ে", "অনেকগুলো ওষুধ খেয়ে", "ওভারডোজ"],
    banglish: [
      "ghumer oshud kheyeche", "ghumer oshud khey*", "ghumer oshudh khey*", "ghumer osud khey*", "ghumer oushod khey*", "ghumer oshud khaise",
      "ghumer oshud khaiche", "ghumer bori khey*", "onek oshudh kheyeche", "onek oshudh khey*", "onek oshud khey*", "onek osudh khey*",
      "onek oshudh khaise", "onek oshud khaise", "onekgula oshud khey*", "onekgula oshudh khey*",
    ],
  },
  {
    // Pesticide, poison or a swallowed chemical. Never "বিষ" alone: বিষণ্ণ (sad) and বিষয় (topic) start with it.
    id: "poisoning",
    negatable: true,
    en: ["drank poison", "swallowed poison", "took poison", "ate poison", "drank pesticide", "swallowed pesticide", "drank insecticide", "swallowed insecticide"],
    bn: ["বিষ খেয়ে", "বিষ খাইছে", "বিষ খেয়েছে", "বিষ পান", "কীটনাশক", "কিটনাশক"],
    banglish: ["bish kheyeche", "bish khey*", "bish khaise", "bish khaiche", "bish kheyese", "kitnashok", "kitnasok", "keetnashok", "kitnashak", "kitnashok khey*"],
  },
  {
    // BE-FAST signs in the family's words: the face, one side, speech.
    id: "stroke",
    passing: true,
    negatable: true,
    en: ["face drooping", "face is drooping", "face droop*", "slurred speech", "speech is slurred", "slurring", "one side paralysed", "one side paralyzed"],
    bn: ["মুখ বেঁকে", "মুখ বেকে", "মুখ বাঁকা", "মুখ বাকা", "হাত পা অবশ", "হাত-পা অবশ", "এক পাশ অবশ", "একপাশ অবশ", "কথা জড়িয়ে", "কথা জড়ানো"],
    banglish: [
      "mukh beka", "mukh beke", "mukh beke gese", "mukh beke geche", "mukh bekay gese", "mukh baka", "ek pash obosh", "ekpash obosh", "ek pash obos",
      "hat pa obosh", "haat pa obosh", "kotha joraye jacche", "kotha joraye jachche", "kotha jorie jacche", "kotha joraye jay", "kotha joraye", "kotha jorai",
    ],
  },
  {
    // Chest pain alone is often not an emergency; with sweating it may be a heart attack.
    id: "chest pain with sweating",
    passing: true,
    negatable: true,
    en: ["chest pain", "pain in the chest", "pain in his chest", "pain in her chest", "chest hurts", "chest is hurting"],
    bn: ["বুকে ব্যথা", "বুকে ব্যাথা", "বুক ব্যথা", "বুক ব্যাথা", "বুকে চাপ", "বুকে প্রচণ্ড ব্যথা"],
    banglish: ["buke betha", "buke batha", "buke bytha", "buke beta", "buk betha", "buk batha", "buke chap", "buke pain", "chest pain hocche"],
    alsoNeeds: [
      "sweating", "sweaty", "cold sweat", "ঘামছে", "ঘামছেন", "ঘাম হচ্ছে", "ঘেমে", "ঘামাচ্ছে", "ghamche", "ghamchen", "ghamtese", "ghamtesen",
      "gham hocche", "gham hochche", "ghame bhije", "gheme", "ghamse",
    ],
  },
  {
    // A large burn. "acid" alone counts here too, but not with gastric or acidity words
    // ("acid hoise" and "acid reflux" are everyday heartburn).
    id: "big burns",
    negatable: true,
    en: ["badly burned", "badly burnt", "severe burn*", "burned all over", "burnt all over", "big burn*", "large burn*", "caught fire", "on fire", "acid"],
    bn: ["শরীর পুড়ে", "শরীরের অনেক জায়গা পুড়ে", "অনেক জায়গায় পুড়ে", "অনেকখানি পুড়ে", "গায়ে আগুন"],
    banglish: [
      "pure gese", "pure geche", "pure gechhe", "puire gese", "puira gese", "puira geche", "onek jaygay pura", "onek jaygay pure", "onek jayga pure",
      "onek jaygay puira", "shorir pure", "sorir pure", "gaye agun",
    ],
    // Only heartburn words: a gas-cylinder fire or a burned belly ("pete pure gese") must still count.
    unlessWith: [
      "acid reflux", "reflux", "acidity", "gastric", "stomach acid", "acid hoise", "acid hoyeche", "acid hocche", "acid hoy", "acid er somossa",
      "acid problem", "pete acid", "buk jala", "bukjala", "গ্যাস্ট্রিক", "অম্বল", "বুক জ্বালা",
    ],
  },
];

/** Lower case, NFC, curly apostrophes made straight, zero-width joiners dropped, spaces squeezed. */
export function normDanger(s: string): string {
  return s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u200C\u200D]/g, "")
    .replace(/\s+/g, " ");
}

/** English words that, just before a word, turn it off ("not unconscious"). */
const NEG_BEFORE = new Set(
  [
    "not", "no", "never", "nor", "without", "isn't", "wasn't", "hasn't", "hadn't", "didn't", "doesn't", "don't",
    "aren't", "weren't", "isnt", "wasnt", "hasnt", "didnt", "doesnt", "dont",
  ].map(normDanger),
);

/** Bangla and Banglish words that, just after a word, turn it off ("অজ্ঞান হয়নি", "oggan na"). */
const NEG_AFTER = new Set(
  [
    "না", "নি", "নাই", "নেই", "নয়", "হয়নি", "হয়নাই", "হয়না", "হচ্ছেনা", "ছিলনা", "উঠছেনা", "পড়ছেনা", "na", "nai",
    "nei", "noy", "hoyni", "hoini", "hoynai", "hoyna", "hocchena", "hochchena", "hossena", "chilona", "uthchena",
    "porchena", "ni", "khayni", "khaini", "kamrayni", "খায়নি", "খাইনি", "খায়নাই", "কামড়ায়নি", "কামড়ায়নাই",
  ].map(normDanger),
);

/**
 * A short verb between the word and its "না" still counts ("khichuni hocche na").
 * Only these few, so a longer sentence with its own "না" isn't read as one.
 */
const LINK_VERBS = new Set(
  [
    "হচ্ছে", "হয়", "হয়েছে", "ছিল", "উঠছে", "পড়ছে", "আছে", "লাগছে", "hocche", "hochche", "hosse", "hoy", "hoi",
    "hoyeche", "hoise", "chilo", "silo", "uthche", "uthse", "porche", "porse", "ache", "ase", "lagche", "lagse",
    "lagtese",
  ].map(normDanger),
);

const BANGLA = /[\u0980-\u09FF]/;
const CLAUSE_END = /[,.;:!?\u0964|\n]/;
const escapeRe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function patternFor(word: string): RegExp {
  const w = normDanger(word).trim();
  if (BANGLA.test(w)) {
    // Start of a Bangla word, endings allowed, never right before a joining mark (virama).
    return new RegExp(`(?<![\\u0980-\\u09FF])${escapeRe(w)}(?!\\u09CD)[\\u0980-\\u09FF]*`, "gu");
  }
  const stem = w.endsWith("*");
  const core = escapeRe(stem ? w.slice(0, -1) : w);
  return new RegExp(`(?<![a-z'])${core}${stem ? "[a-z']*" : "(?![a-z])"}`, "g");
}

const PATTERNS = DANGER_GROUPS.flatMap((group) =>
  [...group.en, ...group.bn, ...group.banglish].map((w) => ({
    group,
    /** Letters of the listed word itself: a Bangla match may run on into an ending. */
    baseLength: normDanger(w).trim().replace(/\*$/, "").length,
    re: patternFor(w),
    unless: (group.unlessWith ?? []).map(patternFor),
    also: (group.alsoNeeds ?? []).map(patternFor),
  })),
);

// "It happened before, and now it's over": a past word and then "now fine".
const PAST_DAY = ["kal", "gotokal", "goto kal", "kal rate", "kal rat", "yesterday", "last night", "last week", "গতকাল", "কাল", "গত রাতে", "কাল রাতে"].map(patternFor);
const PAST_VERB = new Set(
  ["hoyechilo", "hoyechhilo", "hoyesilo", "hoisilo", "hoichilo", "hoechilo", "chilo", "silo", "was", "had", "হয়েছিল", "হয়েছিলো", "ছিল", "ছিলো"].map(normDanger),
);
const NOW_FINE = [
  "ekhon thik", "ekhon thik ache", "ekhon thik ase", "ekhon valo", "ekhon bhalo", "akhon thik", "akhon valo", "এখন ঠিক", "এখন ভালো", "এখন ভাল",
  "now fine", "fine now", "now ok", "ok now", "now okay", "okay now", "better now", "now better",
].map(patternFor);

/** The words of the same clause before a match. */
const wordsBefore = (t: string, at: number) => (t.slice(0, at).split(CLAUSE_END).pop() ?? "").trim().split(" ").filter(Boolean);
/** The words of the same clause after a match. */
const wordsAfter = (t: string, end: number) => (t.slice(end).split(CLAUSE_END)[0] ?? "").trim().split(" ").filter(Boolean);

function negated(t: string, at: number, end: number): boolean {
  if (wordsBefore(t, at).slice(-2).some((w) => NEG_BEFORE.has(w))) return true;
  const [first, second] = wordsAfter(t, end);
  if (first && NEG_AFTER.has(first)) return true;
  return !!first && !!second && LINK_VERBS.has(first) && NEG_AFTER.has(second);
}

export interface DangerHit {
  /** Which danger, in short English. */
  group: string;
  /** The words as the family wrote them (normalised). */
  words: string;
  /** A bleeding danger: counts like a "yes" to a bleeding question. */
  bleeding: boolean;
}

/** A Bangla ending that says "not": কামড়ায়নি, খায়নাই, হয়না. */
const BN_NOT_ENDING = /(?:নি|নাই|না)$/u;

/** Some match of `res` in the text that no plain negation turns off. */
function hasPlain(t: string, res: RegExp[]): boolean {
  return res.some((re) => {
    re.lastIndex = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) if (!negated(t, m.index, m.index + m[0].length)) return true;
    return false;
  });
}

/** Said in the past ("kal oggan hoyechilo") and then "now fine" (not "not fine now") later on. */
function overNow(t: string, at: number, end: number): boolean {
  const past = PAST_DAY.some((re) => t.match(re)) || wordsAfter(t, end).slice(0, 2).some((w) => PAST_VERB.has(w));
  if (!past) return false;
  const later = t.slice(end);
  return NOW_FINE.some((re) => {
    re.lastIndex = 0;
    for (let m = re.exec(later); m; m = re.exec(later)) if (!negated(later, m.index, m.index + m[0].length)) return true;
    return false;
  });
}

/** Danger words in the family's text, in the order they appear, one per danger. */
export function findDangerWords(text: string): DangerHit[] {
  const t = normDanger(text);
  if (t.trim().length < 2) return [];
  const found: { at: number; hit: DangerHit }[] = [];
  const seen = new Set<string>();
  for (const { group, baseLength, re, unless, also } of PATTERNS) {
    if (seen.has(group.id)) continue;
    if (also.length && !hasPlain(t, also)) continue;
    re.lastIndex = 0;
    for (let m = re.exec(t); m; m = re.exec(t)) {
      const at = m.index;
      const end = at + m[0].length;
      if (group.negatable && (negated(t, at, end) || BN_NOT_ENDING.test(m[0].slice(baseLength)))) continue;
      if (unless.length) {
        const clause = `${wordsBefore(t, at).join(" ")} ${m[0]} ${wordsAfter(t, end).join(" ")}`;
        if (unless.some((u) => clause.match(u))) continue;
      }
      if (group.passing && overNow(t, at, end)) continue;
      found.push({ at, hit: { group: group.id, words: m[0], bleeding: !!group.bleeding } });
      seen.add(group.id);
      break;
    }
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.hit);
}

export const hasDangerWords = (text: string): boolean => findDangerWords(text).length > 0;
