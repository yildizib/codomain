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
import { Dialog, DialogContent } from "../../src/components/ui/dialog";
import { List, ListRow } from "../../src/components/ui/list";
import { useAdminText } from "./use-admin-text";

const api = createPanelApi();
const templates = mailTemplateInputSchema.shape.template.options;

export function MailTemplates() {
  const language = useLanguageValue();
  const text = useAdminText("mailTemplates");
  const templateNames = useAdminText("mailTemplateNames");
  const labels = useAdminText("mailDelivery");
  const [selected, setSelected] = useState<MailTemplateInput["language"]>();
  const [shown, setShown] = useState<MailTemplateInput>();
  const chosen = selected ?? language;
  const [preview, setPreview] = useState<{
    subject: string;
    text: string;
    html: string;
  }>();
  const [status, setStatus] = useState<"sent" | "failed" | "previewFailed">();
  const [busy, setBusy] = useState(false);

  async function loadPreview(input: MailTemplateInput) {
    setBusy(true);
    setStatus(undefined);
    setPreview(undefined);
    setShown(input);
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

  async function sendTest(input: MailTemplateInput) {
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

  function closePreview() {
    setShown(undefined);
    setPreview(undefined);
    if (status === "previewFailed") setStatus(undefined);
  }

  return (
    <section
      aria-labelledby="mail-templates-heading"
      className="grid min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="grid gap-1">
          <h2 id="mail-templates-heading">{text.title}</h2>
          <p className="text-muted">{text.help}</p>
        </div>
        <Field label={labels.language}>
          <Select
            value={chosen}
            onChange={(event) => {
              setSelected(
                mailTemplateInputSchema.shape.language.parse(
                  event.target.value,
                ),
              );
              setStatus(undefined);
            }}
          >
            <option value="en">{labels.languages.en}</option>
            <option value="tr">{labels.languages.tr}</option>
          </Select>
        </Field>
      </div>
      <List>
        {templates.map((template) => (
          <ListRow
            key={template}
            className="flex-wrap items-center justify-between gap-3"
          >
            <p className="min-w-0 flex-1 font-semibold">
              {templateNames[template]}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="quiet"
                disabled={busy}
                aria-label={`${text.preview}: ${templateNames[template]}`}
                onClick={() => void loadPreview({ language: chosen, template })}
              >
                {text.previewShort}
              </Button>
              <Button
                variant="quiet"
                disabled={busy}
                aria-label={`${text.test}: ${templateNames[template]}`}
                onClick={() => void sendTest({ language: chosen, template })}
              >
                {text.testShort}
              </Button>
            </div>
          </ListRow>
        ))}
      </List>
      {!shown && status && <Notice>{text[status]}</Notice>}
      <Dialog
        open={shown !== undefined}
        onOpenChange={(open) => !open && closePreview()}
      >
        {shown && (
          <DialogContent
            title={templateNames[shown.template]}
            description={text.help}
            closeLabel={text.close}
          >
            {status && <Notice>{text[status]}</Notice>}
            {preview && (
              <div className="grid gap-3">
                <p>
                  {text.subject}: {preview.subject}
                </p>
                <details open>
                  <summary className="min-h-11 cursor-pointer font-semibold">
                    {text.plain}
                  </summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>{preview.text}</p>
                </details>
                <iframe
                  className="min-h-64 w-full rounded-control border border-line"
                  title={text.html}
                  sandbox=""
                  srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">${preview.html}`}
                />
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <Button disabled={busy} onClick={() => void sendTest(shown)}>
                {text.test}
              </Button>
              <Button variant="quiet" onClick={closePreview}>
                {text.close}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
