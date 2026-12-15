import Link from "next/link";

const copy = {
  en: {
    heading: "Publish websites with your AI assistant",
    description:
      "Connect an assistant, preview changes privately, and publish when the site is ready. Restore an earlier version whenever you need it.",
    account: "Get started or sign in",
    steps: "From a draft to a live site",
    workflow: [
      "Create a site and connect your assistant.",
      "Edit the draft and review a private preview.",
      "Publish a version or restore an earlier one.",
    ],
    language: "Language",
    otherLanguage: "Türkçe",
    otherHref: "/tr",
    otherLocale: "tr",
  },
  tr: {
    heading: "Yapay zekâ asistanınla web siteleri yayınla",
    description:
      "Asistanını bağla, değişiklikleri özel önizlemede incele ve siten hazır olduğunda yayınla. İhtiyaç duyduğunda önceki bir sürüme dön.",
    account: "Başla veya giriş yap",
    steps: "Taslak hazırlamadan yayına",
    workflow: [
      "Siteni oluştur ve asistanını bağla.",
      "Taslağı düzenle ve özel önizlemeyi incele.",
      "Bir sürümü yayınla veya önceki bir sürüme dön.",
    ],
    language: "Dil",
    otherLanguage: "English",
    otherHref: "/",
    otherLocale: "en",
  },
} as const;

export function Landing({ locale }: { locale: keyof typeof copy }) {
  const text = copy[locale];
  return (
    <main lang={locale} className="landing">
      <nav aria-label={text.language}>
        <Link
          href={text.otherHref}
          hrefLang={text.otherLocale}
          lang={text.otherLocale}
        >
          {text.otherLanguage}
        </Link>
      </nav>
      <header>
        <p>Codomain</p>
        <h1>{text.heading}</h1>
        <p>{text.description}</p>
        <Link
          href={
            locale === "en" ? "/account?language=en" : "/account?language=tr"
          }
        >
          {text.account}
        </Link>
      </header>
      <section aria-labelledby="publishing-workflow">
        <h2 id="publishing-workflow">{text.steps}</h2>
        <ol>
          {text.workflow.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
    </main>
  );
}
