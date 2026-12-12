"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LANGS } from "@/i18n";
import { useI18n } from "./I18nProvider";

/** বাং | EN buttons. Switching keeps you on the same screen: /bn/desk becomes /en/desk. */
export function LangSwitch() {
  const { lang, t } = useI18n();
  const pathname = usePathname() ?? `/${lang}`;
  const rest = pathname.split("/").slice(2).join("/");

  return (
    <nav className="lang" aria-label={t("lang.label")}>
      {LANGS.map((code) => (
        <Link
          key={code}
          href={`/${code}${rest ? `/${rest}` : ""}`}
          aria-current={code === lang ? "true" : undefined}
          lang={code}
          replace
        >
          {t(code === "bn" ? "lang.bn" : "lang.en")}
        </Link>
      ))}
    </nav>
  );
}
