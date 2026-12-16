import { readFileSync } from "node:fs";
import type { MailTemplateInput } from "@codomain/contracts/mail-delivery";
import { renderMailTemplate } from "../domain/mail-template.js";

export function renderAccountLinkTemplate(
  language: "en" | "tr",
  purpose: "verify-email" | "reset-password",
  link: URL,
) {
  if (link.protocol !== "https:" && link.protocol !== "http:") {
    throw new Error("Invalid account link protocol.");
  }
  const catalog: unknown = JSON.parse(
    readFileSync(
      new URL(
        `../../../../templates/${language}/account-links.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const template: unknown =
    catalog && typeof catalog === "object"
      ? Object.getOwnPropertyDescriptor(catalog, purpose)?.value
      : undefined;
  return renderMailTemplate(template, { link: link.href });
}

export function previewAccountLinkTemplate({
  language,
  template,
}: MailTemplateInput) {
  return renderAccountLinkTemplate(
    language,
    template,
    new URL(`https://example.invalid/account#action=${template}&token=example`),
  );
}
