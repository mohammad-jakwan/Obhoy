// Every Obhoy Help text in English and Bangla. Most wording is v2's
// (native-checked); lines marked NEW are drafts awaiting a native speaker's
// and the team's doctors' check.

export type Lang = "bn" | "en";

export const EMERGENCY_TYPES = [
  "maternal", "injury", "child", "heart", "stroke", "burns", "dengue", "snakebite", "poisoning", "breathing", "fever", "vomiting", "other",
] as const;
export type EmergencyType = (typeof EMERGENCY_TYPES)[number];

/** The step 1 grid (as designed). The other types come from the words, or from the small "More" row under the grid. */
export const TILE_TYPES: readonly EmergencyType[] = ["maternal", "injury", "child", "heart", "stroke", "burns", "dengue", "snakebite", "poisoning", "other"];
export const MORE_TYPES: readonly EmergencyType[] = ["breathing", "fever", "vomiting"];

type Pair = { en: string; bn: string };

/** Tile names and hints (handover section 3). */
export const TILES: Record<EmergencyType, { name: Pair; hint: Pair }> = {
  // NEW (Bangla hint)
  maternal: { name: { en: "Pregnancy", bn: "প্রসব বা গর্ভ" }, hint: { en: "Bleeding, fits, labour stuck", bn: "রক্তপাত, খিঁচুনি, প্রসব আটকে" } },
  injury: { name: { en: "Accident", bn: "দুর্ঘটনা" }, hint: { en: "Crash, fall, deep cut", bn: "আঘাত, পড়ে যাওয়া" } },
  child: { name: { en: "Sick child", bn: "অসুস্থ শিশু" }, hint: { en: "Breathing, sleepy", bn: "শ্বাসকষ্ট, ঝিমুনি" } },
  heart: { name: { en: "Chest pain", bn: "বুকে ব্যথা" }, hint: { en: "Heart, tight chest", bn: "হার্ট, বুকে চাপ" } },
  stroke: { name: { en: "Stroke", bn: "স্ট্রোক" }, hint: { en: "Slurred speech", bn: "কথা জড়িয়ে যাচ্ছে" } },
  burns: { name: { en: "Burns", bn: "আগুনে পোড়া" }, hint: { en: "Fire, hot water, acid", bn: "আগুন, গরম পানি, এসিড" } },
  dengue: { name: { en: "Dengue", bn: "ডেঙ্গু" }, hint: { en: "Belly pain, bleeding", bn: "পেটব্যথা, রক্তপাত" } },
  // NEW
  snakebite: { name: { en: "Snakebite", bn: "সাপে কাটা" }, hint: { en: "Any snake, even harmless-looking", bn: "যেকোনো সাপ, নিরীহ মনে হলেও" } },
  // NEW
  poisoning: { name: { en: "Poisoning", bn: "বিষক্রিয়া" }, hint: { en: "Pesticide, kerosene, too many pills", bn: "কীটনাশক, কেরোসিন, বেশি ওষুধ" } },
  // NEW (not on the grid: shown in the small row under it)
  breathing: { name: { en: "Breathing trouble", bn: "শ্বাসকষ্ট" }, hint: { en: "Asthma, can't catch breath", bn: "হাঁপানি, দম নিতে কষ্ট" } },
  fever: { name: { en: "High fever", bn: "তীব্র জ্বর" }, hint: { en: "Fever that won't come down", bn: "জ্বর কমছে না" } },
  vomiting: { name: { en: "Diarrhoea or vomiting", bn: "ডায়রিয়া বা বমি" }, hint: { en: "Loose motions, vomiting again and again", bn: "পাতলা পায়খানা, বারবার বমি" } },
  other: { name: { en: "Something else", bn: "অন্য কিছু" }, hint: { en: "Tell us in your own words", bn: "নিজের ভাষায় জানান" } },
};

/** Long type names, for the prediction and the status screen. */
export const TYPE_NAME: Record<EmergencyType, Pair> = {
  maternal: { en: "Pregnancy or birth", bn: "প্রসব বা গর্ভাবস্থা" },
  injury: { en: "Accident or injury", bn: "দুর্ঘটনা বা আঘাত" },
  child: { en: "Sick child or newborn", bn: "অসুস্থ শিশু বা নবজাতক" },
  heart: { en: "Heart attack or chest pain", bn: "হার্ট অ্যাটাক বা বুকে ব্যথা" },
  stroke: { en: "Stroke", bn: "স্ট্রোক" },
  burns: { en: "Burns", bn: "আগুনে পোড়া" },
  dengue: { en: "Dengue", bn: "ডেঙ্গু" },
  snakebite: { en: "Snakebite", bn: "সাপে কাটা" },
  poisoning: { en: "Poisoning", bn: "বিষক্রিয়া" },
  // NEW
  breathing: { en: "Breathing trouble or asthma", bn: "শ্বাসকষ্ট বা হাঁপানি" },
  fever: { en: "High fever", bn: "তীব্র জ্বর" },
  vomiting: { en: "Diarrhoea or vomiting", bn: "ডায়রিয়া বা বমি" },
  other: { en: "Something else", bn: "অন্য কিছু" },
};

/** Danger questions (drafts awaiting doctor review). Ids match backend/src/lib/catalog.ts. */
/**
 * The one right-now question Help asks when the family's words hold a danger
 * word, by danger (backend/src/lib/dangerWords.ts group ids). "No" stops the
 * words forcing red; the answers and the AI then decide. DRAFT: awaits the
 * team's doctors and a native speaker, like the danger questions.
 */
export const NOW_QUESTION: Record<string, Pair> = {
  unconscious: { en: "Is the patient unconscious right now?", bn: "রোগী কি এই মুহূর্তে অজ্ঞান?" },
  "not responding": { en: "Is the patient not responding right now?", bn: "রোগী কি এই মুহূর্তে সাড়া দিচ্ছে না?" },
  "not breathing": { en: "Is the patient struggling to breathe right now?", bn: "রোগীর কি এই মুহূর্তে শ্বাস নিতে কষ্ট হচ্ছে?" },
  "breathing stopped": { en: "Has the breathing stopped, or are the lips blue, right now?", bn: "এই মুহূর্তে কি শ্বাস বন্ধ, বা ঠোঁট নীল?" },
  "no pulse": { en: "Is the pulse missing or very weak right now?", bn: "এই মুহূর্তে কি নাড়ি পাওয়া যাচ্ছে না, বা খুব দুর্বল?" },
  fits: { en: "Is the patient having fits right now, or in the last hour?", bn: "রোগীর কি এখন, বা গত এক ঘণ্টার মধ্যে, খিঁচুনি হয়েছে?" },
  "heavy bleeding": { en: "Is the patient bleeding heavily right now?", bn: "রোগীর কি এই মুহূর্তে প্রচুর রক্ত পড়ছে?" },
  "bleeding will not stop": { en: "Is the bleeding still not stopping?", bn: "রক্ত পড়া কি এখনও থামছে না?" },
  numbness: { en: "Is one side of the body numb or weak right now?", bn: "এই মুহূর্তে কি শরীরের এক পাশ অবশ বা দুর্বল?" },
  choking: { en: "Is the patient choking right now?", bn: "রোগীর গলায় কি এই মুহূর্তে কিছু আটকে আছে?" },
  acid: { en: "Did acid touch the body, or was it swallowed, today?", bn: "আজ কি শরীরে এসিড লেগেছে, বা এসিড খেয়েছে?" },
  drowning: { en: "Was the patient pulled from water today?", bn: "রোগীকে কি আজ পানি থেকে তোলা হয়েছে?" },
  snakebite: { en: "Was the patient bitten by a snake in the last day?", bn: "রোগীকে কি গত এক দিনের মধ্যে সাপে কামড়েছে?" },
  overdose: { en: "Has the patient swallowed too many pills today?", bn: "রোগী কি আজ অনেক ওষুধ খেয়ে ফেলেছে?" },
  poisoning: { en: "Has the patient swallowed poison or pesticide today?", bn: "রোগী কি আজ বিষ বা কীটনাশক খেয়েছে?" },
  stroke: { en: "Right now, is the face drooping, an arm or leg weak, or the speech slurred?", bn: "এই মুহূর্তে কি মুখ বেঁকে আছে, হাত-পা দুর্বল, বা কথা জড়িয়ে যাচ্ছে?" },
  "chest pain with sweating": { en: "Does the patient have chest pain and sweating right now?", bn: "রোগীর কি এই মুহূর্তে বুকে ব্যথা আর ঘাম হচ্ছে?" },
  "big burns": { en: "Is a big part of the body burned (more than the patient's palm), or the face?", bn: "শরীরের বড় অংশ (রোগীর হাতের তালুর চেয়ে বড়), বা মুখ, কি পুড়েছে?" },
};
export const NOW_QUESTION_ANY: Pair = { en: "Is this happening right now?", bn: "এটা কি এই মুহূর্তে হচ্ছে?" };

