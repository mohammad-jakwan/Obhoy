import { notFound } from "next/navigation";
import { FamilyFrame } from "@/components/FamilyFrame";
import { isLang, translate } from "@/i18n";

export default async function FamilyHome({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();

  return (
    <FamilyFrame lang={lang}>
      <h1>{translate(lang, "app.tagline")}</h1>
    </FamilyFrame>
  );
}
