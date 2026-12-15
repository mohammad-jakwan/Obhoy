// The small part of i18n that browser code needs. Pages pass only the one
// language's text list to the browser, to keep phones' downloads small.
export type Dict = Record<string, string>;

export function format(dict: Dict, key: string, vars?: Record<string, string | number>): string {
  const s = dict[key] ?? key;
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] === undefined ? m : String(vars[k])));
}

/** The {placeholders} used in a string, sorted. */
export function placeholders(s: string): string[] {
  return [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}