export const DANGER: Record<string, Pair> = {
  "maternal.bleeding": { en: "Is the bleeding not stopping, or soaking through cloth?", bn: "রক্তপাত থামছে না, বা কাপড় ভিজে যাচ্ছে?" },
  "maternal.faint": { en: "Is she fainting, or very weak?", bn: "অজ্ঞান হয়ে যাচ্ছেন, বা খুব দুর্বল?" },
  "maternal.fits": { en: "Is she having fits?", bn: "খিঁচুনি হচ্ছে?" },
  "injury.bleeding": { en: "Heavy bleeding that won't stop?", bn: "প্রচুর রক্তপাত, থামছে না?" },
  "injury.unconscious": { en: "Unconscious, confused, or hard to wake?", bn: "অজ্ঞান, এলোমেলো, বা জাগানো যাচ্ছে না?" },
  "injury.breathing": { en: "Trouble breathing, or an injury to the chest?", bn: "শ্বাস নিতে কষ্ট, বা বুকে আঘাত?" },
  "injury.spine": { en: "A head, neck or back injury, or can't move arms or legs?", bn: "মাথা, ঘাড় বা পিঠে আঘাত, বা হাত-পা নাড়াতে পারছেন না?" },
  "child.breathing": { en: "Struggling to breathe, breathing very fast, or chest pulling in?", bn: "শ্বাস নিতে কষ্ট, খুব দ্রুত শ্বাস, বা বুক ভেতরে দেবে যাচ্ছে?" },
  "child.sleepy": { en: "Very sleepy, hard to wake, or having fits?", bn: "খুব ঝিমিয়ে আছে, জাগানো যাচ্ছে না, বা খিঁচুনি?" },
  "child.drink": { en: "Unable to drink or breastfeed, or vomiting everything?", bn: "কিছু খেতে বা বুকের দুধ টানতে পারছে না, বা সব বমি করে দিচ্ছে?" },
  "child.cold": { en: "Cold hands and feet with a weak pulse?", bn: "হাত-পা ঠান্ডা, নাড়ি দুর্বল?" },
  "heart.pain": { en: "Chest pain, pressure or tightness lasting more than a few minutes?", bn: "কয়েক মিনিটের বেশি বুকে ব্যথা, চাপ বা আঁটসাঁট লাগছে?" },
  "heart.spread": { en: "Pain spreading to the arm, jaw or back, with sweating or vomiting?", bn: "ব্যথা হাত, চোয়াল বা পিঠে ছড়াচ্ছে, সাথে ঘাম বা বমি?" },
  "heart.breath": { en: "Short of breath, dizzy, or fainting?", bn: "শ্বাসকষ্ট, মাথা ঘোরা, বা অজ্ঞান হয়ে যাওয়া?" },
  "stroke.face": { en: "One side of the face drooping?", bn: "মুখের এক পাশ বেঁকে বা ঝুলে গেছে?" },
  "stroke.arm": { en: "Arm or leg weak or numb on one side?", bn: "এক পাশের হাত বা পা দুর্বল বা অবশ?" },
  "stroke.speech": { en: "Speech slurred, or can't understand you?", bn: "কথা জড়িয়ে যাচ্ছে, বা আপনার কথা বুঝতে পারছেন না?" },
  "stroke.balance": { en: "Sudden loss of balance, or trouble seeing?", bn: "হঠাৎ ভারসাম্য হারানো, বা চোখে দেখতে সমস্যা?" },
  "burns.place": { en: "Burns on the face, neck, hands or feet?", bn: "মুখ, গলা, হাত বা পায়ে পোড়া?" },
  "burns.size": { en: "Bigger than the person's whole arm?", bn: "পোড়া জায়গা রোগীর পুরো একটা হাতের চেয়ে বড়?" },
  "burns.airway": { en: "Trouble breathing, a hoarse voice, or soot around the nose or mouth?", bn: "শ্বাসকষ্ট, গলা বসে যাওয়া, বা নাক-মুখের চারপাশে কালি?" },
  "burns.electric": { en: "An electrical or chemical (acid) burn?", bn: "বিদ্যুৎ বা রাসায়নিক (এসিড) থেকে পোড়া?" },
  "dengue.belly": { en: "Severe belly pain, or vomiting again and again?", bn: "পেটে তীব্র ব্যথা, বা বারবার বমি?" },
  "dengue.bleeding": { en: "Bleeding from the gums or nose, or blood in vomit or stool?", bn: "মাড়ি বা নাক থেকে রক্ত, বা বমি বা পায়খানায় রক্ত?" },
  "dengue.shock": { en: "Very weak, restless or drowsy, with cold, clammy skin?", bn: "খুব দুর্বল, অস্থির বা ঝিমুনি, সাথে ঠান্ডা ভেজা ত্বক?" },
  "dengue.urine": { en: "Little or no urine in 6 hours?", bn: "৬ ঘণ্টায় খুব কম বা একদম প্রস্রাব হয়নি?" },
  // NEW
  "snakebite.swelling": { en: "Swelling spreading up the arm or leg?", bn: "ফোলা হাত বা পা বেয়ে ওপরের দিকে ছড়াচ্ছে?" },
  "snakebite.eyes": { en: "Drooping eyelids, double vision, or trouble swallowing?", bn: "চোখের পাতা ঝুলে পড়ছে, সবকিছু দুটো দেখছেন, বা গিলতে কষ্ট?" },
  "snakebite.bleeding": { en: "Bleeding from the gums or the bite?", bn: "মাড়ি বা কামড়ের জায়গা থেকে রক্ত পড়ছে?" },
  "snakebite.breathing": { en: "Trouble breathing?", bn: "শ্বাস নিতে কষ্ট হচ্ছে?" },
  "snakebite.sleepy": { en: "Very sleepy or confused?", bn: "খুব ঝিমিয়ে পড়ছেন, বা এলোমেলো লাগছে?" },
  // NEW
  "poisoning.unconscious": { en: "Unconscious or very sleepy?", bn: "অজ্ঞান, বা খুব ঝিমিয়ে আছেন?" },
  "poisoning.breathing": { en: "Trouble breathing?", bn: "শ্বাস নিতে কষ্ট হচ্ছে?" },
  "poisoning.fits": { en: "Having fits?", bn: "খিঁচুনি হচ্ছে?" },
  "poisoning.pesticide": { en: "Heavy sweating, drooling, or tiny pupils?", bn: "প্রচুর ঘাম, মুখ দিয়ে লালা পড়া, বা চোখের মণি খুব ছোট?" },
  "poisoning.corrosive": { en: "Swallowed kerosene, acid or a cleaning liquid?", bn: "কেরোসিন, এসিড বা পরিষ্কারের তরল খেয়ে ফেলেছেন?" },
  // NEW (drafts from WHO triage danger signs)
  "breathing.speak": { en: "Can't speak a full sentence because of breath?", bn: "দম নিয়ে পুরো বাক্য বলতে পারছেন না?" },
  "breathing.blue": { en: "Lips or face blue or grey?", bn: "ঠোঁট বা মুখ নীল বা ধূসর হয়ে গেছে?" },
  "breathing.chest": { en: "Breathing very fast or noisy, or the chest pulls in with each breath?", bn: "খুব দ্রুত বা শব্দ করে শ্বাস নিচ্ছেন, বা প্রতি শ্বাসে বুক ভেতরে ঢুকে যাচ্ছে?" },
  "breathing.inhaler": { en: "Inhaler or nebuliser not helping?", bn: "ইনহেলার বা নেবুলাইজারে কাজ হচ্ছে না?" },
  "fever.neck": { en: "Stiff neck, or a rash that doesn't fade when pressed with a glass?", bn: "ঘাড় শক্ত, বা গ্লাস দিয়ে চাপলেও না মেলানো ফুসকুড়ি?" },
  "fever.sleepy": { en: "Very sleepy, confused or hard to wake?", bn: "খুব ঘুমঘুম, এলোমেলো কথা, বা জাগানো কঠিন?" },
  "fever.fits": { en: "Fits or shaking they can't control?", bn: "খিঁচুনি হচ্ছে?" },
  "fever.drink": { en: "Can't drink, or no urine for 8 hours or more?", bn: "কিছু খেতে পারছেন না, বা ৮ ঘণ্টার বেশি প্রস্রাব হয়নি?" },
  "vomiting.water": { en: "Can't keep any water or saline down?", bn: "পানি বা স্যালাইন কিছুই পেটে থাকছে না?" },
  "vomiting.weak": { en: "Very weak, sleepy or dizzy when standing?", bn: "খুব দুর্বল, ঘুমঘুম, বা দাঁড়ালে মাথা ঘোরে?" },
  "vomiting.dry": { en: "Sunken eyes, very dry mouth, or no urine for 6 hours or more?", bn: "চোখ বসে গেছে, মুখ খুব শুকনো, বা ৬ ঘণ্টার বেশি প্রস্রাব হয়নি?" },
  "vomiting.blood": { en: "Blood in the vomit or stool, or black stool?", bn: "বমি বা পায়খানায় রক্ত, বা কালো পায়খানা?" },
  "other.unconscious": { en: "Unconscious, or not breathing normally?", bn: "অজ্ঞান, বা স্বাভাবিকভাবে শ্বাস নিচ্ছেন না?" },
  "other.bleeding": { en: "Heavy bleeding?", bn: "প্রচুর রক্তপাত?" },
  "other.severe": { en: "Severe pain, fits, or suddenly very unwell?", bn: "তীব্র ব্যথা, খিঁচুনি, বা হঠাৎ খুব অসুস্থ?" },
};

