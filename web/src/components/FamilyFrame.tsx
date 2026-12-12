import Link from "next/link";
import { translate, type Lang } from "@/i18n";
import { LangSwitch } from "./LangSwitch";
import { SosButton } from "./SosButton";

/**
 * The frame around every family screen: the Obhoy name, the language switch,
 * the demo-data note and the 999 button. It is one phone-width column,
 * so it looks the same on a phone and on a laptop.
 */
export function FamilyFrame({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <div className="fam">
      <header className="app-head">
        <Link className="brand" href={`/${lang}`} aria-label={translate(lang, "app.home")}>
          <span className="brand-bn" lang="bn">
            {translate("bn", "app.name")}
          </span>
          <span className="brand-en">{translate(lang, "app.nameLatin")}</span>
        </Link>
        <LangSwitch />
      </header>
      <p className="demo-flag">{translate(lang, "app.demoData")}</p>
      <main className="app-body">{children}</main>
      <footer className="fam-foot">
        <Link href={`/${lang}/desk`}>{translate(lang, "nav.forHospitals")}</Link>
      </footer>
      <SosButton lang={lang} />
    </div>
  );
}
