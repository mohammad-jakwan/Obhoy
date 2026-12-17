// Obhoy Triage texts in English and Bangla. The Bangla here is NEW (a draft
// awaiting a native speaker's check), except names reused from Obhoy Help.
import { bnDigits, type Lang } from "@/help/texts";

type Pair = { en: string; bn: string };

const T = {
  "app.name": { en: "Triage", bn: "ট্রায়াজ" },
  "app.tagline": { en: "Hospital emergency desk", bn: "হাসপাতালের জরুরি বিভাগের ডেস্ক" },
  "common.demo": { en: "Demo: all patients, hospitals and numbers are fictional.", bn: "ডেমো: সব রোগী, হাসপাতাল ও নম্বর কাল্পনিক।" },
  "common.signOut": { en: "Sign out", bn: "সাইন আউট" },
  "common.live": { en: "Live", bn: "লাইভ" },
  "common.reconnecting": { en: "Reconnecting…", bn: "আবার যুক্ত হচ্ছে…" },
  "common.min": { en: "{n} min", bn: "{n} মিনিট" },
  "common.km": { en: "{n} km", bn: "{n} কিমি" },
  "common.call": { en: "Call", bn: "কল করুন" },
  "common.cancel": { en: "Cancel", bn: "বাতিল" },
  "common.back": { en: "All cases", bn: "সব কেস" },

  "signin.title": { en: "Sign in to your hospital's desk", bn: "আপনার হাসপাতালের ডেস্কে সাইন ইন করুন" },
  "signin.email": { en: "Desk email", bn: "ডেস্কের ইমেইল" },
  "signin.password": { en: "Password", bn: "পাসওয়ার্ড" },
  "signin.go": { en: "Sign in", bn: "সাইন ইন" },
  "signin.wrong": { en: "Wrong email or password.", bn: "ইমেইল বা পাসওয়ার্ড ভুল।" },
  "signin.tooMany": { en: "Too many wrong passwords. Try again in {n} min.", bn: "অনেকবার ভুল পাসওয়ার্ড। {n} মিনিট পরে আবার চেষ্টা করুন।" },
  "signin.offline": { en: "Can't reach Obhoy. Check the internet and try again.", bn: "Obhoy-এর সাথে যোগাযোগ হচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।" },
  "signin.note": { en: "Each hospital has one desk sign-in. You see only your own hospital's patients.", bn: "প্রতিটি হাসপাতালের একটি ডেস্ক সাইন-ইন। আপনি শুধু নিজের হাসপাতালের রোগী দেখবেন।" },
  "signin.admin": { en: "This is an Obhoy Radar account. Sign in with a hospital desk account here.", bn: "এটি Obhoy Radar-এর অ্যাকাউন্ট। এখানে হাসপাতালের ডেস্ক অ্যাকাউন্ট দিয়ে সাইন ইন করুন।" },

  "bell.label": { en: "{n} new requests not opened", bn: "{n}টি নতুন অনুরোধ খোলা হয়নি" },
  "sound.on": { en: "Sound on", bn: "শব্দ চালু" },
  "sound.off": { en: "Sound off", bn: "শব্দ বন্ধ" },

  "list.waiting": { en: "Asking you now", bn: "এখন আপনাকে জিজ্ঞেস করছে" },
  "list.coming": { en: "Coming to you", bn: "আপনার কাছে আসছে" },
  "list.earlier": { en: "Earlier", bn: "আগের" },
  "list.none": { en: "No requests right now. New ones appear here at once, with a sound.", bn: "এখন কোনো অনুরোধ নেই। নতুন অনুরোধ সাথে সাথে এখানে আসবে, শব্দসহ।" },
  "list.pick": { en: "Choose a case on the left.", bn: "বাঁ পাশ থেকে একটি কেস বেছে নিন।" },
  "list.new": { en: "New", bn: "নতুন" },
  "list.ago": { en: "{n} min ago", bn: "{n} মিনিট আগে" },
  "list.now": { en: "just now", bn: "এইমাত্র" },
  "answer.left": { en: "{time} left to answer", bn: "উত্তর দিতে {time} বাকি" },

  "level.red": { en: "Danger sign", bn: "বিপদের লক্ষণ" },
  "level.amber": { en: "Urgent", bn: "জরুরি" },
  "level.green": { en: "No danger sign", bn: "বিপদের লক্ষণ নেই" },
  "level.redNote": { en: "The family said yes to a danger sign. They were told to call 999 too.", bn: "পরিবার বিপদের লক্ষণে হ্যাঁ বলেছে। তাদের ৯৯৯-এ কল করতেও বলা হয়েছে।" },
  "ai.said": { en: "AI said: {u}", bn: "AI বলেছে: {u}" },
  "ai.unsure": { en: "AI said: not sure", bn: "AI বলেছে: নিশ্চিত নয়" },
  "ai.net": { en: "Danger words in the family's message", bn: "পরিবারের বার্তায় বিপদের শব্দ" },
  "ai.emergency": { en: "emergency", bn: "জরুরি অবস্থা" },
  "ai.urgent": { en: "urgent", bn: "জরুরি" },
  "ai.routine": { en: "routine", bn: "সাধারণ" },
  "ai.general": { en: "general advice", bn: "সাধারণ পরামর্শ" },
  "ai.note": { en: "The level comes from the family's answers, not the AI.", bn: "লেভেল পরিবারের উত্তর থেকে, AI থেকে নয়।" },

  "case.words": { en: "Family's words", bn: "পরিবারের কথা" },
  "case.danger": { en: "Danger questions", bn: "বিপদের প্রশ্ন" },
  "case.yes": { en: "Yes", bn: "হ্যাঁ" },
  "case.no": { en: "No", bn: "না" },
  "case.blood": { en: "Blood group", bn: "রক্তের গ্রুপ" },
  "case.bloodUnknown": { en: "Family doesn't know (counts O- only)", bn: "পরিবার জানে না (শুধু O- ধরা হয়)" },
  "case.bags": { en: "You have {n} compatible bags: {label}", bn: "আপনার কাছে {n} ব্যাগ মেলে এমন রক্ত: {label}" },
  "case.lacks": { en: "You lack: {items}", bn: "আপনার নেই: {items}" },
  "case.lacksNote": { en: "No hospital nearby has everything, so you were asked anyway.", bn: "কাছের কোনো হাসপাতালে সব নেই, তাই তবুও আপনাকে জিজ্ঞেস করা হয়েছে।" },
  "case.phone": { en: "Family's number", bn: "পরিবারের নম্বর" },
  "case.phoneHidden": { en: "Shown only while the case is open.", bn: "শুধু কেস খোলা থাকা পর্যন্ত দেখা যায়।" },
  "case.from": { en: "From", bn: "কোথা থেকে" },
  "case.travel": { en: "{time} away · {km}", bn: "{time} দূরে · {km}" },
  "case.unit": { en: "Unit", bn: "ইউনিট" },
  "case.round": { en: "Round {round} of 3 · rank {rank}", bn: "৩টির মধ্যে {round} নম্বর রাউন্ড · ক্রম {rank}" },

  "accept.title": { en: "Take this patient", bn: "এই রোগী নিন" },
  "accept.doctor": { en: "Doctor's name", bn: "ডাক্তারের নাম" },
  "accept.doctorHint": { en: "The family sees this name.", bn: "পরিবার এই নাম দেখবে।" },
  "accept.go": { en: "Accept and hold a bed", bn: "গ্রহণ করুন ও বেড ধরে রাখুন" },
  "accept.note": { en: "First hospital to accept gets the patient. A bed is held for 30 minutes.", bn: "যে হাসপাতাল আগে গ্রহণ করবে, রোগী সেখানে যাবে। ৩০ মিনিট একটি বেড ধরে রাখা হবে।" },
  "forward.title": { en: "Can't take this patient?", bn: "এই রোগী নিতে পারছেন না?" },
  "forward.reason": { en: "Reason (the family sees it)", bn: "কারণ (পরিবার দেখবে)" },
  "forward.go": { en: "Forward to the next hospital", bn: "পরের হাসপাতালে পাঠান" },
  "forward.r.bed": { en: "No free bed", bn: "খালি বেড নেই" },
  "forward.r.doctor": { en: "Specialist not on duty", bn: "বিশেষজ্ঞ ডিউটিতে নেই" },
  "forward.r.equipment": { en: "Equipment not working", bn: "যন্ত্র কাজ করছে না" },
  "forward.r.blood": { en: "No matching blood", bn: "মেলে এমন রক্ত নেই" },
  "forward.r.full": { en: "Emergency room is full", bn: "জরুরি বিভাগ ভর্তি" },

  "hold.title": { en: "Bed held for this patient", bn: "এই রোগীর জন্য বেড ধরে রাখা হয়েছে" },
  "hold.left": { en: "Hold ends in", bn: "ধরে রাখার সময় শেষ হবে" },
  "hold.ended": { en: "The 30-minute hold ended and the bed was freed. The patient may still come.", bn: "৩০ মিনিট শেষ, বেড ছেড়ে দেওয়া হয়েছে। রোগী তবুও আসতে পারেন।" },
  "hold.by": { en: "Accepted by {doctor}", bn: "{doctor} গ্রহণ করেছেন" },
  "arrived.go": { en: "Patient arrived", bn: "রোগী এসে গেছেন" },
  "arrived.done": { en: "Patient arrived at {time}", bn: "রোগী {time}-এ এসেছেন" },

  "blood.title": { en: "Ask the family for blood donors", bn: "পরিবারকে রক্তদাতা আনতে বলুন" },
  "blood.note": { en: "The family sees this at once on their phone.", bn: "পরিবার সাথে সাথে ফোনে দেখবে।" },
  "blood.group": { en: "Group", bn: "গ্রুপ" },
  "blood.bags": { en: "Bags", bn: "ব্যাগ" },
  "blood.go": { en: "Ask for {n} bags of {group}", bn: "{group} গ্রুপের {n} ব্যাগ চান" },
  "blood.pickGroup": { en: "Choose the group", bn: "গ্রুপ বেছে নিন" },
  "blood.asked": { en: "Asked for {n} bags of {group} at {time}", bn: "{time}-এ {group} গ্রুপের {n} ব্যাগ চাওয়া হয়েছে" },

  "state.withdrawn": { en: "Another hospital took this patient.", bn: "অন্য হাসপাতাল এই রোগী নিয়েছে।" },
  "state.timed_out": { en: "Time ran out, so the request went to the next hospitals.", bn: "সময় শেষ, তাই অনুরোধ পরের হাসপাতালে গেছে।" },
  "state.redirected": { en: "You forwarded it: {reason}", bn: "আপনি পাঠিয়ে দিয়েছেন: {reason}" },
  "state.closed": { en: "This case is closed.", bn: "এই কেস বন্ধ।" },

  "err.already_taken": { en: "Another hospital has already taken this patient.", bn: "অন্য হাসপাতাল ইতিমধ্যে এই রোগী নিয়েছে।" },
  "err.timed_out": { en: "Time ran out for this request.", bn: "এই অনুরোধের সময় শেষ।" },
  "err.not_waiting": { en: "This request is no longer open.", bn: "এই অনুরোধ আর খোলা নেই।" },
  "err.generic": { en: "That didn't work. Try again.", bn: "হয়নি। আবার চেষ্টা করুন।" },
} satisfies Record<string, Pair>;

export type TriageKey = keyof typeof T;

export function tt(lang: Lang, key: TriageKey, vars: Record<string, string | number> = {}): string {
  return T[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    if (v === undefined) return `{${k}}`;
    return lang === "bn" && typeof v === "number" ? bnDigits(v) : String(v);
  });
}

export const num = (lang: Lang, n: number | string) => (lang === "bn" ? bnDigits(n) : String(n));

/** m:ss, never below zero ("–:––" if the time is unknown). */
export function clock(lang: Lang, ms: number): string {
  if (!Number.isFinite(ms)) return "–:––";
  const s = Math.max(0, Math.round(ms / 1000));
  return num(lang, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
}

/** 01000000101 → 01000-000101 (the handover's grouping). */
export const groupPhone = (p: string) => (p.length === 11 ? `${p.slice(0, 5)}-${p.slice(5)}` : p);

export function timeOfDay(lang: Lang, iso: string): string {
  const d = new Date(iso);
  return num(lang, `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`);
}
