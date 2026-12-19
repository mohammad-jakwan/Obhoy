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
  "common.cancel": { en: "Cancel", bn: "বাতিল" },
  // NEW (Bangla)
  "common.yes": { en: "Yes", bn: "হ্যাঁ" },
  // NEW (Bangla)
  "common.no": { en: "No", bn: "না" },
  "common.back": { en: "All cases", bn: "সব কেস" },
  "common.updated": { en: "Updated {ago}", bn: "হালনাগাদ {ago}" },
  "common.readOnly": { en: "This comes from the hospital's record. Changing it from the desk comes later.", bn: "এটি হাসপাতালের রেকর্ড থেকে আসে। ডেস্ক থেকে বদলানোর ব্যবস্থা পরে আসবে।" },
  "common.language": { en: "Language", bn: "ভাষা" },

  "nav.overview": { en: "Overview", bn: "ওভারভিউ" },
  "nav.incoming": { en: "Incoming cases", bn: "আসা কেস" },
  "nav.beds": { en: "Beds", bn: "বেড" },
  "nav.blood": { en: "Blood bank", bn: "ব্লাড ব্যাংক" },
  "nav.doctors": { en: "Doctors and equipment", bn: "ডাক্তার ও যন্ত্রপাতি" },
  "nav.forecast": { en: "Forecast", bn: "পূর্বাভাস" },
  "nav.prices": { en: "Prices families see", bn: "পরিবার যে দাম দেখে" },
  "nav.settings": { en: "Settings", bn: "সেটিংস" },
  "nav.menu": { en: "Menu", bn: "মেনু" },
  "nav.bloodLow": { en: "Some blood is running low", bn: "কিছু রক্ত কমে আসছে" },
  "desk.duty": { en: "Duty desk · {name}", bn: "ডিউটি ডেস্ক · {name}" },

  "signin.title": { en: "Sign in to your hospital's desk", bn: "আপনার হাসপাতালের ডেস্কে সাইন ইন করুন" },
  "signin.email": { en: "Desk email", bn: "ডেস্কের ইমেইল" },
  "signin.password": { en: "Password", bn: "পাসওয়ার্ড" },
  "signin.go": { en: "Sign in", bn: "সাইন ইন" },
  "signin.wrong": { en: "Wrong email or password.", bn: "ইমেইল বা পাসওয়ার্ড ভুল।" },
  "signin.tooMany": { en: "Too many wrong passwords. Try again in {n} min.", bn: "অনেকবার ভুল পাসওয়ার্ড। {n} মিনিট পরে আবার চেষ্টা করুন।" },
  "signin.offline": { en: "Can't reach Obhoy. Check the internet and try again.", bn: "Obhoy-এর সাথে যোগাযোগ হচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।" },
  "signin.note": { en: "Each hospital has one desk sign-in. You see only your own hospital's patients.", bn: "প্রতিটি হাসপাতালের একটি ডেস্ক সাইন-ইন। আপনি শুধু নিজের হাসপাতালের রোগী দেখবেন।" },
  "signin.admin": { en: "This is an Obhoy Radar account. Sign in with a hospital desk account here.", bn: "এটি Obhoy Radar-এর অ্যাকাউন্ট। এখানে হাসপাতালের ডেস্ক অ্যাকাউন্ট দিয়ে সাইন ইন করুন।" },

  "sound.on": { en: "Sound on", bn: "শব্দ চালু" },
  // NEW (Bangla): the bell's dropdown panel.
  "bellp.title": { en: "Notifications", bn: "বিজ্ঞপ্তি" },
  "bellp.new": { en: "New case", bn: "নতুন কেস" },
  "bellp.blood": { en: "Family answered: blood group {group}", bn: "পরিবার জানিয়েছে: রক্তের গ্রুপ {group}" },
  "bellp.dontKnow": { en: "not known", bn: "জানা নেই" },
  "bellp.arrived": { en: "Family arrived", bn: "পরিবার পৌঁছেছে" },
  "bellp.donorAsk": { en: "Blood bank: donors asked for, {group}", bn: "ব্লাড ব্যাংক: দাতা চাওয়া হয়েছে, {group}" },
  "bellp.donorsComing": { en: "Family: donors are coming. Update the blood stock", bn: "পরিবার: দাতা আসছেন। রক্তের মজুত আপডেট করুন" },
  "bellp.donorsNone": { en: "Family: can't find donors", bn: "পরিবার: দাতা পাচ্ছেন না" },
  "bellp.empty": { en: "Nothing yet.", bn: "এখনো কিছু নেই।" },
  "bellp.unread": { en: "New", bn: "নতুন" },
  "bellp.open": { en: "Notifications: {n} new", bn: "বিজ্ঞপ্তি: {n}টি নতুন" },
  "sound.off": { en: "Sound off", bn: "শব্দ বন্ধ" },

  "stat.waiting": { en: "Waiting now", bn: "এখন অপেক্ষায়" },
  "stat.waitingSub": { en: "{c} critical, {s} serious, {t} stable", bn: "{c} সংকটাপন্ন, {s} গুরুতর, {t} স্থিতিশীল" },
  "stat.accepted": { en: "Accepted today", bn: "আজ গ্রহণ করা" },
  "stat.avg": { en: "Avg answer {time}", bn: "গড় উত্তর {time}" },
  "stat.avgNone": { en: "No case accepted yet today", bn: "আজ এখনো কোনো কেস গ্রহণ করা হয়নি" },
  "stat.beds": { en: "Free beds", bn: "খালি বেড" },
  "stat.bedsNone": { en: "No beds on record", bn: "কোনো বেডের তথ্য নেই" },
  "stat.blood": { en: "Blood running low", bn: "রক্ত কমে আসছে" },
  "stat.bloodLeft": { en: "Only {n} bags left", bn: "মাত্র {n} ব্যাগ বাকি" },
  "stat.bloodOneLeft": { en: "Only 1 bag left", bn: "মাত্র ১ ব্যাগ বাকি" },
  "stat.bloodEmpty": { en: "None left", bn: "একটিও নেই" },
  "stat.bloodOk": { en: "No group is low", bn: "কোনো গ্রুপ কম নেই" },
  "stat.bloodMore": { en: "{n} more groups low", bn: "আরও {n}টি গ্রুপ কম" },
  "dur.ms": { en: "{m} min {s} s", bn: "{m} মিনিট {s} সেকেন্ড" },
  "dur.s": { en: "{s} s", bn: "{s} সেকেন্ড" },

  "list.title": { en: "Incoming cases", bn: "আসা কেস" },
  "list.seeAll": { en: "See all", bn: "সব দেখুন" },
  "list.waiting": { en: "Waiting for your answer", bn: "আপনার উত্তরের অপেক্ষায়" },
  "list.coming": { en: "Coming to you", bn: "আপনার কাছে আসছে" },
  "list.earlier": { en: "Earlier", bn: "আগের" },
  "list.none": { en: "No case is waiting. New ones appear here at once, with a sound.", bn: "কোনো কেস অপেক্ষায় নেই। নতুন কেস সাথে সাথে এখানে আসবে, শব্দসহ।" },
  "list.pick": { en: "Choose a case to see it here.", bn: "এখানে দেখতে একটি কেস বেছে নিন।" },
  "list.new": { en: "New", bn: "নতুন" },
  "list.ago": { en: "{n} min ago", bn: "{n} মিনিট আগে" },
  "list.now": { en: "just now", bn: "এইমাত্র" },
  "list.hoursAgo": { en: "{n} h ago", bn: "{n} ঘণ্টা আগে" },
  "list.daysAgo": { en: "{n} days ago", bn: "{n} দিন আগে" },
  "row.left": { en: "left to answer", bn: "উত্তর দেওয়ার বাকি" },
  "row.leftFull": { en: "{time} left to answer", bn: "উত্তর দিতে {time} বাকি" },
  "row.holdLeft": { en: "bed held", bn: "বেড ধরা আছে" },
  "row.sent": { en: "sent {ago}", bn: "পাঠানো {ago}" },
  "row.signs": { en: "Yes to {n} danger signs", bn: "{n}টি বিপদের লক্ষণে হ্যাঁ" },
  "row.oneSign": { en: "Yes to 1 danger sign", bn: "১টি বিপদের লক্ষণে হ্যাঁ" },
  "row.noSigns": { en: "No danger signs", bn: "বিপদের লক্ষণ নেই" },

  "urg.red": { en: "Critical", bn: "সংকটাপন্ন" },
  "urg.amber": { en: "Serious", bn: "গুরুতর" },
  "urg.green": { en: "Stable", bn: "স্থিতিশীল" },
  "ai.said": { en: "AI said: {u}", bn: "AI বলেছে: {u}" },
  "ai.unsure": { en: "AI said: not sure", bn: "AI বলেছে: নিশ্চিত নয়" },
  "ai.net": { en: "Danger words in the family's message", bn: "পরিবারের বার্তায় বিপদের শব্দ" },
  "ai.emergency": { en: "emergency", bn: "জরুরি অবস্থা" },
  "ai.urgent": { en: "urgent", bn: "জরুরি" },
  "ai.routine": { en: "routine", bn: "সাধারণ" },
  "ai.general": { en: "general advice", bn: "সাধারণ পরামর্শ" },
  "ai.note": { en: "The label comes from the family's answers, not the AI.", bn: "লেবেল পরিবারের উত্তর থেকে, AI থেকে নয়।" },

  "case.familySaid": { en: "Family said", bn: "পরিবার বলেছে" },
  "case.familyExact": { en: "The family's own words", bn: "পরিবারের নিজের কথা" },
  "check.tag": { en: "Check", bn: "যাচাই" },
  // NEW
  "asked.tag": { en: "Family asked for hospital", bn: "পরিবার হাসপাতাল চেয়েছে" },
  "asked.title": {
    en: "Help said this may not be an emergency and offered the 16263 helpline or a clinic. The family chose a hospital.",
    bn: "Help বলেছিল এটি হয়তো জরুরি নয়, আর ১৬২৬৩ বা ক্লিনিকের কথা বলেছিল। পরিবার হাসপাতাল বেছে নিয়েছে।",
  },
  "check.title": { en: "Check this case", bn: "এই কেসটি যাচাই করুন" },
  "check.unsure": { en: "The AI was not sure, or could not read the words.", bn: "AI নিশ্চিত ছিল না, বা কথাগুলো পড়তে পারেনি।" },
  "check.other": { en: "The AI chose “other”: no type fitted.", bn: "AI “অন্য কিছু” বেছে নিয়েছে: কোনো ধরন মেলেনি।" },
  "check.clash": { en: "Danger words keep it critical, but the AI said {u}.", bn: "বিপদের শব্দের জন্য এটি সংকটাপন্ন, কিন্তু AI বলেছে: {u}।" },
  "check.words": { en: "Danger words: {words}", bn: "বিপদের শব্দ: {words}" },
  "check.aiWhy": { en: "AI's reason: {why}", bn: "AI-এর কারণ: {why}" },
  "check.denied": { en: "The family said “No” when asked if it is happening right now.", bn: "এখনই হচ্ছে কিনা জিজ্ঞেস করলে পরিবার “না” বলেছে।" },
  "change.go": { en: "Change", bn: "বদলান" },
  "change.title": { en: "Change the level or type", bn: "মাত্রা বা ধরন বদলান" },
  "change.level": { en: "Level", bn: "মাত্রা" },
  "change.type": { en: "Type", bn: "ধরন" },
  "change.reason": { en: "Reason (kept on the case)", bn: "কারণ (কেসে রাখা থাকবে)" },
  "change.save": { en: "Save change", bn: "পরিবর্তন সংরক্ষণ করুন" },
  "change.note": { en: "The family's screen and Radar update at once.", bn: "পরিবারের স্ক্রিন ও Radar সাথে সাথে বদলে যাবে।" },
  "change.r.call": { en: "Spoke to the family", bn: "পরিবারের সাথে কথা বলেছি" },
  "change.r.worse": { en: "Worse than the message says", bn: "বার্তার চেয়ে অবস্থা খারাপ" },
  "change.r.better": { en: "Better than the message says", bn: "বার্তার চেয়ে অবস্থা ভালো" },
  "change.r.type": { en: "Wrong type", bn: "ধরন ভুল ছিল" },
  "change.here": { en: "Changed by your desk at {time}: {from} → {to}. “{reason}”", bn: "আপনার ডেস্ক {time}-এ বদলেছে: {from} → {to}। “{reason}”" },
  "change.there": { en: "Changed by another hospital's desk at {time}: {from} → {to}. “{reason}”", bn: "অন্য হাসপাতালের ডেস্ক {time}-এ বদলেছে: {from} → {to}। “{reason}”" },
  "case.noWords": { en: "No words: they tapped “{type}”.", bn: "কোনো কথা লেখেননি: “{type}” বেছে নিয়েছেন।" },
  "case.why.red": { en: "Why critical", bn: "কেন সংকটাপন্ন" },
  "case.why.amber": { en: "Why serious", bn: "কেন গুরুতর" },
  "case.why.green": { en: "Why stable", bn: "কেন স্থিতিশীল" },
  "why.timeCritical": { en: "Time matters for this type, even without danger signs", bn: "বিপদের লক্ষণ না থাকলেও এই ধরনে সময় গুরুত্বপূর্ণ" },
  "why.skipped": { en: "A danger question was not answered", bn: "একটি বিপদের প্রশ্নের উত্তর দেওয়া হয়নি" },
  "why.none": { en: "No danger signs", bn: "বিপদের কোনো লক্ষণ নেই" },
  "case.needs": { en: "Needs", bn: "প্রয়োজন" },
  "needs.bed": { en: "{unit} bed", bn: "{unit} বেড" },
  "needs.blood": { en: "{group} blood", bn: "{group} রক্ত" },
  "needs.antivenom": { en: "antivenom", bn: "অ্যান্টিভেনম" },
  // NEW
  "needs.what": { en: "what the patient needs", bn: "রোগীর যা দরকার" },
  "case.distance": { en: "Distance", bn: "দূরত্ব" },
  "case.distanceValue": { en: "{km} · about {time}", bn: "{km} · প্রায় {time}" },
  "case.contact": { en: "Contact", bn: "যোগাযোগ" },
  "case.contactLater": { en: "Shown after you accept", bn: "গ্রহণ করার পর দেখা যাবে" },
  "case.contactClosed": { en: "Hidden: the case is closed", bn: "লুকানো: কেস বন্ধ" },
  "case.blood": { en: "Blood", bn: "রক্ত" },
  "case.bloodNone": { en: "Not given", bn: "জানানো হয়নি" },
  "group.ask": { en: "Ask for blood group", bn: "রক্তের গ্রুপ জানতে চান" },
  "group.asked": { en: "Asked the family at {time}. Waiting for their answer…", bn: "{time}-এ পরিবারকে জিজ্ঞেস করা হয়েছে। উত্তরের অপেক্ষা…" },
  "group.askedThere": { en: "Another hospital asked the family at {time}. Waiting for their answer…", bn: "{time}-এ অন্য হাসপাতাল পরিবারকে জিজ্ঞেস করেছে। উত্তরের অপেক্ষা…" },
  "group.answered": { en: "The family answered {group} at {time}", bn: "{time}-এ পরিবার জানিয়েছে: {group}" },
  "group.dontKnow": { en: "The family doesn't know the group ({time}). Test on arrival.", bn: "পরিবার গ্রুপ জানে না ({time})। পৌঁছানোর পর পরীক্ষা করুন।" },
  "case.bloodUnknown": { en: "Group unknown (counts O- only)", bn: "গ্রুপ অজানা (শুধু O- ধরা হয়)" },
  "case.bags": { en: "{n} compatible bags here: {label}", bn: "এখানে {n} ব্যাগ মেলে এমন রক্ত: {label}" },
  "case.lacks": { en: "You lack: {items}", bn: "আপনার নেই: {items}" },
  "case.lacksNote": { en: "No hospital nearby has everything, so you were asked anyway.", bn: "কাছের কোনো হাসপাতালে সব নেই, তাই তবুও আপনাকে জিজ্ঞেস করা হয়েছে।" },
  "case.round": { en: "Round {round} of 3 · rank {rank}", bn: "৩টির মধ্যে {round} নম্বর রাউন্ড · ক্রম {rank}" },
  "case.map": { en: "Map: the patient and your hospital", bn: "মানচিত্র: রোগী ও আপনার হাসপাতাল" },
  // NEW: needs a native speaker's check.
  "case.road": { en: "By road: {km} · about {time} (estimate, no traffic)", bn: "সড়কপথে: {km} · প্রায় {time} (আনুমানিক, যানজট ধরা হয়নি)" },
  "amb.tag": { en: "DEMO", bn: "ডেমো" },
  "amb.left": { en: "Simulated ambulance: {time} to you.", bn: "সাজানো অ্যাম্বুলেন্স: আপনার কাছে পৌঁছাতে {time}।" },
  "amb.done": { en: "Simulated ambulance: arrived.", bn: "সাজানো অ্যাম্বুলেন্স: পৌঁছেছে।" },
  "amb.note": { en: "Sped up for the demo; no real ambulance was called.", bn: "ডেমোর জন্য দ্রুত চালানো; কোনো আসল অ্যাম্বুলেন্স ডাকা হয়নি।" },
  "case.roadNone": { en: "No road route right now: the dashed line is a straight line.", bn: "এখন সড়কপথ পাওয়া যায়নি: ড্যাশ রেখাটি সোজা দূরত্ব।" },

  "accept.short": { en: "Accept", bn: "গ্রহণ" },
  "accept.go": { en: "Accept and hold bed", bn: "গ্রহণ করুন ও বেড ধরে রাখুন" },
  "accept.doctor": { en: "Doctor's name (the family sees it)", bn: "ডাক্তারের নাম (পরিবার দেখবে)" },
  "accept.confirm": { en: "Confirm accept", bn: "গ্রহণ নিশ্চিত করুন" },
  "accept.note": { en: "First hospital to accept gets the patient. A bed is held for 30 minutes.", bn: "যে হাসপাতাল আগে গ্রহণ করবে, রোগী সেখানে যাবে। ৩০ মিনিট একটি বেড ধরে রাখা হবে।" },
  "forward.short": { en: "Forward", bn: "অন্যত্র পাঠান" },
  "forward.reason": { en: "Reason (the family sees it)", bn: "কারণ (পরিবার দেখবে)" },
  // NEW (Bangla)
  "forward.note": { en: "Or type a short note (the family sees it as typed)", bn: "অথবা ছোট একটি নোট লিখুন (আপনি যেমন লিখবেন, পরিবার তেমনই দেখবে)" },
  "forward.go": { en: "Forward to the next hospital", bn: "পরের হাসপাতালে পাঠান" },
  // NEW
  "forward.done": { en: "Forwarded: the next hospital is being asked now.", bn: "পাঠানো হয়েছে: এখন পরের হাসপাতালকে জিজ্ঞেস করা হচ্ছে।" },
  // NEW
  "forward.doneNone": { en: "Forwarded. No other hospital is left to ask: the family is told to call 999.", bn: "পাঠানো হয়েছে। জিজ্ঞেস করার মতো আর কোনো হাসপাতাল নেই: পরিবারকে ৯৯৯-এ কল করতে বলা হয়েছে।" },

  "hold.title": { en: "Bed held for this patient", bn: "এই রোগীর জন্য বেড ধরে রাখা হয়েছে" },
  "hold.left": { en: "{time} left on the bed hold", bn: "বেড ধরে রাখার {time} বাকি" },
  "hold.ended": { en: "The 30-minute hold ended and the bed was freed. The patient may still come.", bn: "৩০ মিনিট শেষ, বেড ছেড়ে দেওয়া হয়েছে। রোগী তবুও আসতে পারেন।" },
  "hold.by": { en: "Accepted by {doctor}", bn: "{doctor} গ্রহণ করেছেন" },
  "arrived.go": { en: "Patient arrived", bn: "রোগী এসে গেছেন" },
  // NEW (Bangla)
  "arrived.ask": { en: "Mark as arrived?", bn: "রোগী এসেছেন বলে চিহ্নিত করবেন?" },
  "arrived.done": { en: "Patient arrived at {time}", bn: "রোগী {time}-এ এসেছেন" },

  "blood.title": { en: "Ask the family for blood donors", bn: "পরিবারকে রক্তদাতা আনতে বলুন" },
  "blood.note": { en: "The family sees this at once on their phone.", bn: "পরিবার সাথে সাথে ফোনে দেখবে।" },
  "blood.group": { en: "Group", bn: "গ্রুপ" },
  "blood.bags": { en: "Bags", bn: "ব্যাগ" },
  "blood.go": { en: "Ask for {n} bags of {group}", bn: "{group} গ্রুপের {n} ব্যাগ চান" },
  "blood.pickGroup": { en: "Choose the group", bn: "গ্রুপ বেছে নিন" },
  // NEW (Bangla): the family's answer to a donor ask, and what the desk does next.
  "blood.waiting": { en: "Waiting for the family's answer. You can ask again after they answer, or after 30 min.", bn: "পরিবারের উত্তরের অপেক্ষা। তারা উত্তর দিলে বা ৩০ মিনিট পরে আবার চাইতে পারবেন।" },
  "blood.replyComing": { en: "Family: donors are coming ({time})", bn: "পরিবার: দাতা আসছেন ({time})" },
  "blood.replyNone": { en: "Family: can't find donors ({time})", bn: "পরিবার: দাতা পাচ্ছেন না ({time})" },
  "blood.updateStock": { en: "When donors have given blood, update the blood stock.", bn: "দাতারা রক্ত দিলে রক্তের মজুত আপডেট করুন।" },
  "blood.updateStockNone": { en: "No donors: check the blood stock or call a blood bank.", bn: "দাতা নেই: রক্তের মজুত দেখুন বা ব্লাড ব্যাংকে ফোন করুন।" },
  "blood.openStock": { en: "Open blood bank", bn: "ব্লাড ব্যাংক খুলুন" },
  "bloodp.asks": { en: "Donor asks to families", bn: "পরিবারের কাছে দাতা চাওয়া" },
  "bloodp.askLine": { en: "{n} bags of {group}, asked at {time}", bn: "{time}-এ {group} গ্রুপের {n} ব্যাগ চাওয়া" },
  "bloodp.askWaiting": { en: "Waiting for the family", bn: "পরিবারের উত্তরের অপেক্ষা" },
  "blood.asked": { en: "Asked for {n} bags of {group} at {time}", bn: "{time}-এ {group} গ্রুপের {n} ব্যাগ চাওয়া হয়েছে" },

  "state.withdrawn": { en: "Another hospital took this patient.", bn: "অন্য হাসপাতাল এই রোগী নিয়েছে।" },
  "state.timed_out": { en: "Time ran out, so the request went to the next hospitals.", bn: "সময় শেষ, তাই অনুরোধ পরের হাসপাতালে গেছে।" },
  "state.redirected": { en: "You forwarded it: {reason}", bn: "আপনি পাঠিয়ে দিয়েছেন: {reason}" },
  "case.mapLive": { en: "Wine dot: the family's phone, moving live (last point {time}).", bn: "লাল বিন্দু: পরিবারের ফোন, সরাসরি চলমান (শেষ অবস্থান {time})।" },
  "state.cancelled": { en: "The family cancelled this request.", bn: "পরিবার এই অনুরোধ বাতিল করেছে।" },
  "state.closed": { en: "This case is closed.", bn: "এই কেস বন্ধ।" },

  "err.already_taken": { en: "Another hospital has already taken this patient.", bn: "অন্য হাসপাতাল ইতিমধ্যে এই রোগী নিয়েছে।" },
  "err.timed_out": { en: "Time ran out for this request.", bn: "এই অনুরোধের সময় শেষ।" },
  "err.not_waiting": { en: "This request is no longer open.", bn: "এই অনুরোধ আর খোলা নেই।" },
  "err.generic": { en: "That didn't work. Try again.", bn: "হয়নি। আবার চেষ্টা করুন।" },
  "err.unchanged": { en: "Choose a different level or type.", bn: "অন্য মাত্রা বা ধরন বেছে নিন।" },
  "err.not_open": { en: "Your hospital no longer has this case.", bn: "এই কেস আর আপনার হাসপাতালের কাছে নেই।" },
  "err.group_known": { en: "The family has already given the blood group.", bn: "পরিবার ইতিমধ্যে রক্তের গ্রুপ জানিয়েছে।" },
  // NEW (Bangla)
  "err.closed": { en: "This case has ended (the family may have cancelled).", bn: "এই কেস শেষ হয়ে গেছে (পরিবার হয়তো বাতিল করেছে)।" },
  // NEW (Bangla)
  "err.not_accepted": { en: "Only the hospital that took the patient can do this.", bn: "শুধু যে হাসপাতাল রোগী নিয়েছে সেটাই এটা করতে পারবে।" },
  // NEW (Bangla)
  "err.group_needed": { en: "Choose the blood group first.", bn: "আগে রক্তের গ্রুপ বেছে নিন।" },
  // NEW
  "accept.refused": {
    en: "Can't accept: {items} not available any more. Forward the case to the next hospital.",
    bn: "গ্রহণ করা যাচ্ছে না: {items} আর নেই। কেসটি পরের হাসপাতালে পাঠান।",
  },
  // NEW
  "accept.forwardInstead": { en: "Forward instead", bn: "বরং অন্যত্র পাঠান" },
  "err.load": { en: "Couldn't load this page. It will try again.", bn: "এই পাতা আনা যায়নি। আবার চেষ্টা করবে।" },

  "beds.unit": { en: "Unit", bn: "ইউনিট" },
  "beds.free": { en: "Free", bn: "খালি" },
  "beds.total": { en: "Total", bn: "মোট" },
  "beds.freeOf": { en: "{free} of {total} free", bn: "{total}টির মধ্যে {free}টি খালি" },
  "beds.note": {
    en: "Families, the matching and Obhoy Radar see these numbers. Change a count and save, or confirm them if nothing has changed, so Radar knows they are current.",
    bn: "পরিবার, হাসপাতাল খোঁজার হিসাব ও Obhoy Radar এই সংখ্যা দেখে। সংখ্যা বদলে সংরক্ষণ করুন, কিছু না বদলালে নিশ্চিত করুন, যাতে Radar জানে সংখ্যাগুলো হালনাগাদ।",
  },
  "beds.freeIn": { en: "Free beds in {unit}", bn: "{unit}-এ খালি বেড" },
  "beds.save": { en: "Save beds", bn: "বেড সংরক্ষণ করুন" },
  "beds.confirm": { en: "Confirm beds", bn: "বেড নিশ্চিত করুন" },
  "beds.saved": { en: "Beds saved. Radar shows them now.", bn: "বেড সংরক্ষণ হয়েছে। Radar এখন তা দেখাচ্ছে।" },
  "mass.title": { en: "Mass casualty alert: {district}", bn: "গণ-হতাহতের সতর্কতা: {district}" },
  "mass.from": { en: "Raised by the national planning desk {ago}. Get ready for more patients than usual.", bn: "জাতীয় পরিকল্পনা ডেস্ক {ago} জানিয়েছে। স্বাভাবিকের চেয়ে বেশি রোগীর জন্য প্রস্তুত থাকুন।" },
  "beds.none": { en: "No units on record for this hospital.", bn: "এই হাসপাতালের কোনো ইউনিটের তথ্য নেই।" },

  "bloodp.title": { en: "Blood stock", bn: "রক্তের মজুত" },
  "bloodp.note": { en: "Families and the matching see these numbers. Change a count, then save.", bn: "পরিবার ও হাসপাতাল খোঁজার হিসাব এই সংখ্যা দেখে। সংখ্যা বদলে সংরক্ষণ করুন।" },
  "bloodp.bags": { en: "{n} bags", bn: "{n} ব্যাগ" },
  "bloodp.save": { en: "Save stock", bn: "মজুত সংরক্ষণ করুন" },
  "bloodp.saved": { en: "Stock saved.", bn: "মজুত সংরক্ষণ হয়েছে।" },
  "bloodp.unsaved": { en: "Not saved yet", bn: "এখনো সংরক্ষণ হয়নি" },
  "bloodp.antivenom": { en: "Antivenom", bn: "অ্যান্টিভেনম" },
  "bloodp.vials": { en: "{n} vials", bn: "{n} ভায়াল" },
  "bloodp.less": { en: "One less", bn: "একটি কম" },
  "bloodp.more": { en: "One more", bn: "একটি বেশি" },
  "stock.Available": { en: "Available", bn: "আছে" },
  "stock.Limited": { en: "Limited", bn: "অল্প আছে" },
  "stock.None": { en: "None", bn: "নেই" },

  "doc.doctors": { en: "Doctors", bn: "ডাক্তার" },
  "doc.equipment": { en: "Equipment", bn: "যন্ত্রপাতি" },
  "doc.on": { en: "On duty", bn: "ডিউটিতে" },
  "doc.off": { en: "Off duty", bn: "ডিউটিতে নেই" },
  "doc.working": { en: "Working", bn: "চালু" },
  "doc.broken": { en: "Not working", bn: "বন্ধ" },
  "doc.none": { en: "Nothing on record.", bn: "কোনো তথ্য নেই।" },
  "doc.count": { en: "{n} of {total}", bn: "{total}টির মধ্যে {n}টি" },
  // NEW
  "doc.named": { en: "Doctors at this hospital", bn: "এই হাসপাতালের ডাক্তার" },
  // NEW
  "doc.namedNone": { en: "No doctors listed yet.", bn: "এখনো কোনো ডাক্তারের নাম নেই।" },
  // NEW
  "doc.namedNotReady": { en: "The doctors list appears once the database update has run.", bn: "ডাটাবেস হালনাগাদ হলে ডাক্তারের তালিকা দেখা যাবে।" },
  // NEW
  "doc.specialty": { en: "Speciality", bn: "বিশেষত্ব" },
  // NEW
  "doc.specialists": { en: "Specialists on duty", bn: "ডিউটিতে বিশেষজ্ঞ" },
  // NEW
  "accept.pickDoctor": { en: "Doctor who will see the patient (optional)", bn: "যে ডাক্তার রোগী দেখবেন (ঐচ্ছিক)" },
  // NEW
  "accept.noDoctor": { en: "Not chosen yet", bn: "এখনো বাছাই হয়নি" },
  // NEW
  "accept.offDuty": { en: "Off duty", bn: "ডিউটিতে নেই" },

  "forecast.empty": { en: "No forecast yet", bn: "এখনো কোনো পূর্বাভাস নেই" },
  "forecast.body": {
    en: "A forecast of busy hours needs weeks of past cases at this hospital. It will appear here once there is enough history. Until then, nothing here is guessed.",
    bn: "ব্যস্ত সময়ের পূর্বাভাসের জন্য এই হাসপাতালের কয়েক সপ্তাহের পুরোনো কেস লাগে। যথেষ্ট তথ্য হলে এখানে দেখা যাবে। ততদিন এখানে কিছু অনুমান করে দেখানো হয় না।",
  },

  "prices.type": { en: "Emergency", bn: "জরুরি অবস্থা" },
  "prices.deposit": { en: "Deposit", bn: "জমা" },
  "prices.range": { en: "Usual cost", bn: "সাধারণ খরচ" },
  "prices.rangeValue": { en: "{min} to {max}", bn: "{min} থেকে {max}" },
  "prices.published": { en: "Families see these prices on their phone.", bn: "পরিবার ফোনে এই দাম দেখে।" },
  "prices.hidden": { en: "These prices are hidden from families.", bn: "এই দাম পরিবারের কাছে লুকানো।" },
  "prices.none": { en: "No prices on record for this hospital.", bn: "এই হাসপাতালের কোনো দামের তথ্য নেই।" },
  "prices.notSet": { en: "Not set", bn: "ঠিক করা নেই" },

  "settings.sound": { en: "Sound for new cases", bn: "নতুন কেসে শব্দ" },
  "settings.soundNote": { en: "A short chime plays when a new case arrives.", bn: "নতুন কেস এলে একটি ছোট শব্দ বাজে।" },
  "settings.test": { en: "Play the sound", bn: "শব্দ বাজিয়ে দেখুন" },
  "settings.doctor": { en: "Doctor's name used on Accept", bn: "গ্রহণে ব্যবহৃত ডাক্তারের নাম" },
  "settings.doctorNote": { en: "Filled in for you each time you accept. You can change it then too.", bn: "প্রতিবার গ্রহণের সময় নিজে থেকে বসে যায়। তখনও বদলাতে পারবেন।" },
  "settings.save": { en: "Save", bn: "সংরক্ষণ" },
  "settings.saved": { en: "Saved.", bn: "সংরক্ষণ হয়েছে।" },
  "settings.account": { en: "Desk account", bn: "ডেস্ক অ্যাকাউন্ট" },
  "settings.hospital": { en: "Hospital", bn: "হাসপাতাল" },
  "settings.signedInAs": { en: "Signed in as", bn: "সাইন ইন করা আছে" },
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

