"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  operatorHealthSchema,
  type OperatorHealthSnapshot,
} from "@codomain/contracts/operator-health";
import { createPanelApi } from "../../src/api-client";
import { formatBytes } from "../../src/format-bytes";
import { useLanguageValue } from "../../src/customer-language";
import { Button } from "../../src/components/ui/button";
import { Card } from "../../src/components/ui/card";
import { List, ListRow } from "../../src/components/ui/list";
import { Notice } from "../../src/components/ui/notice";
import { PageHeader } from "../../src/components/ui/page-header";
import { Progress } from "../../src/components/ui/progress";
import { StatusMark } from "../../src/components/ui/status-mark";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../src/components/ui/table";
import { fill, useAdminText } from "./use-admin-text";

const api = createPanelApi();
const probes = [
  "api",
  "mcp",
  "worker",
  "database",
  "redis",
  "scanner",
  "smtpConfiguration",
  "web",
  "gateway",
] as const;
const dayMs = 24 * 60 * 60 * 1000;

/** The status page: service health, server resources, backup and open issues. */
export function OperatorHealth() {
  const language = useLanguageValue();
  const text = useAdminText("health");
  const [snapshot, setSnapshot] = useState<OperatorHealthSnapshot>();
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const gb = (bytes: number) => formatBytes(String(bytes), language);
  const when = (iso: string) =>
    new Date(iso).toLocaleString(language, {
      dateStyle: "medium",
      timeStyle: "short",
    });

  const refresh = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { data } = await api.GET("/api/v1/admin/health");
      const parsed = operatorHealthSchema.safeParse(data);
      if (!parsed.success) {
        setFailed(true);
        return;
      }
      setSnapshot(parsed.data);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const down = snapshot
    ? probes.filter(
        (name) =>
          name !== "smtpConfiguration" &&
          snapshot[name]?.status === "unavailable",
      )
    : [];
  const smtpIssue =
    snapshot !== undefined && snapshot.smtpConfiguration.status !== "available";
  const uncertain = snapshot?.jobs?.uncertain ?? 0;
  const certificateDays = snapshot?.certificateExpiresAt
    ? Math.floor(
        (new Date(snapshot.certificateExpiresAt).getTime() - Date.now()) /
          dayMs,
      )
    : undefined;
  const certificateExpired =
    certificateDays !== undefined && certificateDays < 0;
  // An absent field means "not reported"; null means no backup is recorded.
  const backupMissing = snapshot?.lastSuccessfulBackupAt === null;
  const issues =
    down.length +
    [uncertain > 0, smtpIssue, certificateExpired, backupMissing].filter(
      Boolean,
    ).length;

  return (
    <>
      <PageHeader
        title={
          snapshot
            ? issues === 0
              ? text.allWell
              : `${down.length > 0 ? text.outage : text.allWell}, ${issues === 1 ? text.attentionOne : fill(text.attention, { count: issues })}`
            : text.title
        }
        description={
          snapshot
            ? fill(text.lastCheck, { time: when(snapshot.observedAt) })
            : undefined
        }
        action={
          <Button disabled={busy} onClick={() => void refresh()}>
            {busy ? text.refreshing : text.refresh}
          </Button>
        }
      />
      {failed && (
        <Notice
          tone="danger"
          action={<Button onClick={() => void refresh()}>{text.retry}</Button>}
        >
          {text.failed}
        </Notice>
      )}
      {!snapshot && busy && <p role="status">{text.loading}</p>}
      {snapshot && (
        <>
          {issues > 0 && (
            <List aria-label={text.attentionTitle}>
              {uncertain > 0 && (
                <ListRow>
                  <div className="flex-1">
                    <p className="font-semibold">
                      {uncertain === 1
                        ? text.uncertainJobsOne
                        : fill(text.uncertainJobs, { count: uncertain })}
                    </p>
                    <p className="text-small text-muted">
                      {text.uncertainHelp}
                    </p>
                    <p className="text-small text-muted">{text.uncertain}</p>
                  </div>
                </ListRow>
              )}
              {smtpIssue && (
                <ListRow>
                  <div className="flex-1">
                    <p className="font-semibold">{text.smtpIssue}</p>
                    <p className="text-small text-muted">
                      {text.smtpIssueHelp}
                    </p>
                  </div>
                  <Button asChild>
                    <Link href="/admin/email">{text.smtpGo}</Link>
                  </Button>
                </ListRow>
              )}
              {down.map((name) => (
                <ListRow key={name}>
                  <div className="flex-1">
                    <p className="font-semibold">
                      {fill(text.serviceDown, { service: text[name] })}
                    </p>
                    <p className="text-small text-muted">
                      {text.serviceDownHelp}
                    </p>
                  </div>
                </ListRow>
              ))}
              {certificateExpired && (
                <ListRow>
                  <div className="flex-1">
                    <p className="font-semibold">{text.certificateIssue}</p>
                    <p className="text-small text-muted">
                      {text.certificateIssueHelp}
                    </p>
                  </div>
                </ListRow>
              )}
              {backupMissing && (
                <ListRow>
                  <div className="flex-1">
                    <p className="font-semibold">{text.backupIssue}</p>
                    <p className="text-small text-muted">
                      {text.backupIssueHelp}
                    </p>
                  </div>
                </ListRow>
              )}
            </List>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 desk:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <section
              aria-labelledby="health-services"
              className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
            >
              <h2 id="health-services">{text.services}</h2>
              <Card padded>
                <Table className="min-w-0">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{text.service}</TableHead>
                      <TableHead>{text.state}</TableHead>
                      <TableHead>{text.detail}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {probes.map((name) => {
                      const result = snapshot[name];
                      if (!result) return null;
                      const detail =
                        name === "worker" && snapshot.jobs
                          ? fill(text.jobsQueued, {
                              count: number.format(
                                snapshot.jobs.pendingDispatches,
                              ),
                            })
                          : result.durationMs !== null
                            ? fill(text.responseTime, {
                                ms: number.format(result.durationMs),
                              })
                            : "";
                      return (
                        <TableRow key={name}>
                          <TableCell>{text[name]}</TableCell>
                          <TableCell>
                            <StatusMark
                              kind={
                                result.status === "available"
                                  ? "active"
                                  : result.status === "unavailable"
                                    ? "error"
                                    : "inactive"
                              }
                            >
                              {text[result.status]}
                            </StatusMark>
                          </TableCell>
                          <TableCell className="text-muted">{detail}</TableCell>
                        </TableRow>
                      );
                    })}
                    <TableRow>
                      <TableCell>{text.certificate}</TableCell>
                      <TableCell>
                        <StatusMark
                          kind={
                            certificateDays === undefined
                              ? "inactive"
                              : certificateDays < 0
                                ? "error"
                                : "active"
                          }
                        >
                          {certificateDays === undefined
                            ? text.unknown
                            : certificateDays < 0
                              ? text.expired
                              : text.valid}
                        </StatusMark>
                      </TableCell>
                      <TableCell className="text-muted">
                        {certificateDays === undefined
                          ? ""
                          : certificateDays < 0
                            ? fill(text.certificateExpired, {
                                date: when(snapshot.certificateExpiresAt!),
                              })
                            : fill(text.certificateDays, {
                                days: number.format(certificateDays),
                              })}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </Card>
            </section>
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-8">
              <section
                aria-labelledby="health-server"
                className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
              >
                <h2 id="health-server">{text.server}</h2>
                <Card padded className="grid gap-4">
                  <div className="grid gap-1.5">
                    <div className="flex justify-between gap-3">
                      <span className="font-semibold">{text.cpu}</span>
                      <span className="text-small text-muted">
                        {snapshot.cpuLoad
                          .map((value) => number.format(value))
                          .join(" / ")}
                      </span>
                    </div>
                  </div>
                  <Resource
                    label={text.memory}
                    used={
                      snapshot.memory.totalBytes - snapshot.memory.freeBytes
                    }
                    total={snapshot.memory.totalBytes}
                    summary={fill(text.used, {
                      used: gb(
                        snapshot.memory.totalBytes - snapshot.memory.freeBytes,
                      ),
                      total: gb(snapshot.memory.totalBytes),
                    })}
                  />
                  {snapshot.disk && snapshot.disk.totalBytes > 0 ? (
                    <Resource
                      label={text.disk}
                      used={snapshot.disk.totalBytes - snapshot.disk.freeBytes}
                      total={snapshot.disk.totalBytes}
                      summary={fill(text.used, {
                        used: gb(
                          snapshot.disk.totalBytes - snapshot.disk.freeBytes,
                        ),
                        total: gb(snapshot.disk.totalBytes),
                      })}
                    />
                  ) : (
                    <div className="flex justify-between gap-3">
                      <span className="font-semibold">{text.disk}</span>
                      <span className="text-small text-muted">
                        {text.unavailableValue}
                      </span>
                    </div>
                  )}
                </Card>
              </section>
              <section
                aria-labelledby="health-backup"
                className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3"
              >
                <h2 id="health-backup">{text.backup}</h2>
                <Card padded className="grid gap-1">
                  <p className="font-semibold">
                    {snapshot.lastSuccessfulBackupAt
                      ? fill(text.lastBackup, {
                          time: when(snapshot.lastSuccessfulBackupAt),
                        })
                      : text.noBackup}
                  </p>
                  <p className="text-small text-muted">{text.backupNote}</p>
                </Card>
              </section>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function Resource({
  label,
  used,
  total,
  summary,
}: {
  label: string;
  used: number;
  total: number;
  summary: string;
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="text-small text-muted">{summary}</span>
      </div>
      <Progress label={label} value={used} max={total} />
    </div>
  );
}
