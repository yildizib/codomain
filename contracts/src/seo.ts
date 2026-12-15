import { z } from "zod";

export const siteSeoRoute = "sites/:siteId/versions/:versionId/seo";
export const seoRequestSchema = z.strictObject({
  action: z.literal("analyze"),
});
export const seoQueuedSchema = z.strictObject({ status: z.literal("queued") });
export const seoQueueResultSchema = z.union([
  seoQueuedSchema,
  z.strictObject({ status: z.literal("not-found") }),
]);
const criterion = z.enum([
  "metadata",
  "headings",
  "imageAlternatives",
  "canonical",
  "socialMetadata",
  "structuredData",
  "internalReferences",
  "mobile",
  "languageAndEncoding",
  "discovery",
]);
const code = z.enum([
  "title",
  "description",
  "main-heading",
  "image-alternatives",
  "canonical",
  "social-metadata",
  "structured-data",
  "spa-route",
  "broken-reference",
  "static-references",
  "viewport",
  "document-language",
  "encoding",
  "robots-blocks-root",
  "sitemap-valid",
  "sitemap-missing",
  "sitemap-invalid",
]);
const score = {
  earned: z.int().nonnegative(),
  available: z.int().nonnegative(),
  score: z.int().min(0).max(100).nullable(),
};
export const seoReportSchema = z.strictObject({
  rubric: z.literal(1),
  discoverySource: z.enum(["sitemap", "explicit", "discovered"]),
  ...score,
  unevaluatedRoutes: z.array(z.string()),
  pages: z.array(
    z.strictObject({
      path: z.string(),
      ...score,
      findings: z.array(
        z.strictObject({
          criterion,
          outcome: z.enum([
            "critical",
            "high",
            "medium",
            "suggestion",
            "pass",
            "unevaluated",
          ]),
          code,
          reference: z.string().optional(),
          line: z.int().positive().optional(),
          pointsAtStake: z.int().nonnegative(),
        }),
      ),
    }),
  ),
});
export const seoStatusSchema = z.strictObject({
  status: z.enum(["not-analyzed", "pending", "running", "completed", "failed"]),
  analyzedAt: z.iso.datetime().nullable(),
  report: seoReportSchema.nullable(),
});
export type SeoStatus = z.infer<typeof seoStatusSchema>;
export type SeoLanguage = "en" | "tr";
type FindingCode = z.infer<typeof code>;
const labels: Record<FindingCode, readonly [string, string]> = {
  title: ["Page title", "Sayfa başlığı"],
  description: ["Meta description", "Meta açıklaması"],
  "main-heading": ["Single main heading", "Tek ana başlık"],
  "image-alternatives": ["Image alternative text", "Görsel alternatif metni"],
  canonical: [
    "Canonical URL matches this page",
    "Kanonik adres bu sayfayla eşleşiyor",
  ],
  "social-metadata": [
    "Open Graph title, description and image",
    "Open Graph başlığı, açıklaması ve görseli",
  ],
  "structured-data": [
    "Valid JSON-LD structured data",
    "Geçerli JSON-LD yapılandırılmış verisi",
  ],
  "spa-route": [
    "SPA route cannot be verified from static files",
    "SPA rotası statik dosyalardan doğrulanamıyor",
  ],
  "broken-reference": [
    "Internal reference could not be found",
    "Dahili başvuru bulunamadı",
  ],
  "static-references": [
    "Static internal references",
    "Statik dahili başvurular",
  ],
  viewport: ["Mobile viewport", "Mobil görünüm alanı"],
  "document-language": ["Document language", "Belge dili"],
  encoding: ["UTF-8 declaration", "UTF-8 bildirimi"],
  "robots-blocks-root": [
    "Robots rules block the root path",
    "Robots kuralları kök yolu engelliyor",
  ],
  "sitemap-valid": ["Page is discoverable", "Sayfa keşfedilebilir"],
  "sitemap-missing": [
    "Page is missing from the sitemap",
    "Sayfa site haritasında bulunmuyor",
  ],
  "sitemap-invalid": [
    "Sitemap or robots signals need correction",
    "Site haritası veya robots sinyalleri düzeltilmeli",
  ],
};
export const seoFindingLabel = (finding: FindingCode, language: SeoLanguage) =>
  labels[finding][language === "tr" ? 1 : 0];

