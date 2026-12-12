import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/I18nProvider";
import { LANGS, isLang, translate } from "@/i18n";
import "../globals.css";

// The language is the first part of every address: /bn/... or /en/...
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  return {
    title: `${translate(lang, "app.name")}: ${translate(lang, "app.tagline")}`,
    description: translate(lang, "app.tagline"),
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();

  return (
    <html lang={lang}>
      <body>
        <I18nProvider lang={lang}>{children}</I18nProvider>
      </body>
    </html>
  );
}
