"use client";

import { createContext, useContext, useMemo } from "react";
import {
  formatClock,
  formatNumber,
  translate,
  translateCount,
  type Lang,
  type TextKey,
  type Vars,
} from "@/i18n";

type I18n = {
  lang: Lang;
  t: (key: TextKey, vars?: Vars) => string;
  tCount: (baseKey: string, n: number, vars?: Vars) => string;
  num: (n: number, maxDecimals?: number) => string;
  clock: (when: string | Date) => string;
};

const I18nContext = createContext<I18n | null>(null);

/** Gives every screen inside it the current language and the text lists. */
export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const value = useMemo<I18n>(
    () => ({
      lang,
      t: (key, vars) => translate(lang, key, vars),
      tCount: (baseKey, n, vars) => translateCount(lang, baseKey, n, vars),
      num: (n, maxDecimals) => formatNumber(lang, n, maxDecimals),
      clock: (when) => formatClock(lang, when),
    }),
    [lang],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Use inside a client component: const { t } = useI18n(); then t("app.tagline"). */
export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside <I18nProvider>");
  return value;
}
