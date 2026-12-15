// Text lists: English first (the default), Bangla second. Every word on screen comes from
// messages/bn.json or messages/en.json. A test checks they have the same keys
// and the same {placeholders}.
import bn from '../../messages/bn.json';
import en from '../../messages/en.json';
import { format, type Dict } from './i18n-core';

export const LANGS = ['en', 'bn'] as const;
export type Lang = (typeof LANGS)[number];
export type MessageKey = keyof typeof en;

export const DICTS: Record<Lang, Dict> = { en, bn };

export function isLang(x: unknown): x is Lang {
  return x === 'en' || x === 'bn';
}

export function makeT(lang: Lang) {
  const dict = DICTS[lang];
  return (key: MessageKey | string, vars?: Record<string, string | number>) => format(dict, key, vars);
}
