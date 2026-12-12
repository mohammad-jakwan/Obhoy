import type { bn } from "./bn";

// The English list. It must have exactly the same keys as bn.ts.
export const en: Record<keyof typeof bn, string> = {
  "app.name": "Obhoy",
  "app.nameLatin": "Obhoy",
  "app.tagline": "The right hospital, the first time.",
  "app.home": "Obhoy home",
  "app.demoData": "Demo data: hospitals and doctors are fictional",

  "lang.label": "Language",
  "lang.bn": "বাং",
  "lang.en": "EN",

  "nav.forHospitals": "For hospitals: the hospital desk",

  "sos.call": "Call 999",
  "sos.short": "999",
};
