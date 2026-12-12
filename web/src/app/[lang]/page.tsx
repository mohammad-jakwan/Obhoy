import { notFound } from "next/navigation";
import { LangSwitch } from "@/components/LangSwitch";
import { isLang, translate } from "@/i18n";

export default async function FamilyHome({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();

  return (
    <main style={{ padding: 24 }}>
      <LangSwitch />
      <h1>{translate(lang, "app.name")}</h1>
      <p>{translate(lang, "app.tagline")}</p>
    </main>
  );
}
