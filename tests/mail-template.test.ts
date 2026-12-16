import { expect, it } from "vitest";
import { renderMailTemplate } from "../modules/communications/src/domain/mail-template";
import { previewAccountLinkTemplate } from "../modules/communications/src/infrastructure/account-link-template";

it("renders both localized account templates with an inert sample link", () => {
  for (const language of ["en", "tr"] as const) {
    for (const template of ["verify-email", "reset-password"] as const) {
      const preview = previewAccountLinkTemplate({ language, template });
      expect(preview.text).toContain(
        `https://example.invalid/account#action=${template}&token=example`,
      );
      expect(preview.html).toContain(
        `https://example.invalid/account#action=${template}&amp;token=example`,
      );
      expect(preview.subject).not.toContain("{{");
    }
  }
});

it("checks required variables and renders dynamic data as escaped HTML", () => {
  const template = {
    subject: "Hello {{name}}",
    text: "{{name}}",
    html: "<p>{{name}}</p>",
  };
  expect(renderMailTemplate(template, { name: "<a>\"&'" })).toEqual({
    subject: "Hello <a>\"&'",
    text: "<a>\"&'",
    html: "<p>&lt;a&gt;&quot;&amp;&#39;</p>",
  });
  expect(() => renderMailTemplate(null, {})).toThrow("Invalid email template");
  expect(() => renderMailTemplate(template, {})).toThrow(
    "Unknown email template placeholder",
  );
  expect(() =>
    renderMailTemplate({ ...template, html: "<p>Hello</p>" }, { name: "A" }),
  ).toThrow("Missing required placeholder");
  expect(() =>
    renderMailTemplate({ ...template, html: "<p>{{broken</p>" }, { name: "A" }),
  ).toThrow("Malformed email template placeholder");
  expect(() => renderMailTemplate(template, { name: "A\r\nB" })).toThrow(
    "Invalid email template subject",
  );
});