/** First aid while waiting. NEW for snakebite and poisoning (handover section 5). */
export const TIPS: Record<EmergencyType, Pair> = {
  maternal: { en: "Keep her lying down, cover her with a sheet, and don't leave her alone.", bn: "তাঁকে শুইয়ে রাখুন, চাদর দিয়ে ঢেকে দিন, একা রাখবেন না।" },
  injury: { en: "Press hard on the wound with a clean cloth. If the neck may be hurt, don't move the person.", bn: "পরিষ্কার কাপড় দিয়ে ক্ষতের ওপর জোরে চেপে ধরুন। ঘাড়ে আঘাত থাকতে পারলে রোগীকে নাড়াবেন না।" },
  child: { en: "Keep the child warm, keep breastfeeding if possible, and stay with them.", bn: "শিশুকে গরম রাখুন, পারলে বুকের দুধ খাওয়াতে থাকুন, পাশে থাকুন।" },
  heart: { en: "Keep the person seated and resting, loosen tight clothing, and stay with them.", bn: "রোগীকে বসিয়ে বিশ্রামে রাখুন, আঁটসাঁট কাপড় ঢিলা করে দিন, পাশে থাকুন।" },
  stroke: { en: "Note the time the signs started. Give no food or drink.", bn: "লক্ষণ কখন শুরু হয়েছে, সময়টা মনে রাখুন। কিছু খেতে বা পান করতে দেবেন না।" },
  burns: { en: "Cool the burn under running water for 20 minutes. No ice, toothpaste or oil.", bn: "পোড়া জায়গায় ২০ মিনিট ধরে চলমান পানি ঢালুন। বরফ, টুথপেস্ট বা তেল দেবেন না।" },
  dengue: { en: "Give small sips of water or oral saline. No painkillers other than paracetamol.", bn: "অল্প অল্প করে পানি বা খাবার স্যালাইন দিন। প্যারাসিটামল ছাড়া অন্য কোনো ব্যথার ওষুধ দেবেন না।" },
  snakebite: {
    en: "Keep them still and calm, the bitten limb still and below the heart. Remove rings and tight clothes. No tight tourniquet, no cutting or sucking, no ojha: go to hospital now.",
    bn: "রোগীকে স্থির ও শান্ত রাখুন, কামড়ানো হাত-পা নাড়াবেন না, হৃৎপিণ্ডের নিচে রাখুন। আংটি ও আঁটসাঁট কাপড় খুলে দিন। শক্ত বাঁধন, কাটা বা চুষে বিষ বের করা নয়, ওঝার কাছে নয়: এখনই হাসপাতালে যান।",
  },
  poisoning: {
    en: "Don't make them vomit. Bring the bottle or packet. Wash pesticide off the skin and remove soaked clothes. Lay an unconscious person on their side.",
    bn: "বমি করানোর চেষ্টা করবেন না। বোতল বা প্যাকেটটা সঙ্গে আনুন। ত্বক থেকে কীটনাশক ধুয়ে ফেলুন, ভেজা কাপড় খুলে দিন। অজ্ঞান হলে কাত করে শুইয়ে দিন।",
  },
  // NEW
  breathing: { en: "Help them sit upright and stay calm. If they have an inhaler, help them use it.", bn: "রোগীকে সোজা করে বসান, শান্ত রাখুন। ইনহেলার থাকলে ব্যবহার করতে সাহায্য করুন।" },
  fever: { en: "Give small sips of water and paracetamol as the packet says. Cool them with a damp cloth.", bn: "অল্প অল্প পানি দিন, প্যাকেটের নিয়মে প্যারাসিটামল দিন। ভেজা কাপড় দিয়ে শরীর মুছে দিন।" },
  vomiting: { en: "Give oral saline in small sips, often, even if they vomit. Keep giving fluids on the way.", bn: "বারবার অল্প অল্প করে খাবার স্যালাইন দিন, বমি হলেও। পথেও তরল দিতে থাকুন।" },
  other: { en: "Stay with the person. If breathing stops, call 999 now.", bn: "রোগীর পাশে থাকুন। শ্বাস বন্ধ হলে এখনই ৯৯৯-এ কল করুন।" },
};

/** The injury tip when no bleeding answer was yes: nothing about pressing on a wound. NEW (Bangla). */
export const TIP_INJURY_NO_BLEEDING: Pair = {
  en: "Keep the person still and warm. If the neck may be hurt, don't move them.",
  bn: "রোগীকে স্থির ও গরম রাখুন। ঘাড়ে আঘাত থাকতে পারলে নাড়াবেন না।",
};

