"use client";

import { useState } from "react";
import {
  mailTemplateInputSchema,
  type MailTemplateInput,
} from "@codomain/contracts/mail-delivery";
import { createPanelApi } from "../../src/api-client";
import { Notice } from "../../src/components/ui/notice";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Field } from "../../src/components/ui/field";
import { Select } from "../../src/components/ui/select";
import { AdminSection } from "./admin-section";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();
const templates = mailTemplateInputSchema.shape.template.options;

export function MailTemplates() {
  const language = useLanguageValue();
  const text = useAdminText("mailTemplates");
  const templateNames = useAdminText("mailTemplateNames");
  const labels = useAdminText("mailDelivery");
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
    <AdminSection id="mail-templates-heading" title={text.title}>
      <p>{text.help}</p>
      <fieldset
        className="grid min-w-0 gap-3 border-0 p-0"
        disabled={busy}
        aria-labelledby="mail-templates-heading"
      >
        <Field label={labels.template}>
          <Select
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
                {templateNames[template]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={labels.language}>
          <Select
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
          </Select>
        </Field>
        <Button type="button" onClick={() => void loadPreview()}>
          {text.preview}
        </Button>
        <Button type="button" onClick={() => void sendTest()}>
          {text.test}
        </Button>
      </fieldset>
      {status && <Notice>{text[status]}</Notice>}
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
    </AdminSection>
  );
}
