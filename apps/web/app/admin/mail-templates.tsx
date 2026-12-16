"use client";

import { useState } from "react";
import {
  mailTemplateInputSchema,
  type MailTemplateInput,
} from "@codomain/contracts/mail-delivery";
import { createPanelApi } from "../../src/api-client";
import { mailDeliveryCopy, mailTemplates } from "./mail-delivery-copy";

const api = createPanelApi();
const templates = mailTemplateInputSchema.shape.template.options;
const copy = {
  en: {
    title: "Email templates",
    preview: "Preview template",
    test: "Send test email",
    help: "Previews use example data. Test emails go to your verified administrator address.",
    previewFailed: "The template preview could not be loaded.",
    sent: "Test email accepted for delivery.",
    failed: "The test email could not be sent.",
    subject: "Subject",
    plain: "Plain text",
    html: "HTML preview",
  },
  tr: {
    title: "E-posta şablonları",
    preview: "Şablonu önizle",
    test: "Sınama e-postası gönder",
    help: "Önizlemelerde örnek veriler kullanılır. Sınama e-postaları doğrulanmış yönetici adresinize gönderilir.",
    previewFailed: "Şablon önizlemesi yüklenemedi.",
    sent: "Sınama e-postası teslimat için kabul edildi.",
    failed: "Sınama e-postası gönderilemedi.",
    subject: "Konu",
    plain: "Düz metin",
    html: "HTML önizlemesi",
  },
};

export function MailTemplates({ language }: { language: "en" | "tr" }) {
  const text = copy[language];
  const labels = mailDeliveryCopy[language];
  const [input, setInput] = useState<MailTemplateInput>({
    language,
    template: "verify-email",
  });
  const [preview, setPreview] = useState<{
    subject: string;
    text: string;
    html: string;
  }>();
  const [status, setStatus] = useState<"sent" | "failed" | "previewFailed">();
  const [busy, setBusy] = useState(false);

  function changeInput(values: Partial<MailTemplateInput>) {
    setInput({ ...input, ...values });
    setPreview(undefined);
    setStatus(undefined);
  }

  async function loadPreview() {
    setBusy(true);
    setStatus(undefined);
    setPreview(undefined);
    try {
      const { data } = await api.POST("/api/v1/admin/mail/templates/preview", {
        body: input,
      });
      if (data) setPreview(data);
      else setStatus("previewFailed");
    } catch {
      setStatus("previewFailed");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setStatus(undefined);
    try {
      const { data } = await api.POST("/api/v1/admin/mail/templates/test", {
        body: input,
      });
      setStatus(data?.status ?? "failed");
    } catch {
      setStatus("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="mail-templates-heading">
      <h2 id="mail-templates-heading">{text.title}</h2>
      <p>{text.help}</p>
      <fieldset disabled={busy} aria-labelledby="mail-templates-heading">
        <label>
          {labels.template}
          <select
            value={input.template}
            onChange={(event) => {
              const template = mailTemplateInputSchema.shape.template.parse(
                event.target.value,
              );
              changeInput({ template });
            }}
          >
            {templates.map((template) => (
              <option key={template} value={template}>
                {mailTemplates[template][language]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {labels.language}
          <select
            value={input.language}
            onChange={(event) => {
              const selected = mailTemplateInputSchema.shape.language.parse(
                event.target.value,
              );
              changeInput({ language: selected });
            }}
          >
            <option value="en">{labels.languages.en}</option>
            <option value="tr">{labels.languages.tr}</option>
          </select>
        </label>
        <button type="button" onClick={() => void loadPreview()}>
          {text.preview}
        </button>
        <button type="button" onClick={() => void sendTest()}>
          {text.test}
        </button>
      </fieldset>
      {status && <p role="status">{text[status]}</p>}
      {preview && (
        <>
          <p>
            {text.subject}: {preview.subject}
          </p>
          <details open>
            <summary>{text.plain}</summary>
            <p style={{ whiteSpace: "pre-wrap" }}>{preview.text}</p>
          </details>
          <iframe
            title={text.html}
            sandbox=""
            srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">${preview.html}`}
          />
        </>
      )}
    </section>
  );
}