/** "3 min ago", "just now", "2 h ago" from an ISO time and the server's now. */
export function ago(lang: Lang, iso: string | null | undefined, now: number): string {
  if (!iso) return "";
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (!Number.isFinite(min)) return "";
  if (min < 1) return tt(lang, "list.now");
  if (min < 60) return tt(lang, "list.ago", { n: min });
  if (min < 48 * 60) return tt(lang, "list.hoursAgo", { n: Math.round(min / 60) });
  return tt(lang, "list.daysAgo", { n: Math.round(min / 1440) });
}

/** "1 min 40 s" from seconds. */
export function duration(lang: Lang, seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return s < 60 ? tt(lang, "dur.s", { s }) : tt(lang, "dur.ms", { m: Math.floor(s / 60), s: s % 60 });
}

/** "Tk 3,000" (Bangla digits in Bangla). */
export const taka = (lang: Lang, n: number) => num(lang, `Tk ${n.toLocaleString("en-US")}`);

/** 01000000101 → 01000-000101 (the handover's grouping). */
export const groupPhone = (p: string) => (p.length === 11 ? `${p.slice(0, 5)}-${p.slice(5)}` : p);

/**
 * The Bangla word for a time of day, as people say it: সকাল (4 am to noon),
 * দুপুর (noon to 3 pm), বিকাল (3 to 6 pm), সন্ধ্যা (6 to 8 pm), রাত (8 pm to
 * 4 am). Bangla never shows "AM" or "PM".
 */
