"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  adminCustomerSchema,
  type AdminCustomer,
} from "@codomain/contracts/admin";
import { createPanelApi } from "../../src/api-client";
import { formatBytes } from "../../src/format-bytes";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Dialog, DialogContent } from "../../src/components/ui/dialog";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { PageHeader } from "../../src/components/ui/page-header";
import { StatusMark } from "../../src/components/ui/status-mark";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../src/components/ui/table";
import { useAdminText, fill } from "./use-admin-text";
import { TopUpDialog, type PendingTopUps } from "./traffic-top-up";
import { BareSections } from "./admin-section";
import { AdministrativeActions } from "./administrative-actions";
import { ExportRestrictions } from "./export-restrictions";
import { Limits } from "./limits";
import { SupportStart } from "./support";
import { Suspensions } from "./suspensions";

const api = createPanelApi();
const byteResources = new Set([
  "account-storage-bytes",
  "monthly-site-traffic-bytes",
  "upload-file-bytes",
  "upload-batch-bytes",
]);

type Site = AdminCustomer["sites"][number];
type Action =
  | "support"
  | "suspend"
  | "export"
  | "end-sessions"
  | "revoke-mcp"
  | "delete"
  | "limit";

/** One customer: sites, limits and every action that starts from the account. */
export function CustomerPage({ accountId }: { accountId: string }) {
  const language = useLanguageValue();
  const text = useAdminText("customer");
  const states = useAdminText("customers").states;
  const [customer, setCustomer] = useState<AdminCustomer>();
  const [state, setState] = useState<
    "loading" | "failed" | "missing" | "ready"
  >("loading");
  const [action, setAction] = useState<Action>();
  const [pendingTopUps] = useState<PendingTopUps>(() => new Map());
  const [topUp, setTopUp] = useState<Site>();
  const [suspendSite, setSuspendSite] = useState<Site>();

  const [stale, setStale] = useState(false);
  const latest = useRef(0);

  // A refresh keeps the page, and any open dialog with its result, in place.
  const load = useCallback(
    async (refresh = false) => {
      const turn = ++latest.current;
      const fail = (next: "missing" | "failed") =>
        refresh ? setStale(true) : setState(next);
      setStale(false);
      if (!refresh) setState("loading");
      try {
        const { data, response } = await api.GET(
          "/api/v1/admin/customers/{accountId}",
          { params: { path: { accountId } } },
        );
        if (turn !== latest.current) return;
        const parsed = adminCustomerSchema.safeParse(data);
        if (parsed.success) {
          setCustomer(parsed.data);
          setState("ready");
        } else fail(response.status === 404 ? "missing" : "failed");
      } catch {
        if (turn === latest.current) fail("failed");
      }
    },
    [accountId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const bytes = (value: string | number | null) =>
    value === null ? text.unlimited : formatBytes(String(value), language);
  const back = (
    <Link href="/admin/customers" className="text-small">
      {text.back}
    </Link>
  );

  if (state !== "ready" || !customer)
    return (
      <>
        {back}
        {state === "loading" ? (
          <p role="status">{text.loading}</p>
        ) : (
          <Notice
            tone="danger"
            action={<Button onClick={() => void load()}>{text.retry}</Button>}
          >
            {state === "missing" ? text.notFound : text.failed}
          </Notice>
        )}
      </>
    );

  const close = (open: boolean) => {
    if (!open) {
      // These dialogs can change what this page shows.
      if (suspendSite || (action && action !== "support")) void load(true);
      setAction(undefined);
      setSuspendSite(undefined);
      setTopUp(undefined);
    }
  };
  const actions: {
    key: Action;
    title: string;
    help: string;
    button: string;
    danger?: boolean;
  }[] = [
    {
      key: "support",
      title: text.support,
      help: text.supportHelp,
      button: text.supportButton,
    },
    {
      key: "suspend",
      title: text.suspendAccount,
      help: text.suspendHelp,
      button: text.suspendButton,
    },
    {
      key: "export",
      title: text.exportTitle,
      help: text.exportHelp,
      button: text.exportButton,
    },
    {
      key: "end-sessions",
      title: text.endSessions,
      help: text.endSessionsHelp,
      button: text.endSessionsButton,
    },
    {
      key: "revoke-mcp",
      title: text.revokeMcp,
      help: text.revokeMcpHelp,
      button: text.revokeMcpButton,
      danger: true,
    },
    {
      key: "delete",
      title: text.deleteAccount,
      help: text.deleteHelp,
      button: text.deleteButton,
      danger: true,
    },
  ];
  const active = actions.find((item) => item.key === action);
  const date = new Intl.DateTimeFormat(language, { dateStyle: "long" });

  return (
    <>
      {back}
      <PageHeader
        title={customer.customer.email}
        description={fill(text.sinceLine, {
          date: date.format(new Date(customer.customer.createdAt)),
        })}
        action={
          <StatusMark
            kind={
              customer.customer.state === "active"
                ? "active"
                : customer.customer.state === "unverified"
                  ? "inactive"
                  : "error"
            }
          >
            {states[customer.customer.state]}
          </StatusMark>
        }
      />
      {stale && (
        <Notice
          tone="danger"
          action={<Button onClick={() => void load(true)}>{text.retry}</Button>}
        >
          {text.failed}
        </Notice>
      )}
      <section
        aria-labelledby="customer-sites"
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
      >
        <h2 id="customer-sites">{text.sites}</h2>
        {customer.sites.length === 0 ? (
          <p className="text-muted">{text.noSites}</p>
        ) : (
          <List>
            {customer.sites.map((site) => (
              <ListRow key={site.id} className="flex-wrap">
                <div className="min-w-[14rem] flex-1">
                  <p className="truncate font-semibold">{site.name}</p>
                  <p className="text-small text-muted">
                    {site.hostname} ·{" "}
                    {site.liveVersion === null
                      ? text.notLive
                      : fill(text.live, { version: site.liveVersion })}{" "}
                    ·{" "}
                    {fill(text.traffic, {
                      used: bytes(site.trafficUsedBytes),
                      limit: bytes(site.trafficLimitBytes),
                    })}
                    {site.suspended && ` · ${text.suspended}`}
                  </p>
                </div>
                <Button variant="quiet" onClick={() => setTopUp(site)}>
                  {text.topUp}
                </Button>
                <Button variant="quiet" onClick={() => setSuspendSite(site)}>
                  {text.suspendSite}
                </Button>
              </ListRow>
            ))}
          </List>
        )}
      </section>
      <section
        aria-labelledby="customer-limits"
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
      >
        <h2 id="customer-limits">{text.limits}</h2>
        <div className="rounded-card border border-line bg-surface px-[18px] desk:px-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{text.setting}</TableHead>
                <TableHead>{text.current}</TableHead>
                <TableHead>{text.source}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customer.limits.map((limit) => (
                <TableRow key={limit.resource}>
                  <TableCell>{text.resources[limit.resource]}</TableCell>
                  <TableCell>
                    {limit.value === null
                      ? text.unlimitedValue
                      : byteResources.has(limit.resource)
                        ? bytes(limit.value)
                        : number.format(limit.value)}
                  </TableCell>
                  <TableCell>{text.sources[limit.source]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div>
          <Button onClick={() => setAction("limit")}>{text.customLimit}</Button>
        </div>
      </section>
      <section
        aria-labelledby="customer-actions"
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
      >
        <h2 id="customer-actions">{text.actions}</h2>
        <List>
          {actions.map((item) => (
            <ListRow key={item.key}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{item.title}</p>
                <p className="text-small text-muted">{item.help}</p>
              </div>
              <Button
                variant={item.danger ? "danger" : "default"}
                onClick={() => setAction(item.key)}
              >
                {item.button}
              </Button>
            </ListRow>
          ))}
        </List>
      </section>

      <SupportStart
        email={customer.customer.email}
        open={action === "support"}
        onOpenChange={close}
      />
      <Dialog
        open={
          (action !== undefined && action !== "support") ||
          suspendSite !== undefined
        }
        onOpenChange={close}
      >
        {(active && action !== "support") || action === "limit" ? (
          <DialogContent
            title={
              action === "suspend"
                ? fill(text.suspendTitle, { customer: customer.customer.email })
                : (active?.title ?? text.customLimit)
            }
            description={active?.help ?? text.customLimitHelp}
            closeLabel={text.close}
          >
            <BareSections.Provider value={true}>
              {action === "suspend" && (
                <Suspensions
                  accountId={accountId}
                  onCancel={() => close(false)}
                />
              )}
              {action === "export" && (
                <ExportRestrictions accountId={accountId} />
              )}
              {action === "end-sessions" && (
                <AdministrativeActions
                  accountId={accountId}
                  operation="end-sessions"
                />
              )}
              {action === "revoke-mcp" && (
                <AdministrativeActions
                  accountId={accountId}
                  operation="revoke-mcp"
                />
              )}
              {action === "delete" && (
                <AdministrativeActions
                  accountId={accountId}
                  operation="deletion"
                />
              )}
              {action === "limit" && <Limits accountId={accountId} />}
            </BareSections.Provider>
          </DialogContent>
        ) : null}
        {suspendSite && (
          <DialogContent
            title={fill(text.siteSuspendTitle, { site: suspendSite.name })}
            description={text.siteSuspendHelp}
            closeLabel={text.close}
          >
            <BareSections.Provider value={true}>
              <Suspensions
                accountId={accountId}
                siteId={suspendSite.id}
                onCancel={() => close(false)}
              />
            </BareSections.Provider>
          </DialogContent>
        )}
      </Dialog>
      <TopUpDialog
        pending={pendingTopUps}
        accountId={accountId}
        site={topUp}
        onClose={() => setTopUp(undefined)}
        onApplied={() => void load(true)}
      />
    </>
  );
}