export const UNIT: Record<string, Pair> = {
  emergency: { en: "Emergency department", bn: "জরুরি বিভাগ" },
  icu: { en: "ICU", bn: "আইসিইউ" },
  hdu: { en: "HDU", bn: "এইচডিইউ" },
  ccu: { en: "CCU (heart)", bn: "সিসিইউ (হৃদ্‌রোগ)" },
  picu: { en: "PICU (children)", bn: "পিআইসিইউ (শিশু)" },
  nicu: { en: "NICU (newborns)", bn: "এনআইসিইউ (নবজাতক)" },
  maternity: { en: "Maternity ward", bn: "প্রসূতি ওয়ার্ড" },
  burn: { en: "Burn unit", bn: "বার্ন ইউনিট" },
  dengue: { en: "Dengue ward", bn: "ডেঙ্গু ওয়ার্ড" },
};

export const SPEC: Record<string, Pair> = {
  obstetrician: { en: "obstetrician", bn: "প্রসূতি বিশেষজ্ঞ" },
  anaesthetist: { en: "anaesthetist", bn: "অ্যানেস্থেটিস্ট" },
  surgeon: { en: "surgeon", bn: "সার্জন" },
  paediatrician: { en: "children's doctor", bn: "শিশু বিশেষজ্ঞ" },
  cardiologist: { en: "heart specialist", bn: "হৃদ্‌রোগ বিশেষজ্ঞ" },
  neurologist: { en: "neurologist", bn: "স্নায়ুরোগ বিশেষজ্ঞ" },
  burn_surgeon: { en: "burn surgeon", bn: "বার্ন সার্জন" },
  medicine: { en: "medicine doctor", bn: "মেডিসিন চিকিৎসক" },
  emergency_physician: { en: "emergency doctor", bn: "জরুরি বিভাগের চিকিৎসক" },
};

export const EQUIP: Record<string, Pair> = {
  operating_theatre: { en: "operating theatre", bn: "অপারেশন থিয়েটার" },
  xray: { en: "X-ray", bn: "এক্স-রে" },
  ct_scan: { en: "CT scan", bn: "সিটি স্ক্যান" },
  blood_bank: { en: "blood bank", bn: "ব্লাড ব্যাংক" },
  ecg: { en: "ECG", bn: "ইসিজি" },
  cath_lab: { en: "cath lab", bn: "ক্যাথ ল্যাব" },
  ventilator: { en: "ventilator", bn: "ভেন্টিলেটর" },
  atropine: { en: "atropine", bn: "অ্যাট্রোপিন" },
};

