import type { IncomingMessage, ServerResponse } from "node:http";
import { expect, it, vi } from "vitest";
import { changeMaintenance } from "../apps/api/src/admin-maintenance";
import {
  applyHttpMaintenance,
  maintenanceSurface,
} from "../apps/api/src/maintenance-http";
import { activeMaintenance } from "../modules/operations/src/infrastructure/maintenance";

const audit = vi.hoisted(() => vi.fn());
vi.mock("../modules/identity/dist/composition.js", () => ({
  lockActiveAdmin: async (_manager: unknown, actor: { version: number }) =>
    actor.version === 1,
}));
vi.mock("../modules/operations/dist/composition.js", async () => ({
  ...(await import("../modules/operations/src/infrastructure/maintenance")),
  recordAdminAudit: audit,
}));

it("schedules and clears independent windows while rejecting invalid or unauthorized changes", async () => {
  const upsert = vi.fn();
  const remove = vi.fn();
  const findOneBy = vi.fn().mockResolvedValue(null);
  const manager = {
    getRepository: () => ({ upsert, delete: remove, findOneBy }),
  } as unknown as Parameters<typeof activeMaintenance>[0];
  const database = {
    transaction: (apply: (transaction: typeof manager) => unknown) =>
      apply(manager),
  } as unknown as Parameters<typeof changeMaintenance>[0];
  const actor = { adminId: crypto.randomUUID(), version: 1 };
  const startsAt = new Date(Date.now() + 1000).toISOString();
  const endsAt = new Date(Date.now() + 60_000).toISOString();
  const description = {
    en: "Deploying an update.",
    tr: "Güncelleme uygulanıyor.",
  };
  const command = {
    surface: "live" as const,
    window: { startsAt, endsAt, description },
  };
  expect(
    await changeMaintenance(database, { ...actor, version: 2 }, command),
  ).toBe("unauthorized");
  expect(
    await changeMaintenance(database, actor, {
      ...command,
      window: { ...command.window, endsAt: startsAt },
    }),
  ).toBe("invalid");
  expect(upsert).not.toHaveBeenCalled();
  expect(await changeMaintenance(database, actor, command)).toBe("changed");
  expect(upsert).toHaveBeenCalledWith(
    {
      surface: "live",
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      description,
    },
    ["surface"],
  );
  expect(await activeMaintenance(manager, "dashboard")).toBeNull();
  expect(findOneBy).toHaveBeenCalledWith(
    expect.objectContaining({ surface: "dashboard" }),
  );
  expect(
    await changeMaintenance(database, actor, { surface: "live", window: null }),
  ).toBe("changed");
  expect(remove).toHaveBeenCalledWith({ surface: "live" });
  expect(audit).toHaveBeenLastCalledWith(
    manager,
    expect.objectContaining({
      actor: actor.adminId,
      action: "maintenance.live",
      details: { next: "clear" },
    }),
  );
});

it("returns localized 503 and Retry-After only on the active surface, leaving administration available", async () => {
  const request = (url: string, method = "GET", host?: string) =>
    ({
      url,
      method,
      headers: {
        "accept-language": "en;q=0.4, tr;q=0.9",
        "x-codomain-draft-host": host,
      },
    }) as unknown as IncomingMessage;
  expect(maintenanceSurface(request("/api/v1/account/register", "POST"))).toBe(
    "registration",
  );
  expect(
    maintenanceSurface(request("/api/v1/sites/current/publication", "POST")),
  ).toBe("publishing");
  expect(
    maintenanceSurface(
      request("/_delivery/customer", "GET", "pr-123.example.test"),
    ),
  ).toBe("draft-preview");
  expect(
    maintenanceSurface(request("/_delivery/draft", "GET", "example.test")),
  ).toBe("live");
  expect(maintenanceSurface(request("/_maintenance/landing"))).toBe("landing");
  expect(maintenanceSurface(request("/_maintenance/dashboard"))).toBe(
    "dashboard",
  );
  expect(maintenanceSurface(request("/api/v1/account/usage?tab=storage"))).toBe(
    "dashboard",
  );
  const active = vi.fn(async (surface) =>
    surface === "live"
      ? {
          surface,
          startsAt: new Date(Date.now() - 10_000),
          endsAt: new Date(Date.now() + 30_000),
          description: { en: "Live maintenance.", tr: "Yayın bakımı." },
        }
      : null,
  );
  const runtime = { activeMaintenance: active } as unknown as Parameters<
    typeof applyHttpMaintenance
  >[0];
  const end = vi.fn();
  const writeHead = vi.fn().mockReturnValue({ end });
  const response = { writeHead } as unknown as ServerResponse;
  const next = vi.fn();
  await applyHttpMaintenance(
    runtime,
    request("/api/v1/admin/session"),
    response,
    next,
  );
  expect(active).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledExactlyOnceWith();
  await applyHttpMaintenance(
    runtime,
    request("/_maintenance/dashboard"),
    response,
    next,
  );
  expect(writeHead).toHaveBeenLastCalledWith(204);
  await applyHttpMaintenance(
    runtime,
    request("/_delivery/draft"),
    response,
    next,
  );
  expect(writeHead).toHaveBeenLastCalledWith(
    503,
    expect.objectContaining({
      "Retry-After": "30",
      "Content-Language": "tr",
      "Cache-Control": "no-store",
    }),
  );
  expect(end).toHaveBeenLastCalledWith(
    expect.stringContaining("Yayın bakımı."),
  );
  await applyHttpMaintenance(
    runtime,
    request("/_delivery/draft", "HEAD"),
    response,
    next,
  );
  expect(end).toHaveBeenLastCalledWith(undefined);
});