const remedies: Record<FindingCode, readonly [string, string]> = {
  title: ["Add a descriptive title.", "Açıklayıcı bir başlık ekleyin."],
  description: [
    "Add a page-specific meta description.",
    "Sayfaya özgü bir meta açıklaması ekleyin.",
  ],
  "main-heading": ["Use one main heading.", "Tek bir ana başlık kullanın."],
  "image-alternatives": [
    "Add meaningful alt text, or an empty alt for decorative images.",
    "Anlamlı alternatif metin, dekoratif görseller için boş alt niteliği ekleyin.",
  ],
  canonical: [
    "Set the canonical URL to this page’s current public address.",
    "Kanonik URL’yi sayfanın güncel genel adresine ayarlayın.",
  ],
  "social-metadata": [
    "Fill in og:title, og:description and og:image.",
    "og:title, og:description ve og:image alanlarını doldurun.",
  ],
  "structured-data": [
    "Add or correct the page’s JSON-LD.",
    "Sayfanın JSON-LD verisini ekleyin veya düzeltin.",
  ],
  "spa-route": [
    "Verify this route in the browser.",
    "Bu rotayı tarayıcıda doğrulayın.",
  ],
  "broken-reference": [
    "Correct the path and letter case, or add the missing file.",
    "Yolu ve harf büyüklüğünü düzeltin veya eksik dosyayı ekleyin.",
  ],
  "static-references": [
    "Keep internal references aligned with the manifest.",
    "Dahili başvuruları dosya listesiyle uyumlu tutun.",
  ],
  viewport: [
    "Declare a viewport with width=device-width.",
    "width=device-width içeren bir görünüm alanı bildirin.",
  ],
  "document-language": [
    "Declare the document language on the html element.",
    "Belge dilini html öğesinde bildirin.",
  ],
  encoding: [
    "Declare UTF-8 and save the document in UTF-8.",
    "UTF-8 bildirin ve belgeyi UTF-8 olarak kaydedin.",
  ],
  "robots-blocks-root": [
    "Review the root disallow rule in robots.txt.",
    "robots.txt dosyasındaki kök engelleme kuralını gözden geçirin.",
  ],
  "sitemap-valid": [
    "Keep the page in the applicable sitemap.",
    "Sayfayı geçerli site haritasında tutun.",
  ],
  "sitemap-missing": [
    "Add this page to the sitemap or explicit routes.",
    "Sayfayı site haritasına veya açık rota listesine ekleyin.",
  ],
  "sitemap-invalid": [
    "Correct sitemap URLs and robots rules for the current address.",
    "Site haritası URL’lerini ve robots kurallarını güncel adrese göre düzeltin.",
  ],
};
export const seoFindingRemedy = (finding: FindingCode, language: SeoLanguage) =>
  remedies[finding][language === "tr" ? 1 : 0];

export function compareSeoReports(
  current: SeoStatus["report"] | undefined,
  baseline: SeoStatus["report"] | undefined,
) {
  if (
    !current ||
    !baseline ||
    current.rubric !== baseline.rubric ||
    current.score === null ||
    baseline.score === null
  )
    return null;
  const previous = new Map(
    baseline.pages.map(({ path, score }) => [path, score]),
  );
  return {
    overall: current.score - baseline.score,
    pages: current.pages.flatMap(({ path, score }) => {
      const before = previous.get(path);
      return score === null || before == null
        ? []
        : [{ path, change: score - before }];
    }),
  };
}

export function seoStatusView(
  row: {
    status: string;
    report: object | null;
    analyzedAt: Date | null;
  } | null,
) {
  return seoStatusSchema.parse({
    status: row?.status ?? "not-analyzed",
    report: row?.report ?? null,
    analyzedAt: row?.analyzedAt?.toISOString() ?? null,
  });
}