export function bnDayPart(hour: number): string {
  if (hour >= 4 && hour < 12) return "সকাল";
  if (hour >= 12 && hour < 15) return "দুপুর";
  if (hour >= 15 && hour < 18) return "বিকাল";
  if (hour >= 18 && hour < 20) return "সন্ধ্যা";
  return "রাত";
}

/** "3:30 PM" in English, "বিকাল ৩:৩০" in Bangla; Dhaka time. Shared by the desk and Radar. */
export function clock12(lang: Lang, d: Date): string {
  if (lang === "en") return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Dhaka" }).format(d);
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Dhaka" }).formatToParts(d);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${bnDayPart(hour)} ${num(lang, `${hour % 12 || 12}:${minute}`)}`;
}

/** 14:05 in English; "দুপুর ২:০৫" in Bangla. Dhaka time. */
export function timeOfDay(lang: Lang, iso: string): string {
  if (lang === "bn") return clock12(lang, new Date(iso));
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Dhaka" }).format(new Date(iso));
}

/** "Fri 18 Dec · 3:30 AM" (Bangla: "শুক্র ১৮ ডিসে · রাত ৩:৩০"), in Dhaka time. */
export function deskDateTime(lang: Lang, ms: number): string {
  const d = new Date(ms);
  const locale = lang === "bn" ? "bn-BD" : "en-GB";
  const date = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Dhaka" }).format(d).replace(",", "");
  return `${date} · ${clock12(lang, d)}`;
}

/** Up to two initials from a name: "Merul emergency desk" → "ME". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}