const T = {
  "app.help": { en: "Help", bn: "Help" },
  "app.tagline": { en: "Speak, type or tap. We will find the right hospital.", bn: "বলুন, লিখুন বা চাপুন। আমরা সঠিক হাসপাতাল খুঁজে দেব।" },
  "common.demo": { en: "Demo: every hospital, doctor, price and past case here is fictional.", bn: "ডেমো: এখানের সব হাসপাতাল, চিকিৎসক, দাম ও পুরোনো কেস কাল্পনিক।" },
  "common.call999": { en: "Call 999", bn: "৯৯৯-এ কল" },
  "common.call": { en: "Call", bn: "কল করুন" },
  "common.back": { en: "Back", bn: "পেছনে" },
  "common.next": { en: "Next", bn: "পরের ধাপ" },
  "common.error": { en: "Something went wrong. Please try again, or call 999.", bn: "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন, অথবা ৯৯৯-এ কল করুন।" },
  "common.reconnecting": { en: "No connection — trying again…", bn: "সংযোগ নেই — আবার চেষ্টা করছি…" },
  "common.min": { en: "{n} min", bn: "{n} মিনিট" },
  "common.km": { en: "{n} km", bn: "{n} কিমি" },
  "common.step": { en: "Step {n} of 4", bn: "ধাপ {n}/৪" },
  "common.government": { en: "Government", bn: "সরকারি" },
  "common.private": { en: "Private", bn: "বেসরকারি" },
  "common.mapCredit": { en: "© OpenStreetMap contributors", bn: "© OpenStreetMap contributors" },

  "help.title": { en: "What happened?", bn: "কী হয়েছে?" },
  "help.orTap": { en: "Or tap one", bn: "অথবা একটি বেছে নিন" },
  // NEW
  "help.more": { en: "More:", bn: "আরও:" },
  "help.describe": { en: "Tell us in your own words", bn: "নিজের ভাষায় জানান" },
  // NEW (Bangla)
  "help.describe.placeholder": { en: "Or type: my mother has chest pain...", bn: "অথবা লিখুন: মায়ের বুকে ব্যথা..." },
  "help.describe.other": { en: "Tell us what happened", bn: "কয়েক কথায় জানান কী হয়েছে" },
  "help.need.type": { en: "First, tap what happened or tell us in your own words.", bn: "প্রথমে কী হয়েছে, সেটায় চাপুন বা নিজের ভাষায় লিখুন।" },
  "help.need.other": { en: "Tell us in a few words what happened.", bn: "কয়েক কথায় জানান কী হয়েছে।" },

  // NEW: the mic pill and the "Speaking:" line
  "voice.pill": { en: "Tell us what happened", bn: "কী হয়েছে বলুন" },
  "voice.pill.hint": { en: "Tap, then speak", bn: "চাপুন, তারপর বলুন" },
  "voice.pill.on": { en: "Listening…", bn: "শুনছি…" },
  "voice.pill.onHint": { en: "Tap to stop", bn: "থামাতে চাপুন" },
  "voice.speaking": { en: "Speaking:", bn: "বলার ভাষা:" },
  "voice.changeShort": { en: "Change", bn: "বদলান" },
  "voice.change": { en: "Change the speaking language to {lang}", bn: "বলার ভাষা বদলে {lang} করুন" },
  "voice.start": { en: "Speak", bn: "বলুন" },
  "voice.stop": { en: "Stop", bn: "থামান" },
  "voice.lang": { en: "Language you speak", bn: "আপনি কোন ভাষায় বলবেন" },
  "voice.name.bn": { en: "Bangla", bn: "বাংলা" },
  "voice.name.en": { en: "English", bn: "ইংরেজি" },
  "voice.listening": { en: "Listening in {lang}… speak now.", bn: "{lang}-তে শুনছি… এখন বলুন।" },
  "voice.nothing": { en: "Nothing was heard. Try again, or if you spoke {other}, switch to {other}.", bn: "কিছু শোনা যায়নি। আবার বলুন, অথবা {other}-তে বললে {other} বেছে নিন।" },
  "voice.blocked": { en: "The microphone is blocked. Allow it for this site in your browser settings, or type instead.", bn: "মাইক্রোফোন বন্ধ আছে। ব্রাউজারের সেটিংসে এই সাইটের জন্য চালু করুন, অথবা লিখে দিন।" },
  "voice.failed": { en: "Voice didn't work in this browser just now. Please type instead.", bn: "এই ব্রাউজারে এখন কণ্ঠস্বর কাজ করেনি। দয়া করে লিখে দিন।" },
  "voice.none": { en: "Voice isn't available in this browser. Please type instead.", bn: "এই ব্রাউজারে কণ্ঠস্বর চালু নেই। দয়া করে লিখে দিন।" },
  "voice.inApp": { en: "Voice doesn't work inside this app's browser. Open this page in Chrome, or type instead.", bn: "এই অ্যাপের ভেতরের ব্রাউজারে কণ্ঠস্বর কাজ করে না। পেজটি Chrome-এ খুলুন, অথবা লিখে দিন।" },
  "voice.note": { en: "Voice uses your browser's speech recognition (in Chrome it sends the audio to Google).", bn: "কণ্ঠস্বর চেনার কাজটি করে আপনার ব্রাউজার (Chrome-এ শব্দ Google-এর কাছে যায়)।" },

  // NEW
  "check.heading": { en: "Is this right?", bn: "এটা কি ঠিক?" },
  "check.title": { en: "What we think", bn: "আমাদের ধারণা" },
  "check.loading": { en: "One moment…", bn: "এক মুহূর্ত…" },
  // NEW, not native-checked yet: AI pending / not available / rate-limited
  "check.ai.pending": { en: "The AI is still reading your words…", bn: "AI এখনও আপনার কথা পড়ছে…" },
  "check.ai.none": { en: "The AI could not read your words just now. Your answers below decide.", bn: "AI এই মুহূর্তে আপনার কথা পড়তে পারেনি। নিচের উত্তরগুলোই আসল।" },
  "check.ai.limited": { en: "Too many requests from this network, so the AI was skipped. Your answers below decide.", bn: "এই নেটওয়ার্ক থেকে অনেক বেশি অনুরোধ এসেছে, তাই AI বাদ দেওয়া হয়েছে। নিচের উত্তরগুলোই আসল।" },
  "check.reading": { en: "Reading your words…", bn: "আপনার কথা পড়ছি…" },
  "check.why.ai": { en: "From your words, our AI thinks this is {type}.", bn: "আপনার কথা থেকে আমাদের AI মনে করছে এটা {type}।" },
  // NEW: the AI box (what we think)
  "check.from.tile": { en: "You tapped this", bn: "আপনি এটি বেছে নিয়েছেন" },
  "check.from.words": { en: "From your words", bn: "আপনার কথা থেকে" },
  "check.answers": { en: "Your answers", bn: "আপনার উত্তর" },
  "check.guess": { en: "AI's guess", bn: "AI-এর ধারণা" },
  "check.answers.words": { en: "Danger words in your message", bn: "আপনার কথায় বিপদের শব্দ" },
  "check.answers.yes1": { en: "Yes to a danger sign", bn: "বিপদের একটি লক্ষণে হ্যাঁ" },
  "check.answers.yesN": { en: "Yes to {n} danger signs", bn: "বিপদের {n}টি লক্ষণে হ্যাঁ" },
  "check.answers.open": { en: "Not answered yet", bn: "এখনো উত্তর দেওয়া হয়নি" },
  "check.answers.none": { en: "No danger signs", bn: "বিপদের লক্ষণ নেই" },
  "guess.emergency": { en: "Emergency", bn: "জরুরি" },
  "guess.urgent": { en: "Needs a doctor today", bn: "আজই ডাক্তার দেখানো দরকার" },
  "guess.routine": { en: "Can wait for a clinic", bn: "ক্লিনিকে দেখালেই চলবে" },
  "guess.general": { en: "A question, not an illness", bn: "প্রশ্ন, অসুস্থতা নয়" },
  "guess.unsure": { en: "Not sure", bn: "নিশ্চিত নয়" },
  "urgency.emergency": { en: "emergency", bn: "জরুরি" },
  "urgency.urgent": { en: "urgent, needs care today", bn: "দ্রুত, আজই চিকিৎসা দরকার" },
  "urgency.routine": { en: "can wait for a clinic", bn: "ক্লিনিকে দেখালেই চলবে" },
  "urgency.general": { en: "a question, not an illness", bn: "প্রশ্ন, অসুস্থতা নয়" },
  "urgency.unsure": { en: "not sure", bn: "নিশ্চিত নয়" },
  "check.change": { en: "Change", bn: "বদলান" },
  "check.why.tile": { en: "You chose {type}.", bn: "আপনি বেছে নিয়েছেন: {type}।" },
  "check.why.default": { en: "From your words alone we can't tell the type yet, so we'll ask general questions. Tap Change to pick a type.", bn: "শুধু আপনার কথা থেকে ধরনটা এখনো বোঝা যাচ্ছে না, তাই সাধারণ প্রশ্ন করছি। ধরন বাছতে বদলান চাপুন।" },
  "check.why.words": { en: "Your words “{words}” can mean a life is at risk.", bn: "আপনার কথা “{words}” মানে জীবন ঝুঁকিতে থাকতে পারে।" },
  "check.why.yes": { en: "You answered yes to a danger sign.", bn: "আপনি বিপদের একটি লক্ষণে হ্যাঁ বলেছেন।" },
  "check.why.unanswered": { en: "Answer the questions below so we know how urgent it is.", bn: "কতটা জরুরি বুঝতে নিচের প্রশ্নগুলোর উত্তর দিন।" },
  "check.why.timeCritical": { en: "With this type, minutes matter even without danger signs.", bn: "এই ধরনে বিপদের লক্ষণ না থাকলেও প্রতিটি মিনিট গুরুত্বপূর্ণ।" },
  "check.why.green": { en: "No danger signs. We'll still find a hospital that can help.", bn: "বিপদের লক্ষণ নেই। তবুও সাহায্য করতে পারে এমন হাসপাতাল খুঁজে দেব।" },
  "status.deskChanged": { en: "A hospital desk checked your case: {level}.", bn: "একটি হাসপাতালের ডেস্ক আপনার কেস দেখেছে: {level}।" },
  "level.red": { en: "Red: life may be at risk", bn: "লাল: জীবন ঝুঁকিতে থাকতে পারে" },
  "level.amber": { en: "Amber: urgent", bn: "হলুদ: দ্রুত দরকার" },
  "level.green": { en: "No danger signs", bn: "বিপদের লক্ষণ নেই" },
  // NEW (Bangla): shown instead of a colour until the danger questions are answered.
  "level.open": { en: "Answer the questions below", bn: "নিচের প্রশ্নগুলোর উত্তর দিন" },
  // NEW: the calm-case screen (Stable, a sure AI, no danger sign).
  "calm.heading": { en: "This may not be an emergency", bn: "এটি হয়তো জরুরি অবস্থা নয়" },
  "calm.because": {
    en: "The AI read your words as {urgency}, and you said no to every danger sign.",
    bn: "AI আপনার কথা পড়ে বলেছে: {urgency}। আর বিপদের সব লক্ষণে আপনি “না” বলেছেন।",
  },
  "calm.because.tile": { en: "You said no to every danger sign.", bn: "বিপদের সব লক্ষণে আপনি “না” বলেছেন।" },
  "calm.better": {
    en: "A doctor on the phone or a nearby clinic can help faster, and keeps hospital beds free for emergencies.",
    bn: "ফোনে ডাক্তার বা কাছের ক্লিনিক দ্রুত সাহায্য করতে পারে, আর জরুরি রোগীদের জন্য হাসপাতালের বেড খালি থাকে।",
  },
  "calm.helpline": { en: "Call 16263 (Shastho Batayon, free doctor advice)", bn: "১৬২৬৩-এ ফোন করুন (স্বাস্থ্য বাতায়ন, বিনামূল্যে ডাক্তারের পরামর্শ)" },
  "calm.helpline.hint": { en: "Talk to a doctor on the phone.", bn: "ফোনে ডাক্তারের সঙ্গে কথা বলুন।" },
  "calm.clinic": { en: "Visit your nearest community clinic or Upazila Health Complex", bn: "নিকটস্থ কমিউনিটি ক্লিনিক বা উপজেলা স্বাস্থ্য কমপ্লেক্সে যান" },
  "calm.clinic.go": { en: "I'll go to the clinic", bn: "আমি ক্লিনিকে যাব" },
  "calm.clinic.done": { en: "Good. Take this with you: when it started and any medicines taken.", bn: "ভালো। সঙ্গে নিন: কখন শুরু হয়েছে আর কী ওষুধ খেয়েছেন।" },
  "calm.worse": { en: "If it gets worse, call 999 at once.", bn: "অবস্থা খারাপ হলে সঙ্গে সঙ্গে ৯৯৯-এ ফোন করুন।" },
  "calm.hospital": { en: "It's still an emergency, find a hospital", bn: "তবুও জরুরি, হাসপাতাল খুঁজুন" },

  "now.title": { en: "One quick question", bn: "একটি ছোট প্রশ্ন" },
  "now.because": { en: "You wrote “{words}”.", bn: "আপনি লিখেছেন “{words}”।" },
  "now.no": { en: "Thank you. Your answers below and the AI decide how urgent it is.", bn: "ধন্যবাদ। কতটা জরুরি, তা নিচের উত্তর আর AI ঠিক করবে।" },
  // NEW (Bangla): a small line at the bottom of step 2, danger signs only.
  "red.note": { en: "Danger signs. Call 999 for an ambulance; you can still send this to find a hospital.", bn: "বিপদের লক্ষণ আছে। অ্যাম্বুলেন্সের জন্য ৯৯৯-এ কল করুন; হাসপাতাল খুঁজতে এটা পাঠাতেও পারবেন।" },
  "danger.title": { en: "Is any of this happening now?", bn: "এখন কি এর কোনোটি হচ্ছে?" },
  "danger.draft": { en: "Draft questions, awaiting review by our doctors.", bn: "খসড়া প্রশ্ন, আমাদের চিকিৎসকদের পর্যালোচনার অপেক্ষায়।" },
  "danger.yes": { en: "Yes", bn: "হ্যাঁ" },
  "danger.no": { en: "No", bn: "না" },
  "danger.none": { en: "None of these", bn: "এর কোনোটিই না" },
  "danger.need": { en: "Answer each question, or tap “None of these”.", bn: "প্রতিটি প্রশ্নের উত্তর দিন, বা “এর কোনোটিই না” চাপুন।" },
  "blood.title": { en: "Patient's blood group", bn: "রোগীর রক্তের গ্রুপ" },
  "blood.unknown": { en: "Don't know", bn: "জানি না" },
  "blood.unknownNote": { en: "The hospital will test the blood on arrival, so don't wait.", bn: "হাসপাতাল পৌঁছানোর পর রক্ত পরীক্ষা করবে, তাই অপেক্ষা করবেন না।" },
  "blood.need": { en: "Choose the blood group, or “Don't know”.", bn: "রক্তের গ্রুপ বেছে নিন, না জানলে “জানি না”।" },

  // NEW: asking for location on Phone and place
  "loc.title": { en: "Allow your location?", bn: "আপনার লোকেশন দেবেন?" },
  "loc.why": {
    en: "We use it to find the closest hospital that can help, and to show the hospital where the patient is.",
    bn: "সাহায্য করতে পারে এমন সবচেয়ে কাছের হাসপাতাল খুঁজতে, আর রোগী কোথায় তা হাসপাতালকে দেখাতে আমরা এটি ব্যবহার করি।",
  },
  "loc.who": { en: "Only the hospitals we ask can see it, and only while the case is open.", bn: "শুধু যেসব হাসপাতালকে জিজ্ঞেস করা হবে তারাই দেখবে, আর শুধু কেস চলাকালীন।" },
  "loc.allow": { en: "Allow location", bn: "লোকেশন দিন" },
  "loc.manual": { en: "Choose the area myself", bn: "এলাকা নিজে বেছে নেব" },
  "loc.next": { en: "Next, your phone asks too. Tap Allow there.", bn: "এরপর আপনার ফোনও জিজ্ঞেস করবে। সেখানে Allow চাপুন।" },
  "where.notSet": { en: "Not set yet", bn: "এখনো দেওয়া হয়নি" },
  "where.title": { en: "Phone and place", bn: "ফোন ও জায়গা" },
  "where.phone": { en: "Phone number for the hospital to call", bn: "হাসপাতাল যে নম্বরে ফোন করবে" },
  "where.phone.invalid": { en: "Enter a Bangladeshi mobile number: 11 digits starting 013 to 019.", bn: "বাংলাদেশি মোবাইল নম্বর দিন: ০১৩ থেকে ০১৯ দিয়ে শুরু, ১১ সংখ্যা।" },
  "where.phone.note": { en: "Only the hospitals we ask see it, only while the case is open. It is wiped after 30 days.", bn: "শুধু যেসব হাসপাতালকে জিজ্ঞেস করা হবে তারাই দেখবে, কেস চলাকালীন। ৩০ দিন পর মুছে ফেলা হয়।" },
  "where.place": { en: "Where is the patient?", bn: "রোগী কোথায়?" },
  "where.gps.waiting": { en: "Finding your location…", bn: "আপনার লোকেশন খোঁজা হচ্ছে…" },
  // NEW (Bangla): "কাছে: {area}" reads right whatever the area's last letter ("ধানমন্ডি-এর" did not).
  "where.gps.near": { en: "Near {area}", bn: "কাছে: {area}" },
  "where.gps.fail": { en: "Couldn't get your location. Choose the area, or move the pin.", bn: "আপনার লোকেশন পাওয়া যায়নি। এলাকা বেছে নিন, বা পিন সরান।" },
  "where.gps.source": { en: "GPS", bn: "GPS" },
  "where.map.source": { en: "pin on the map", bn: "মানচিত্রের পিন" },
  "where.area.source": { en: "chosen by hand", bn: "নিজে বেছে নেওয়া" },
  "where.area.pick": { en: "Or choose the area", bn: "অথবা এলাকা বেছে নিন" },
  "where.area.none": { en: "Choose…", bn: "বেছে নিন…" },
  "where.map.hint": { en: "Drag the pin or tap the map to fix the place.", bn: "সঠিক জায়গা দিতে পিন টানুন বা মানচিত্রে চাপুন।" },
  "where.need.place": { en: "We need the place: allow location, choose the area, or tap the map.", bn: "জায়গা দরকার: লোকেশন চালু করুন, এলাকা বেছে নিন, বা মানচিত্রে চাপুন।" },
  "where.consent": { en: "When you send, only the hospitals we ask see this number and your answers. We never ask for the patient's name.", bn: "পাঠালে এই নম্বর ও আপনার উত্তর শুধু যেসব হাসপাতালকে জিজ্ঞেস করা হবে, তারাই দেখবে। রোগীর নাম আমরা কখনো চাই না।" },
  "where.send": { en: "Ask hospitals", bn: "হাসপাতালকে জিজ্ঞেস করুন" },
  "where.sending": { en: "Sending…", bn: "পাঠানো হচ্ছে…" },

  "status.title": { en: "Your request", bn: "আপনার অনুরোধ" },
  "status.asking": { en: "Asking hospitals", bn: "হাসপাতালকে জিজ্ঞেস করা হচ্ছে" },
  // NEW
  "status.mapLegend": { en: "Wine pin: the patient · White circle: {hospital}", bn: "মেরুন পিন: রোগী · সাদা বৃত্ত: {hospital}" },
  "status.round": { en: "Round {round} of {max}", bn: "রাউন্ড {round}/{max}" },
  "status.answerWithin": { en: "Time left for them to answer", bn: "উত্তর দেওয়ার জন্য বাকি সময়" },
  "status.forwarded": { en: "{hospital} can't take the patient ({reason}). Asking the next hospitals.", bn: "{hospital} রোগী নিতে পারবে না ({reason})। পরের হাসপাতালগুলোকে জিজ্ঞেস করা হচ্ছে।" },
  "status.accepted": { en: "Bed confirmed", bn: "বেড নিশ্চিত" },
  // NEW, not native-checked yet
  "status.acceptedEarlier": { en: "Accepted earlier", bn: "আগে গ্রহণ করেছিল" },
  "status.partial.title": { en: "No hospital nearby has everything this case needs", bn: "কাছের কোনো হাসপাতালে এই রোগীর জন্য দরকারি সবকিছু নেই" },
  "status.partial.body": {
    en: "Call 999 now, and go to the nearest emergency room below. We are still asking the 3 closest hospitals; each shows what it lacks.",
    bn: "এখনই ৯৯৯-এ কল করুন, আর নিচের সবচেয়ে কাছের জরুরি বিভাগে যান। তবুও সবচেয়ে কাছের ৩টি হাসপাতালকে জিজ্ঞেস করা হচ্ছে; প্রতিটিতে কী নেই তা দেখানো আছে।",
  },
  // NEW (Bangla): accepted with no doctor chosen yet, and the doctor the desk picked.
  "status.acceptedAt": { en: "{hospital} has accepted.", bn: "{hospital} গ্রহণ করেছে।" },
  // NEW (Bangla)
  "status.doctorWillSee": { en: "{doctor} will see you.", bn: "{doctor} আপনাদের দেখবেন।" },
  "status.goNow": { en: "Go to {hospital} now.", bn: "এখনই রওনা দিন: {hospital}" },
  "status.holdUntil": { en: "Your bed is held for", bn: "আপনার বেড ধরে রাখা আছে আরও" },
  "status.arrived": { en: "Patient arrived at {hospital}", bn: "রোগী পৌঁছেছেন: {hospital}" },
  // NEW (Bangla): a small line at the bottom of step 4 while a danger case is asking.
  "status.red": { en: "Danger signs. Call 999 for an ambulance, and keep this page open.", bn: "বিপদের লক্ষণ আছে। অ্যাম্বুলেন্সের জন্য ৯৯৯-এ কল করুন, আর এই পেজটি খোলা রাখুন।" },
  // NEW (Bangla): a Critical case after a hospital accepted.
  "status.redAccepted": {
    en: "Still an emergency. Keep up first aid, and call 999 if they get worse.",
    bn: "এখনও জরুরি অবস্থা। প্রাথমিক চিকিৎসা চালিয়ে যান, আর অবস্থা খারাপ হলে ৯৯৯-এ কল করুন।",
  },
  "status.nearestEr": { en: "Nearest emergency room", bn: "সবচেয়ে কাছের জরুরি বিভাগ" },
  "status.hospitals": { en: "Hospitals asked", bn: "যেসব হাসপাতালকে জিজ্ঞেস করা হয়েছে" },
  "status.req.waiting": { en: "Waiting for an answer", bn: "উত্তরের অপেক্ষা" },
  "status.req.accepted": { en: "Accepted", bn: "গ্রহণ করেছে" },
  "status.req.redirected": { en: "Can't take: {reason}", bn: "নিতে পারবে না: {reason}" },
  "status.req.timed_out": { en: "No answer in time", bn: "সময়মতো উত্তর দেয়নি" },
  "status.req.withdrawn": { en: "No longer needed", bn: "আর দরকার নেই" },
  "status.travel": { en: "{time} away · {km}", bn: "{time} দূরে · {km}" },
  "status.cost": { en: "Deposit {deposit} · usually {min} to {max}", bn: "জামানত {deposit} · সাধারণত {min} থেকে {max}" },
  "status.cost.none": { en: "Prices not published", bn: "দাম প্রকাশ করেনি" },
  "status.lacks": { en: "Lacks: {items}", bn: "নেই: {items}" },
  "status.blood": { en: "{group} blood: {label} ({exact} {group}, {compatible} compatible)", bn: "{group} রক্ত: {label} ({exact}টি {group}, {compatible}টি মানানসই)" },
  "status.bloodUnknown": { en: "Blood: {label} ({compatible} O- bags)", bn: "রক্ত: {label} ({compatible}টি O- ব্যাগ)" },
  "status.checked": { en: "checked {ago}", bn: "দেখা হয়েছে {ago}" },
  "status.ago.now": { en: "just now", bn: "এইমাত্র" },
  "status.ago.min": { en: "{n} min ago", bn: "{n} মিনিট আগে" },
  "status.ago.h": { en: "{n} h ago", bn: "{n} ঘণ্টা আগে" },
  "stock.Available": { en: "Available", bn: "আছে" },
  "stock.Limited": { en: "Limited", bn: "অল্প আছে" },
  "stock.None": { en: "None", bn: "নেই" },
  "status.bloodBank": { en: "Call blood bank", bn: "ব্লাড ব্যাংকে কল" },
  "status.donors": { en: "Ask nearby donors", bn: "কাছের রক্তদাতাদের জানান" },
  "status.donors.soon": { en: "Asking donors is coming soon. Don't wait: go to the hospital now.", bn: "রক্তদাতাদের জানানো শীঘ্রই আসছে। অপেক্ষা করবেন না: এখনই হাসপাতালে যান।" },
  "status.tip": { en: "While you wait", bn: "অপেক্ষার সময় যা করবেন" },
  "aid.from": {
    en: "First aid from {sources} guides. Draft, awaiting review by our doctors.",
    bn: "প্রাথমিক চিকিৎসা {sources}-এর নির্দেশিকা থেকে। খসড়া, আমাদের ডাক্তারদের যাচাইয়ের অপেক্ষায়।",
  },
  "aid.and": { en: " and ", bn: " ও " },
  // NEW (Bangla)
  "aid.ifPressureFails": { en: "If the bleeding doesn't stop with firm pressure", bn: "জোরে চাপ দিয়েও রক্তপাত না থামলে" },
  "status.newRequest": { en: "Report another emergency", bn: "নতুন জরুরি অবস্থা জানান" },
  "status.notFound": { en: "We couldn't find this request.", bn: "এই অনুরোধটি খুঁজে পাওয়া যায়নি।" },
  "status.live": { en: "Live", bn: "লাইভ" },
  // NEW
  // NEW: the hospital asking for the blood group
  "groupAsk.new": { en: "New", bn: "নতুন" },
  "groupAsk.title": { en: "The hospital is asking for the patient's blood group", bn: "হাসপাতাল রোগীর রক্তের গ্রুপ জানতে চাইছে" },
  "groupAsk.who": { en: "Asked by {hospital}, {ago}", bn: "{hospital} জানতে চেয়েছে, {ago}" },
  "groupAsk.tap": { en: "Tap it if you know it. They will get it at once.", bn: "জানলে ট্যাপ করুন। তারা সাথে সাথে পাবে।" },
  "groupAsk.note": {
    en: "If you don't know, tap Don't know. The hospital will test the blood when you arrive, so don't wait.",
    bn: "না জানলে “জানি না” ট্যাপ করুন। পৌঁছানোর পর হাসপাতাল রক্ত পরীক্ষা করবে, তাই অপেক্ষা করবেন না।",
  },
  "groupAsk.sent": { en: "Sent to the hospital: {group}", bn: "হাসপাতালে পাঠানো হয়েছে: {group}" },
  "groupAsk.failed": { en: "Couldn't send it. Check the internet and tap again.", bn: "পাঠানো যায়নি। ইন্টারনেট দেখে আবার ট্যাপ করুন।" },
  // NEW: why each hospital is on the list, Back and Cancel
  "reason.nearest": { en: "Nearest", bn: "সবচেয়ে কাছে" },
  "reason.beds": { en: "More free beds", bn: "বেশি খালি শয্যা" },
  "reason.er": { en: "Quieter ER", bn: "জরুরি বিভাগে ভিড় কম" },
  "reason.next_nearest": { en: "Next nearest", bn: "পরের নিকটতম" },
  "back.asking": { en: "Your request is still running: hospitals are still being asked.", bn: "আপনার অনুরোধ এখনো চলছে: হাসপাতালগুলোকে এখনো জিজ্ঞেস করা হচ্ছে।" },
  "back.accepted": { en: "Your request is still open: a hospital has accepted it.", bn: "আপনার অনুরোধ এখনো খোলা: একটি হাসপাতাল গ্রহণ করেছে।" },
  "back.open": { en: "Back to your request", bn: "আপনার অনুরোধে ফিরে যান" },
  // NEW (Bangla): starting a new request while one is still running.
  "new.sure": { en: "Cancel this request and report another emergency?", bn: "এই অনুরোধ বাতিল করে নতুন জরুরি অবস্থা জানাবেন?" },
  "new.asking": { en: "The hospitals will stop being asked for this one.", bn: "এই অনুরোধের জন্য হাসপাতালগুলোকে আর জিজ্ঞেস করা হবে না।" },
  "new.yes": { en: "Yes, cancel and start again", bn: "হ্যাঁ, বাতিল করে নতুন শুরু করুন" },
  "cancel.go": { en: "Cancel this request", bn: "এই অনুরোধ বাতিল করুন" },
  "cancel.sure": { en: "Are you sure?", bn: "আপনি কি নিশ্চিত?" },
  "cancel.asking": { en: "The hospitals will stop being asked.", bn: "হাসপাতালগুলোকে আর জিজ্ঞেস করা হবে না।" },
  "cancel.accepted": { en: "The hospital will give the bed it is holding to someone else.", bn: "হাসপাতাল যে শয্যা ধরে রেখেছে তা অন্য কাউকে দেবে।" },
  "cancel.yes": { en: "Yes, cancel it", bn: "হ্যাঁ, বাতিল করুন" },
  "cancel.no": { en: "No, keep it", bn: "না, চালু রাখুন" },
  "cancel.done": {
    en: "You cancelled this request. If someone is still in danger, call 999 or send a new request.",
    bn: "আপনি এই অনুরোধ বাতিল করেছেন। কেউ এখনো বিপদে থাকলে ৯৯৯-এ কল করুন বা নতুন অনুরোধ পাঠান।",
  },
  // NEW: live location
  // NEW: the road route and the demo ambulance; Bangla needs a native speaker's check.
  "road.line": { en: "By road: {km} · about {time} (estimate, no traffic)", bn: "সড়কপথে: {km} · প্রায় {time} (আনুমানিক, যানজট ধরা হয়নি)" },
  "road.none": { en: "No road route right now: the dashed line is a straight line.", bn: "এখন সড়কপথ পাওয়া যায়নি: ড্যাশ রেখাটি সোজা দূরত্ব।" },
  "amb.tag": { en: "DEMO", bn: "ডেমো" },
  "amb.left": { en: "Demo ambulance: {time} to the hospital", bn: "ডেমো অ্যাম্বুলেন্স: হাসপাতালে পৌঁছাতে {time}" },
  "amb.done": { en: "Demo ambulance: reached the hospital", bn: "ডেমো অ্যাম্বুলেন্স: হাসপাতালে পৌঁছেছে" },
  "amb.note": {
    en: "Simulated to show how tracking would look, sped up to at most {max} minutes. No real ambulance has been called. For one, call 999.",
    bn: "ট্র্যাকিং কেমন হবে তা দেখাতে এটি সাজানো, সর্বোচ্চ {max} মিনিটে দ্রুত চালানো। কোনো আসল অ্যাম্বুলেন্স ডাকা হয়নি। আসল অ্যাম্বুলেন্সের জন্য ৯৯৯-এ কল করুন।",
  },
  "status.mapLegendLive": { en: "Wine dot: you, moving live · White circle: {hospital}", bn: "লাল বিন্দু: আপনি, সরাসরি চলমান · সাদা বৃত্ত: {hospital}" },
  "live.sharing": { en: "Sharing your live location with {hospital}'s desk", bn: "{hospital}-এর ডেস্কের সাথে আপনার লাইভ লোকেশন শেয়ার হচ্ছে" },
  "live.until": { en: "They see you on their map until you arrive.", bn: "আপনি পৌঁছানো পর্যন্ত তারা মানচিত্রে আপনাকে দেখবে।" },
  "live.stop": { en: "Stop", bn: "বন্ধ করুন" },
  // NEW (Bangla): the family's answer to the hospital's ask for donors.
  "donors.coming": { en: "Donors are coming", bn: "দাতা আসছেন" },
  "donors.none": { en: "We can't find donors", bn: "দাতা পাচ্ছি না" },
  "donors.sentComing": { en: "Sent: the hospital knows donors are coming.", bn: "পাঠানো হয়েছে: হাসপাতাল জানে দাতা আসছেন।" },
  "donors.sentNone": { en: "Sent: the hospital knows you can't find donors. They will look for blood.", bn: "পাঠানো হয়েছে: হাসপাতাল জানে আপনি দাতা পাচ্ছেন না। তারা রক্ত খুঁজবে।" },
  "status.bloodAsk": {
    en: "{hospital} asks for {n} bags of {group} blood. Ask relatives or friends with this group to come and donate.",
    bn: "{hospital} {group} গ্রুপের {n} ব্যাগ রক্ত চেয়েছে। এই গ্রুপের আত্মীয় বা বন্ধুদের এসে রক্ত দিতে বলুন।",
  },
  "status.demoTimers": { en: "Demo mode: hospitals get 20 seconds instead of 3 minutes.", bn: "ডেমো মোড: হাসপাতাল ৩ মিনিটের বদলে ২০ সেকেন্ড পাচ্ছে।" },
  "missing.specialist": { en: "no {item} on duty", bn: "{item} ডিউটিতে নেই" },
  "missing.equipment": { en: "{item} not working", bn: "{item} কাজ করছে না" },
  "missing.bed": { en: "no free bed", bn: "খালি বেড নেই" },
  "missing.blood_bank": { en: "no blood bank", bn: "ব্লাড ব্যাংক নেই" },
  "missing.blood": { en: "no blood for group {item}", bn: "{item} গ্রুপের রক্ত নেই" },
  "missing.antivenom": { en: "no antivenom", bn: "অ্যান্টিভেনম নেই" },
} satisfies Record<string, Pair>;

export type TextKey = keyof typeof T;

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
/** Western digits to Bangla digits. */
export const bnDigits = (s: string | number) => String(s).replace(/\d/g, (d) => BN_DIGITS[Number(d)]!);
/** Bangla digits to Western digits (for phone numbers typed on a Bangla keyboard). */
export const asciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** A text in the chosen language, with {name} filled in; numbers become Bangla digits in Bangla. */
export function t(lang: Lang, key: TextKey, vars: Record<string, string | number> = {}): string {
  return T[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    if (v === undefined) return `{${k}}`;
    return lang === "bn" && typeof v === "number" ? bnDigits(v) : String(v);
  });
}

export const pick = (lang: Lang, p: Pair) => p[lang];

/**
 * A hospital's missing blood group as people read it: "AB+". Unknown counts as
 * O- (all the hospital can give). Older requests stored "AB_POS", so that is read too.
 */
export const missingBloodLabel = (item: string) =>
  item === "unknown" ? "O-" : item.replace(/_POS$/, "+").replace(/_NEG$/, "-");
