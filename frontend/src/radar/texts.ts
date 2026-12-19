// Obhoy Radar texts in English and Bangla. The Bangla here is NEW (a draft
// awaiting a native speaker's check). Shared helpers come from the Triage desk.
import { bnDigits, type Lang } from "@/help/texts";

export { ago, clock12, deskDateTime, initials, num, timeOfDay } from "@/triage/texts";

type Pair = { en: string; bn: string };

const T = {
  "app.name": { en: "Radar", bn: "রাডার" },
  "common.demoData": { en: "Demo data", bn: "ডেমো ডেটা" },
  "common.demoNote": { en: "Demo: the hospitals marked Demo and their history are fictional.", bn: "ডেমো: 'ডেমো' চিহ্নিত হাসপাতাল ও তাদের ইতিহাস কাল্পনিক।" },
  "common.signOut": { en: "Sign out", bn: "সাইন আউট" },
  "common.live": { en: "Live", bn: "লাইভ" },
  "common.reconnecting": { en: "Reconnecting…", bn: "আবার যুক্ত হচ্ছে…" },
  "common.cancel": { en: "Cancel", bn: "বাতিল" },
  "common.close": { en: "Close", bn: "বন্ধ" },
  "common.language": { en: "Language", bn: "ভাষা" },
  "common.soon": { en: "Soon", bn: "শীঘ্রই" },
  "common.km": { en: "{n} km", bn: "{n} কিমি" },
  "common.loading": { en: "Loading…", bn: "লোড হচ্ছে…" },
  "common.error": { en: "Couldn't load Radar. Check the internet; it tries again on its own.", bn: "Radar লোড করা গেল না। ইন্টারনেট দেখুন; নিজে থেকে আবার চেষ্টা করবে।" },
  "common.menu": { en: "Menu", bn: "মেনু" },

  "nav.overview": { en: "Overview", bn: "ওভারভিউ" },
  "nav.map": { en: "Country map", bn: "দেশের মানচিত্র" },
  "nav.forecast": { en: "Forecast", bn: "পূর্বাভাস" },
  "nav.hospitals": { en: "Hospitals", bn: "হাসপাতাল" },
  "nav.plan": { en: "Plan a fix", bn: "সমাধানের পরিকল্পনা" },
  "nav.settings": { en: "Settings", bn: "সেটিংস" },
  "desk.title": { en: "National planning desk", bn: "জাতীয় পরিকল্পনা ডেস্ক" },
  "desk.planner": { en: "Planner · {name}", bn: "পরিকল্পনাকারী · {name}" },

  "signin.title": { en: "Sign in to Obhoy Radar", bn: "Obhoy Radar-এ সাইন ইন করুন" },
  "signin.note": { en: "For health planners. Radar shows hospitals' ICU beds and emergencies, counted together; never a patient.", bn: "স্বাস্থ্য পরিকল্পনাকারীদের জন্য। Radar হাসপাতালের আইসিইউ বেড ও জরুরি অবস্থার সম্মিলিত হিসাব দেখায়; কোনো রোগীকে নয়।" },
  "signin.email": { en: "Planner email", bn: "পরিকল্পনাকারীর ইমেইল" },
  "signin.password": { en: "Password", bn: "পাসওয়ার্ড" },
  "signin.go": { en: "Sign in", bn: "সাইন ইন" },
  "signin.wrong": { en: "Wrong email or password.", bn: "ইমেইল বা পাসওয়ার্ড ভুল।" },
  "signin.tooMany": { en: "Too many wrong passwords. Try again in {n} min.", bn: "অনেকবার ভুল পাসওয়ার্ড। {n} মিনিট পরে আবার চেষ্টা করুন।" },
  "signin.offline": { en: "Can't reach Obhoy. Check the internet and try again.", bn: "Obhoy-এর সাথে যোগাযোগ হচ্ছে না। ইন্টারনেট দেখে আবার চেষ্টা করুন।" },
  "signin.staff": { en: "This is a hospital desk account. Radar is for planners only; the desk is at /triage.", bn: "এটি হাসপাতালের ডেস্ক অ্যাকাউন্ট। Radar শুধু পরিকল্পনাকারীদের জন্য; ডেস্ক /triage-এ।" },

  "top.search": { en: "Search a district or hospital", bn: "জেলা বা হাসপাতাল খুঁজুন" },
  "top.noMatch": { en: "Nothing matches", bn: "কিছু মেলেনি" },
  "top.bell": { en: "{n} new: emergencies not placed or alerts. Open them", bn: "{n}টি নতুন: জায়গা না পাওয়া জরুরি অবস্থা বা সতর্কতা। খুলুন" },
  "top.district": { en: "District", bn: "জেলা" },
  "top.hospital": { en: "Hospital", bn: "হাসপাতাল" },

  "tab.icu": { en: "ICU beds", bn: "আইসিইউ বেড" },
  "tab.doctors": { en: "Doctors on duty", bn: "দায়িত্বে ডাক্তার" },
  "tab.ambulances": { en: "Ambulances", bn: "অ্যাম্বুলেন্স" },
  "act.print": { en: "Print or save as PDF", bn: "প্রিন্ট বা পিডিএফ" },
  "act.mass": { en: "Mass casualty", bn: "গণ-হতাহত" },

  "card.short": { en: "ICU beds short, nationwide", bn: "দেশজুড়ে আইসিইউ বেডের ঘাটতি" },
  "card.coverage": { en: "Data coverage", bn: "তথ্যের আওতা" },
  "card.unplaced": { en: "Emergencies Obhoy couldn't place, 7 days", bn: "Obhoy যে জরুরি অবস্থার জায়গা পায়নি, ৭ দিন" },
  // NEW
  "card.calm": { en: "Calm cases sent to 16263 or a clinic, 7 days", bn: "১৬২৬৩ বা ক্লিনিকে পাঠানো কম জরুরি কেস, ৭ দিন" },
  "card.calmSplit": { en: "{h} called 16263 · {c} to a clinic", bn: "১৬২৬৩-এ ফোন {h} · ক্লিনিকে {c}" },
  "card.calmWhy": { en: "Load taken off hospitals: real families only, never demo.", bn: "হাসপাতালের চাপ কমেছে: শুধু আসল পরিবার, ডেমো নয়।" },
  "card.calmNotReady": { en: "Starts counting after the database update.", bn: "ডেটাবেস আপডেটের পর গোনা শুরু হবে।" },
  "card.onLastWeek": { en: "{n} on last week", bn: "গত সপ্তাহের চেয়ে {n}" },
  "card.sameAsLastWeek": { en: "same as last week", bn: "গত সপ্তাহের সমান" },
  "card.weeksAgo": { en: "4 weeks ago", bn: "৪ সপ্তাহ আগে" },
  "card.now": { en: "now", bn: "এখন" },
  "card.trend": { en: "ICU beds short each week for 4 weeks: {list}", bn: "৪ সপ্তাহে প্রতি সপ্তাহের ঘাটতি: {list}" },
  "cov.high": { en: "High", bn: "বেশি" },
  "cov.medium": { en: "Medium", bn: "মাঝারি" },
  "cov.low": { en: "Low", bn: "কম" },
  "cov.reporting": { en: "{r} of {t} hospitals reporting", bn: "{t}টির মধ্যে {r}টি হাসপাতাল তথ্য দিচ্ছে" },
  "cov.detail": { en: "{pct}% · updated {time}", bn: "{pct}% · হালনাগাদ {time}" },
  "cov.line": { en: "Data coverage: {band}", bn: "তথ্যের আওতা: {band}" },
  "cov.short": { en: "{r} of {t} hospitals · updated {time}", bn: "{t}টির মধ্যে {r}টি হাসপাতাল · হালনাগাদ {time}" },
  "cov.explain": { en: "Reporting: beds updated in the last 24 hours. High is 80% or more, Medium 50 to 79%, Low under 50%.", bn: "তথ্য দিচ্ছে: গত ২৪ ঘণ্টায় বেড হালনাগাদ। ৮০% বা বেশি হলে বেশি, ৫০–৭৯% মাঝারি, ৫০%-এর কম হলে কম।" },

  "tiles.title": { en: "ICU beds short by district", bn: "জেলাভিত্তিক আইসিইউ বেডের ঘাটতি" },
  "tiles.division": { en: "{name} division", bn: "{name} বিভাগ" },
  "tiles.pick": { en: "Division", bn: "বিভাগ" },
  "tiles.short1": { en: "bed short", bn: "বেড ঘাটতি" },
  "tiles.shortN": { en: "beds short", bn: "বেড ঘাটতি" },
  "tiles.noData": { en: "No data", bn: "তথ্য নেই" },
  "tiles.noDataNote": { en: "nothing reported in 24 h", bn: "২৪ ঘণ্টায় কোনো তথ্য নেই" },
  "tiles.up": { en: "▲{n} on last week", bn: "▲গত সপ্তাহের চেয়ে {n}" },
  "tiles.down": { en: "▼{n} on last week", bn: "▼গত সপ্তাহের চেয়ে {n}" },
  "tiles.full": { en: "ICU 90%+ full", bn: "আইসিইউ ৯০%+ ভর্তি" },
  "tiles.mass": { en: "Mass casualty", bn: "গণ-হতাহত" },
  "tiles.label": { en: "{name}: {short}. {extra}", bn: "{name}: {short}। {extra}" },
  "legend.0": { en: "0", bn: "০" },
  "legend.1": { en: "1 to 4", bn: "১ থেকে ৪" },
  "legend.5": { en: "5 to 7", bn: "৫ থেকে ৭" },
  "legend.8": { en: "8 or more", bn: "৮ বা বেশি" },
  "legend.none": { en: "No data", bn: "তথ্য নেই" },
  "legend.full": { en: "ICU over 90% full", bn: "আইসিইউ ৯০%-এর বেশি ভর্তি" },
  "legend.title": { en: "ICU beds short", bn: "আইসিইউ বেডের ঘাটতি" },
  "foot.formula": { en: "Shortfall = expected ICU need from the last 28 days, minus ICU beds available.", bn: "ঘাটতি = গত ২৮ দিনের হিসাবে প্রত্যাশিত আইসিইউ প্রয়োজন, বাদ খালি আইসিইউ বেড।" },
  "foot.sources": { en: "Sources", bn: "উৎস" },
  "foot.sourcesText": {
    en: "ICU beds: what each hospital's desk saves on Obhoy Triage. Need and couldn't place: emergencies sent through Obhoy Help. Emergencies that can need an ICU bed: injury, heart, stroke, burns, snakebite, poisoning, breathing trouble. District boundaries: BBS / OCHA ROAP via geoBoundaries (CC BY 3.0 IGO). Map: © OpenStreetMap contributors.",
    bn: "আইসিইউ বেড: প্রতিটি হাসপাতালের ডেস্ক Obhoy Triage-এ যা সংরক্ষণ করে। প্রয়োজন ও জায়গা না পাওয়া: Obhoy Help দিয়ে পাঠানো জরুরি অবস্থা। যেসব জরুরি অবস্থায় আইসিইউ লাগতে পারে: আঘাত, হৃদ্‌রোগ, স্ট্রোক, পোড়া, সাপে কাটা, বিষক্রিয়া, শ্বাসকষ্ট। জেলার সীমানা: BBS / OCHA ROAP, geoBoundaries (CC BY 3.0 IGO)। মানচিত্র: © OpenStreetMap contributors।",
  },
  "foot.demo": { en: "Demo data: the hospitals marked Demo and the history before today are fictional; real desks' beds and real Help cases are added in.", bn: "ডেমো ডেটা: 'ডেমো' চিহ্নিত হাসপাতাল ও আজকের আগের ইতিহাস কাল্পনিক; আসল ডেস্কের বেড ও আসল Help কেস যোগ করা আছে।" },

  "support.title": { en: "Where to add support", bn: "কোথায় সহায়তা দরকার" },
  "support.add": { en: "Add {n} ICU beds within {w} weeks", bn: "{w} সপ্তাহের মধ্যে {n}টি আইসিইউ বেড যোগ করুন" },
  "support.add1": { en: "Add 1 ICU bed within {w} weeks", bn: "{w} সপ্তাহের মধ্যে ১টি আইসিইউ বেড যোগ করুন" },
  "support.send": { en: "Until then, send to {name} ({n} to spare)", bn: "ততদিন {name}-এ পাঠান ({n}টি বাড়তি)" },
  "support.none": { en: "No district is short of ICU beds right now.", bn: "এখন কোনো জেলায় আইসিইউ বেডের ঘাটতি নেই।" },

  "district.title": { en: "{name} district", bn: "{name} জেলা" },
  "district.badge": { en: "{n} beds short", bn: "{n} বেড ঘাটতি" },
  "district.badge1": { en: "1 bed short", bn: "১ বেড ঘাটতি" },
  "district.badge0": { en: "No shortfall", bn: "ঘাটতি নেই" },
  "district.stats": { en: "Need {need} · Free {free}", bn: "প্রয়োজন {need} · খালি {free}" },
  "district.full": { en: "ICU {pct}% full", bn: "আইসিইউ {pct}% ভর্তি" },
  "district.freeOf": { en: "{free} of {total} free", bn: "{total}টির মধ্যে {free}টি খালি" },
  "district.noIcu": { en: "No ICU", bn: "আইসিইউ নেই" },
  "district.all": { en: "All {n} hospitals", bn: "সব {n}টি হাসপাতাল" },
  "district.none": { en: "No hospital on record here.", bn: "এখানে কোনো হাসপাতালের তথ্য নেই।" },
  "district.noData": { en: "No hospital here updated its beds in 24 hours, so there is no shortfall figure.", bn: "২৪ ঘণ্টায় এখানকার কোনো হাসপাতাল বেড হালনাগাদ করেনি, তাই ঘাটতির হিসাব নেই।" },

  "plan.title": { en: "Plan a fix", bn: "সমাধানের পরিকল্পনা" },
  "plan.open": { en: "Open full plan", bn: "বিস্তারিত" },
  "plan.bedsIn": { en: "ICU beds in {name}", bn: "{name}-এ আইসিইউ বেড" },
  "plan.result": { en: "{name} short {a} → {b} · National {c} → {d}", bn: "{name} ঘাটতি {a} → {b} · দেশজুড়ে {c} → {d}" },
  "plan.unplaced": { en: "Couldn't place in {name} {a} → {b} a week", bn: "{name}-এ জায়গা না পাওয়া {a} → {b} সপ্তাহে" },
  "plan.unplacedFew": { en: "Couldn't place in {name}: fewer than 5 a week", bn: "{name}-এ জায়গা না পাওয়া: সপ্তাহে ৫-এর কম" },
  "plan.less": { en: "One fewer bed", bn: "একটি বেড কম" },
  "plan.more": { en: "One more bed", bn: "একটি বেড বেশি" },
  "plan.note": { en: "Worked out in your browser. Nothing is saved or sent.", bn: "আপনার ব্রাউজারে হিসাব করা। কিছু সংরক্ষণ বা পাঠানো হয় না।" },
  "plan.how": {
    en: "Adding beds lowers a district's shortfall bed for bed. Of the emergencies it couldn't place, the ones that can need an ICU bed fall in the same proportion; the others stay.",
    bn: "যত বেড যোগ হয়, জেলার ঘাটতি তত কমে। জায়গা না পাওয়া জরুরি অবস্থার মধ্যে যেগুলোর আইসিইউ লাগতে পারে, সেগুলো একই অনুপাতে কমে; বাকিগুলো থাকে।",
  },
  "plan.added": { en: "Beds added", bn: "যোগ করা বেড" },
  "plan.national": { en: "National shortfall", bn: "দেশজুড়ে ঘাটতি" },
  "plan.placed": { en: "More emergencies placed a week", bn: "সপ্তাহে আরও জরুরি অবস্থার জায়গা" },
  "plan.reset": { en: "Clear the plan", bn: "পরিকল্পনা মুছুন" },
  "plan.col.district": { en: "District", bn: "জেলা" },
  "plan.col.short": { en: "Short now", bn: "এখন ঘাটতি" },
  "plan.col.add": { en: "Add ICU beds", bn: "আইসিইউ বেড যোগ" },
  "plan.col.after": { en: "Short after", bn: "পরে ঘাটতি" },
  "plan.col.unplaced": { en: "Couldn't place a week", bn: "সপ্তাহে জায়গা না পাওয়া" },
  "plan.few": { en: "under 5", bn: "৫-এর কম" },
  "plan.onlyShort": { en: "Districts short of ICU beds", bn: "যেসব জেলায় আইসিইউ বেডের ঘাটতি" },

  "unplaced.title": { en: "Couldn't place, {name} division, last 7 days", bn: "জায়গা হয়নি, {name} বিভাগ, গত ৭ দিন" },
  "unplaced.privacy": { en: "Anonymous and counted together. Districts with fewer than 5 are grouped as Others.", bn: "নামহীন ও একসাথে গোনা। ৫-এর কম হলে জেলাগুলো 'অন্যান্য'-তে একসাথে দেখানো হয়।" },
  "type.maternal": { en: "Pregnancy or birth", bn: "প্রসব বা গর্ভাবস্থা" },
  "type.injury": { en: "Accident or injury", bn: "দুর্ঘটনা বা আঘাত" },
  "type.child": { en: "Sick child", bn: "অসুস্থ শিশু" },
  "type.heart": { en: "Chest pain (heart)", bn: "বুকে ব্যথা (হৃদ্‌রোগ)" },
  "type.stroke": { en: "Stroke", bn: "স্ট্রোক" },
  "type.burns": { en: "Burns", bn: "পোড়া" },
  "type.dengue": { en: "Dengue", bn: "ডেঙ্গু" },
  "type.snakebite": { en: "Snakebite", bn: "সাপে কাটা" },
  "type.poisoning": { en: "Poisoning", bn: "বিষক্রিয়া" },
  // NEW
  "type.breathing": { en: "Breathing trouble", bn: "শ্বাসকষ্ট" },
  "type.fever": { en: "High fever", bn: "তীব্র জ্বর" },
  "type.vomiting": { en: "Diarrhoea or vomiting", bn: "ডায়রিয়া বা বমি" },
  "type.other": { en: "Something else", bn: "অন্য কিছু" },
  "unplaced.others": { en: "Others", bn: "অন্যান্য" },
  "unplaced.none": { en: "Every emergency in this division found a hospital in the last 7 days.", bn: "গত ৭ দিনে এই বিভাগের প্রতিটি জরুরি অবস্থা হাসপাতাল পেয়েছে।" },
  "unplaced.byDistrict": { en: "By district", bn: "জেলা অনুযায়ী" },
  "unplaced.total": { en: "{n} in all", bn: "মোট {n}" },

  "map.title": { en: "ICU beds short across Bangladesh", bn: "বাংলাদেশজুড়ে আইসিইউ বেডের ঘাটতি" },
  "map.districts": { en: "Districts", bn: "জেলা" },
  "map.divisions": { en: "Divisions", bn: "বিভাগ" },
  "map.label": { en: "Map of Bangladesh's districts, coloured by ICU beds short", bn: "আইসিইউ বেডের ঘাটতি অনুযায়ী রং করা বাংলাদেশের জেলার মানচিত্র" },
  "map.worst": { en: "Most beds short", bn: "সবচেয়ে বেশি ঘাটতি" },
  "map.nationwide": { en: "short nationwide", bn: "দেশজুড়ে ঘাটতি" },
  "map.all": { en: "All 64 districts", bn: "সব ৬৪টি জেলা" },
  "map.fewer": { en: "Show fewer", bn: "কম দেখান" },
  "map.byDivision": { en: "By division", bn: "বিভাগ অনুযায়ী" },
  "map.popupShort": { en: "{n} beds short", bn: "{n} বেড ঘাটতি" },
  "map.popupShort1": { en: "1 bed short", bn: "১ বেড ঘাটতি" },
  "map.popupShort0": { en: "No shortfall", bn: "ঘাটতি নেই" },
  "map.popupHospitals": { en: "{n} hospitals", bn: "{n}টি হাসপাতাল" },
  "map.openDistrict": { en: "Open district", bn: "জেলা খুলুন" },
  "map.divisionShort": { en: "{name} division: {n} beds short", bn: "{name} বিভাগ: {n} বেড ঘাটতি" },
  // NEW: the hospital and live-case layers; Bangla needs a native speaker's check.
  "map.layerHospitals": { en: "Hospitals", bn: "হাসপাতাল" },
  "map.layerLive": { en: "Live cases", bn: "চলমান কেস" },
  "map.liveTitle": { en: "Open cases now", bn: "এখন চলমান কেস" },
  "map.liveNote": { en: "{n} open now · districts with 5 or more shown", bn: "এখন {n}টি চলমান · ৫টি বা বেশি থাকা জেলা দেখানো হয়েছে" },
  "map.liveOthers": { en: "{n} more in other districts", bn: "অন্য জেলায় আরও {n}টি" },
  "map.livePopup": { en: "{n} open cases now", bn: "এখন {n}টি চলমান কেস" },
  "map.hospFree": { en: "ICU free", bn: "আইসিইউ খালি" },
  "map.hospNone": { en: "ICU full", bn: "আইসিইউ পূর্ণ" },
  "map.hospNoIcu": { en: "No ICU", bn: "আইসিইউ নেই" },
  "map.hospSilent": { en: "Not reporting", bn: "তথ্য দিচ্ছে না" },
  "map.hospIcu": { en: "ICU: {free} free of {total}", bn: "আইসিইউ: {total}টির মধ্যে {free}টি খালি" },
  "map.boundaries": { en: "Districts: BBS / OCHA ROAP via geoBoundaries (CC BY 3.0 IGO)", bn: "জেলা: BBS / OCHA ROAP, geoBoundaries (CC BY 3.0 IGO)" },

  "hosp.search": { en: "Search hospitals", bn: "হাসপাতাল খুঁজুন" },
  "hosp.allDistricts": { en: "All districts", bn: "সব জেলা" },
  "hosp.name": { en: "Hospital", bn: "হাসপাতাল" },
  "hosp.district": { en: "District", bn: "জেলা" },
  "hosp.icu": { en: "ICU free", bn: "খালি আইসিইউ" },
  "hosp.updated": { en: "Beds updated", bn: "বেড হালনাগাদ" },
  "hosp.status": { en: "Status", bn: "অবস্থা" },
  "hosp.reporting": { en: "Reporting", bn: "তথ্য দিচ্ছে" },
  "hosp.notReporting": { en: "Not in 24 h", bn: "২৪ ঘণ্টায় নয়" },
  "hosp.demo": { en: "Demo", bn: "ডেমো" },
  "hosp.count": { en: "{n} hospitals", bn: "{n}টি হাসপাতাল" },
  "hosp.none": { en: "No hospital matches.", bn: "কোনো হাসপাতাল মেলেনি।" },
  "hosp.never": { en: "never", bn: "কখনো নয়" },

  "forecast.title": { en: "No forecast yet", bn: "এখনো কোনো পূর্বাভাস নেই" },
  "forecast.body": {
    en: "A forecast of ICU need by district needs months of real history from hospitals and Help. Radar keeps a daily record from today; the forecast will appear once there is enough of it. Until then, nothing here is guessed.",
    bn: "জেলাভিত্তিক আইসিইউ প্রয়োজনের পূর্বাভাসের জন্য হাসপাতাল ও Help-এর কয়েক মাসের আসল ইতিহাস লাগে। Radar আজ থেকে প্রতিদিনের হিসাব রাখছে; যথেষ্ট হলে পূর্বাভাস দেখা যাবে। ততদিন এখানে কিছু অনুমান করা হয় না।",
  },
  "settings.account": { en: "Planner account", bn: "পরিকল্পনাকারীর অ্যাকাউন্ট" },
  "settings.signedInAs": { en: "Signed in as {name}", bn: "সাইন ইন: {name}" },
  "settings.data": { en: "Data shown", bn: "যে তথ্য দেখানো হয়" },
  "settings.demoOn": { en: "Demo data is on: fictional demo hospitals and history are added to the real ones.", bn: "ডেমো ডেটা চালু: আসলের সাথে কাল্পনিক ডেমো হাসপাতাল ও ইতিহাস যোগ করা।" },
  "settings.demoOff": { en: "Real data only.", bn: "শুধু আসল তথ্য।" },

  "mass.title": { en: "Mass casualty", bn: "গণ-হতাহত" },
  "mass.intro": { en: "Marks the district on Radar and rings every hospital desk in it at once.", bn: "Radar-এ জেলাটি চিহ্নিত করে এবং সেখানকার প্রতিটি হাসপাতালের ডেস্কে সঙ্গে সঙ্গে বেল বাজায়।" },
  "mass.district": { en: "District", bn: "জেলা" },
  "mass.pick": { en: "Choose a district", bn: "জেলা বাছুন" },
  "mass.note": { en: "Short note for the desks", bn: "ডেস্কের জন্য ছোট নোট" },
  "mass.notePh": { en: "e.g. Bus crash on the highway, about 30 hurt", bn: "যেমন: মহাসড়কে বাস দুর্ঘটনা, প্রায় ৩০ জন আহত" },
  "mass.go": { en: "Ring the district's desks", bn: "জেলার ডেস্কে বেল বাজান" },
  "mass.sent": { en: "Alert sent to {n} hospital desks in {name}.", bn: "{name}-এর {n}টি হাসপাতালের ডেস্কে সতর্কতা গেছে।" },
  "mass.nearby": { en: "Free ICU beds in and near {name}", bn: "{name} ও কাছাকাছি খালি আইসিইউ বেড" },
  "mass.free": { en: "{n} free", bn: "{n}টি খালি" },
  "mass.active": { en: "Mass casualty: {name}", bn: "গণ-হতাহত: {name}" },
  "mass.raised": { en: "raised {time}", bn: "জানানো {time}" },
  "mass.end": { en: "End alert", bn: "সতর্কতা শেষ করুন" },
  "mass.failed": { en: "The alert wasn't sent. Try again.", bn: "সতর্কতা পাঠানো যায়নি। আবার চেষ্টা করুন।" },
} satisfies Record<string, Pair>;

export type RadarKey = keyof typeof T;

export function rt(lang: Lang, key: RadarKey, vars: Record<string, string | number> = {}): string {
  return T[key][lang].replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    if (v === undefined) return `{${k}}`;
    return lang === "bn" && typeof v === "number" ? bnDigits(v) : String(v);
  });
}

/** "1 bed short" / "7 beds short" style words after a big number. */
export const shortWord = (lang: Lang, n: number) => rt(lang, n === 1 ? "tiles.short1" : "tiles.shortN");

/** A district's tile step: 0 grey, 1-4 pale yellow, 5-7 sand, 8+ dusty rose. */
export type Step = "none" | "s0" | "s1" | "s5" | "s8";
export function stepOf(short: number, noData: boolean): Step {
  if (noData) return "none";
  return short >= 8 ? "s8" : short >= 5 ? "s5" : short >= 1 ? "s1" : "s0";
}
export const STEP_FILL: Record<Exclude<Step, "none">, string> = { s0: "#e6e9ed", s1: "#f1ead0", s5: "#e7d1a6", s8: "#dcb0b5" };
