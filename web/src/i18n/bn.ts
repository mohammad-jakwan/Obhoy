// Every word on screen comes from this Bangla list or from en.ts (English).
// Bangla comes first. When you add a line here, add the same key to en.ts:
// TypeScript and `npm test` both complain if the two lists don't match.
//
// {name} marks a value filled in by the app, for example {n} or {hospital}.
// Keys ending in .one and .other are the singular and plural forms.

export const bn = {
  "app.name": "অভয়",
  "app.nameLatin": "Obhoy",
  "app.tagline": "সঠিক হাসপাতাল, প্রথমবারেই।",
  "app.home": "অভয় হোম",
  "app.demoData": "ডেমো তথ্য: হাসপাতাল ও ডাক্তার কাল্পনিক",

  "lang.label": "ভাষা",
  "lang.bn": "বাং",
  "lang.en": "EN",

  "nav.forHospitals": "হাসপাতালের জন্য: হাসপাতাল ডেস্ক",

  "sos.call": "৯৯৯-এ কল করুন",
  "sos.short": "৯৯৯",
} as const;
