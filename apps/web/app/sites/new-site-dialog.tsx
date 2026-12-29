"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "../../src/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from "../../src/components/ui/dialog";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { Notice } from "../../src/components/ui/notice";
import { Textarea } from "../../src/components/ui/textarea";
import { api, siteCatalogKey } from "./site-data";

type Values = { name: string; label: string; description: string };
type Problem =
  | "signIn"
  | "failed"
  | "capacity"
  | "invalid-name"
  | "invalid-address"
  | "invalid-description"
  | "name-unavailable"
  | "address-unavailable";

const problemKey = {
  signIn: "signIn",
  failed: "failed",
  capacity: "capacity",
  "invalid-name": "invalid-name",
  "invalid-address": "invalid-address",
  "invalid-description": "invalid-description",
  "name-unavailable": "name-unavailable",
  "address-unavailable": "address-unavailable",
} as const satisfies Record<Problem, string>;

/**
 * The "new site" dialog. A lost response keeps the same idempotency key, so
 * submitting again is a retry; a changed form is a new request.
 */
export function NewSiteDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (hostname: string) => void;
}) {
  const t = useTranslations("sites");
  const queryClient = useQueryClient();
  const form = useForm<Values>({
    defaultValues: { name: "", label: "", description: "" },
  });
  const [problem, setProblem] = useState<Problem>();
  const [limit, setLimit] = useState<{ inUse: number; limit: number }>();
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const pending = useRef<{ input: string; key: string } | undefined>(undefined);

  async function submit(values: Values) {
    setProblem(undefined);
    setLimit(undefined);
    setSuggestions([]);
    try {
      const { data: session } = await api.GET("/api/v1/account/session");
      if (!session?.verified) {
        setProblem("signIn");
        return;
      }
      const body = {
        name: values.name,
        label: values.label,
        ...(values.description ? { description: values.description } : {}),
      };
      const input = JSON.stringify(body);
      if (pending.current?.input !== input)
        pending.current = { input, key: crypto.randomUUID() };
      const { data, response } = await api.POST("/api/v1/sites", {
        params: { header: { "Idempotency-Key": pending.current.key } },
        headers: { "X-CSRF-Token": session.csrfToken },
        body,
      });
      if (data || response.status < 500) pending.current = undefined;
      if (!data) {
        setProblem("failed");
        return;
      }
      if (data.status === "created") {
        form.reset();
        onOpenChange(false);
        onCreated(data.hostname);
        await queryClient.invalidateQueries({ queryKey: siteCatalogKey });
        return;
      }
      setProblem(data.status);
      if (data.status === "address-unavailable")
        setSuggestions(data.suggestions);
      if (data.status === "capacity")
        setLimit({ inUse: data.inUse, limit: data.limit });
    } catch {
      setProblem("failed");
    }
  }

  const message = (key: Problem) =>
    key === "capacity" && limit
      ? t("result.capacity", limit)
      : t(`result.${problemKey[key]}`);
  const addressProblem =
    problem === "invalid-address" || problem === "address-unavailable"
      ? problem
      : undefined;
  const nameProblem =
    problem === "invalid-name" || problem === "name-unavailable"
      ? problem
      : undefined;
  const descriptionProblem =
    problem === "invalid-description" ? problem : undefined;
  const general =
    problem && !addressProblem && !nameProblem && !descriptionProblem
      ? problem
      : undefined;
  const busy = form.formState.isSubmitting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={t("create.title")}
        description={t("create.text")}
        closeLabel={t("close")}
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => void form.handleSubmit(submit)(event)}
        >
          {general && <Notice tone="danger">{message(general)}</Notice>}
          <Field
            label={t("create.address")}
            hint={t("create.addressHint")}
            error={addressProblem ? message(addressProblem) : undefined}
          >
            <Input
              autoCapitalize="none"
              autoComplete="off"
              placeholder={t("create.addressPlaceholder")}
              required
              {...form.register("label")}
            />
          </Field>
          {suggestions.length > 0 && (
            <div
              role="group"
              aria-label={t("create.suggestions")}
              className="flex flex-wrap gap-2"
            >
              {suggestions.map((candidate) => (
                <Button
                  key={candidate}
                  onClick={() => {
                    form.setValue("label", candidate);
                    setSuggestions([]);
                    setProblem(undefined);
                  }}
                >
                  {candidate}
                </Button>
              ))}
            </div>
          )}
          <Field
            label={t("create.name")}
            error={nameProblem ? message(nameProblem) : undefined}
          >
            <Input
              placeholder={t("create.namePlaceholder")}
              required
              {...form.register("name")}
            />
          </Field>
          <Field
            label={t("create.description")}
            error={descriptionProblem ? message(descriptionProblem) : undefined}
          >
            <Textarea {...form.register("description")} />
          </Field>
          <DialogFooter>
            <Button type="submit" variant="primary" disabled={busy}>
              {t("create.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
