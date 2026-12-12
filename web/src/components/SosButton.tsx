import { translate, type Lang } from "@/i18n";

/** The red 999 button that floats in the corner of every family screen. */
export function SosButton({ lang }: { lang: Lang }) {
  return (
    <div className="sos">
      <a href="tel:999" aria-label={translate(lang, "sos.call")}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" />
        </svg>
        <span aria-hidden="true">{translate(lang, "sos.short")}</span>
      </a>
    </div>
  );
}
