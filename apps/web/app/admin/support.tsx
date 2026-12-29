"use client";

import { useTranslations } from "next-intl";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type {
  AdminSupportSession,
  AdminSupportSite,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Dialog, DialogContent } from "../../src/components/ui/dialog";
import { DialogFooter } from "../../src/components/ui/dialog";
import { Field } from "../../src/components/ui/field";
import { Input } from "../../src/components/ui/input";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { PageHeader } from "../../src/components/ui/page-header";
import { Textarea } from "../../src/components/ui/textarea";
import { useAdminText, fill } from "./use-admin-text";

const api = createPanelApi();

type SupportContextValue = {
  grant: AdminSupportSession | undefined;
  /** Read the support session again, for example after it started. */
  refresh: () => Promise<void>;
};
const SupportContext = createContext<SupportContextValue | undefined>(
  undefined,
);

/** The support session of the signed-in administrator. */
export function useSupport(): SupportContextValue {
  const value = useContext(SupportContext);
  if (!value) throw new Error("useSupport needs an AdminPage above it.");
  return value;
}

/**
 * Reads the support session once. While one is active, an administrator may
 * only look at the customer, so the page shows the support view instead of its
 * own controls. While the answer is unknown the controls stay closed.
 */
export function SupportGate({ children }: { children: ReactNode }) {
  const text = useAdminText("support");
  const [grant, setGrant] = useState<AdminSupportSession>();
  const [loaded, setLoaded] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const { data, response } = await api.GET("/api/v1/admin/support");
      const active = data && Array.isArray(data.sites) ? data : undefined;
      // Only 404 means "no support session"; anything else is not an answer.
      const answered = active !== undefined || response.status === 404;
      if (answered) setGrant(active);
      setUnknown(!answered);
    } catch {
      setUnknown(true);
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!grant) return;
    const timer = setTimeout(
      () => setGrant(undefined),
      Math.max(0, Date.parse(grant.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [grant]);
  const value = useMemo(() => ({ grant, refresh }), [grant, refresh]);
  if (!loaded) return <p role="status">{text.loading}</p>;
  return (
    <SupportContext.Provider value={value}>
      {grant ? (
        <SupportView
          grant={grant}
          onEnded={() => {
            setGrant(undefined);
            setUnknown(false);
          }}
        />
      ) : unknown ? (
        <Notice tone="danger">
          {text.unknown}{" "}
          <Button variant="link" onClick={() => void refresh()}>
            {text.retry}
          </Button>
        </Notice>
      ) : (
        children
      )}
    </SupportContext.Provider>
  );
}

function SupportView({
  grant,
  onEnded,
}: {
  grant: AdminSupportSession;
  onEnded: () => void;
}) {
  const text = useAdminText("support");
  const language = useLanguageValue();
  const [selected, setSelected] = useState<AdminSupportSite>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function inspect(siteId: string) {
    setBusy(true);
    setFailed(false);
    setSelected(undefined);
    try {
      const { data } = await api.GET("/api/v1/admin/support/sites/{siteId}", {
        params: { path: { siteId } },
      });
      if (!data) setFailed(true);
      else if (Date.parse(data.expiresAt) > Date.now()) setSelected(data);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function end() {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.POST("/api/v1/admin/support/end");
      if (!data) setFailed(true);
      else onEnded();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div
        role="alert"
        className="-mx-4 -mt-[22px] flex flex-wrap items-center justify-between gap-3 bg-ink px-4 py-3 text-bg desk:-mx-10 desk:-mt-9 desk:px-10"
      >
        <p>
          <strong>{text.band}</strong>{" "}
          {fill(text.bandNote, {
            time: new Date(grant.expiresAt).toLocaleString(language),
          })}
        </p>
        <Button className="text-ink" disabled={busy} onClick={() => void end()}>
          {text.end}
        </Button>
      </div>
      <PageHeader
        title={text.title}
        description={
          <time dateTime={grant.expiresAt}>
            {text.until}: {new Date(grant.expiresAt).toLocaleString(language)}
          </time>
        }
      />
      {failed && <Notice tone="danger">{text.failed}</Notice>}
      <section className="flex flex-col gap-3">
        <h2>{text.sites}</h2>
        {grant.sites.length === 0 ? (
          <p className="text-muted">{text.empty}</p>
        ) : (
          <List>
            {grant.sites.map((site) => (
              <ListRow key={site.id} asChild>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void inspect(site.id)}
                >
                  <span className="font-semibold">{site.name}</span>
                </button>
              </ListRow>
            ))}
          </List>
        )}
      </section>
      {selected && (
        <article className="flex flex-col gap-4">
          <h2>{selected.site.name}</h2>
          {selected.draft && (
            <section className="flex flex-col gap-2">
              <h3>
                {text.draft} — {text.revision} {selected.draft.revision}
              </h3>
              <FileList
                files={selected.draft.files}
                siteId={selected.site.id}
              />
            </section>
          )}
          <h3>{text.versions}</h3>
          {selected.versions.map((version) => (
            <section key={version.number} className="flex flex-col gap-2">
              <h4 className="font-semibold">
                {text.version} {version.number}
              </h4>
              {version.description && (
                <p className="text-muted">{version.description}</p>
              )}
              <FileList
                files={version.files}
                siteId={selected.site.id}
                version={version.number}
              />
            </section>
          ))}
        </article>
      )}
    </>
  );
}

function FileList({
  files,
  siteId,
  version,
}: {
  files: { path: string; size: number }[];
  siteId: string;
  version?: number;
}) {
  const text = useAdminText("support");
  const language = useLanguageValue();
  if (files.length === 0) return <p className="text-muted">{text.noFiles}</p>;
  return (
    <List>
      {files.map(({ path, size }) => {
        const query = new URLSearchParams({
          path,
          ...(version === undefined ? {} : { version: String(version) }),
        });
        return (
          <ListRow key={path} className="justify-between">
            <a
              href={`/api/v1/admin/support/sites/${siteId}/file?${query}`}
              download
            >
              <code>{path}</code>
            </a>
            <span className="text-small text-muted">
              {fill(text.size, { size: size.toLocaleString(language) })}
            </span>
          </ListRow>
        );
      })}
    </List>
  );
}

/** The start-support dialog: reason, then the code sent by email. */
export function SupportStart({
  email,
  open,
  onOpenChange,
}: {
  email: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const text = useAdminText("support");
  const common = useTranslations("common");
  const { refresh } = useSupport();
  const [challenge, setChallenge] = useState<{
    challengeId: string;
    expiresAt: string;
  }>();
  const [notice, setNotice] = useState<"sent" | "failed" | "cooldown">();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setChallenge(undefined);
      setNotice(undefined);
    }
  }, [open]);
  useEffect(() => {
    if (!challenge) return;
    const timer = setTimeout(
      () => {
        setChallenge(undefined);
        setNotice("failed");
      },
      Math.max(0, Date.parse(challenge.expiresAt) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [challenge]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setNotice(undefined);
    try {
      if (challenge) {
        const confirmed = await api.POST("/api/v1/admin/support/confirm", {
          body: {
            challengeId: challenge.challengeId,
            code: String(fields.get("code") ?? ""),
          },
        });
        if (!confirmed.data) {
          setNotice("failed");
          return;
        }
        setChallenge(undefined);
        await refresh();
        onOpenChange(false);
      } else {
        const { data, response } = await api.POST(
          "/api/v1/admin/support/begin",
          {
            body: {
              email: String(fields.get("email") ?? ""),
              reason: String(fields.get("reason") ?? ""),
            },
          },
        );
        if (!data) {
          setNotice(response.status === 429 ? "cooldown" : "failed");
          return;
        }
        form.reset();
        setChallenge(data);
        setNotice("sent");
      }
    } catch {
      setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={text.startTitle}
        description={text.startBody}
        closeLabel={common("actions.close")}
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => void submit(event)}
        >
          {notice && (
            <Notice tone={notice === "sent" ? "info" : "danger"}>
              {text[notice]}
            </Notice>
          )}
          <fieldset disabled={busy} className="flex flex-col gap-4">
            {challenge ? (
              <Field label={text.code} hint={text.codeHint}>
                <Input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  required
                />
              </Field>
            ) : (
              <>
                <Field label={text.email}>
                  <Input
                    name="email"
                    type="email"
                    defaultValue={email}
                    readOnly
                    required
                  />
                </Field>
                <Field label={text.reason}>
                  <Textarea name="reason" maxLength={500} required />
                </Field>
              </>
            )}
          </fieldset>
          <DialogFooter>
            <Button
              type="button"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              {text.cancel}
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {challenge ? text.verify : text.request}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
