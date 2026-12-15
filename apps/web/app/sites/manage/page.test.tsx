import { Window } from "happy-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import ManageSitesPage from "./page";
import { DraftLeaseActions } from "./draft-lease-actions";
import { VersionActions } from "./version-actions";
import { VersionSeo } from "./version-seo";

const respond = vi.fn<typeof fetch>();
vi.mock("../../../src/api-client", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../../src/api-client")>();
  return {
    createPanelApi: () => {
      const api = original.createPanelApi("http://localhost");
      api.use({ onRequest: ({ request }) => respond(request) });
      return api;
    },
  };
});
it("loads localized SEO reports, compares versions and retries a failed analysis request", async () => {
  const browser = new Window({ url: "http://localhost/sites/manage" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const siteId = crypto.randomUUID();
  const versions = [3, 2, 1].map((number) => ({
    id: crypto.randomUUID(),
    number,
    description: "",
    live: false,
    createdAt: new Date().toISOString(),
    trashExpiresAt: number === 1 ? new Date().toISOString() : null,
  }));
  const requests: (string | null)[] = [];
  let queued = false;
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.method === "POST") {
      expect(request.headers.get("X-CSRF-Token")).toBe("proof");
      expect(await request.json()).toEqual({ action: "analyze" });
      requests.push(request.headers.get("Idempotency-Key"));
      if (requests.length === 1) return new Response(null, { status: 503 });
      queued = true;
      return Response.json({ status: "queued" });
    }
    const score = request.url.includes(versions[0]!.id) ? 70 : 50;
    return Response.json({
      status: queued ? "pending" : "completed",
      analyzedAt: new Date().toISOString(),
      report: {
        rubric: 1,
        discoverySource: "explicit",
        score,
        earned: score,
        available: 100,
        unevaluatedRoutes: ["/client"],
        pages: [
          {
            path: "/",
            score,
            earned: score,
            available: 100,
            findings: [
              {
                criterion: "internalReferences",
                code: "broken-reference",
                outcome: "high",
                reference: "/missing",
                pointsAtStake: 10,
                line: 5,
              },
            ],
          },
        ],
      },
    });
  });
  const click = (caption: string) =>
    act(async () => {
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === caption)!
        .click();
    });
  try {
    await act(async () =>
      root.render(
        <VersionSeo siteId={siteId} versions={versions} language="tr" />,
      ),
    );
    expect(
      document.querySelectorAll("option[value='" + versions[2]!.id + "']"),
    ).toHaveLength(0);
    await act(async () => {
      const [primary, select] = document.querySelectorAll("select");
      primary!.value = versions[1]!.id;
      primary!.dispatchEvent(
        new browser.Event("change", { bubbles: true }) as unknown as Event,
      );
      primary!.value = versions[0]!.id;
      primary!.dispatchEvent(
        new browser.Event("change", { bubbles: true }) as unknown as Event,
      );
      select!.value = versions[1]!.id;
      select!.dispatchEvent(
        new browser.Event("change", { bubbles: true }) as unknown as Event,
      );
    });
    await click("Raporları oku veya yenile");
    expect(document.body.textContent).toContain("Puan farkı: +20");
    expect(document.body.textContent).toContain("Dahili başvuru bulunamadı");
    expect(document.body.textContent).toContain("Satır 5");
    expect(document.body.textContent).toContain("/client");
    await click("Analizi sıraya al");
    expect(document.body.textContent).toContain("SEO raporu yüklenemedi");
    await click("Analizi sıraya al");
    expect(requests).toEqual([expect.any(String), requests[0]]);
    expect(document.body.textContent).toContain("Analiz sırada");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    await browser.close();
  }
});

it("publishes the selected version, asks before replacing an edited draft and takes the site offline", async () => {
  const browser = new Window({ url: "http://localhost/sites/manage" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  let live = false;
  let enabled = true;
  let revision = 2;
  const requests: unknown[] = [];
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected HTTP request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.url.endsWith("/draft-lease"))
      return Response.json({ status: "read", draftId, revision: 2 });
    if (request.url.endsWith("/indexing")) {
      if (request.method === "POST") {
        expect(request.headers.get("X-CSRF-Token")).toBe("proof");
        enabled = ((await request.json()) as { enabled: boolean }).enabled;
      }
      return Response.json({ enabled });
    }
    if (request.url.endsWith("/draft-routing")) {
      if (request.method === "POST") {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        const body = (await request.json()) as {
          revision: number;
          settings: { redirects: unknown[] };
        };
        expect(body.revision).toBe(revision);
        if (body.settings.redirects.length)
          return Response.json({ status: "invalid-redirects" });
        return Response.json({
          status: "saved",
          draftId,
          revision: ++revision,
        });
      }
      return Response.json({
        draftId,
        revision,
        settings: { spa: false, redirects: [], sitemapRoutes: [] },
      });
    }
    if (request.method === "GET")
      return Response.json([
        {
          id: versionId,
          number: 1,
          description: "Fixture",
          createdAt: new Date().toISOString(),
          live,
          trashExpiresAt: null,
        },
      ]);
    expect(request.url).toContain(`sites/${siteId}/publication`);
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    const body = (await request.json()) as {
      kind: string;
      replacement?: { decision?: { action: string } };
    };
    requests.push(body);
    if (body.kind === "unpublish") {
      live = false;
      return Response.json({ status: "unpublished" });
    }
    if (body.replacement && !body.replacement.decision)
      return Response.json({ status: "decision-required" });
    live = true;
    return Response.json({ status: "published", versionId });
  });
  const click = (caption: string) =>
    act(async () => {
      [...document.querySelectorAll("button")]
        .find((button) => button.textContent === caption)!
        .click();
    });
  try {
    await act(async () =>
      root.render(<VersionActions siteId={siteId} language="en" />),
    );
    await click("Manage versions");
    await click("Manage live indexing");
    expect(document.body.textContent).toContain("Live indexing is allowed.");
    await click("Disable live indexing");
    expect(document.body.textContent).toContain("Live indexing is disabled.");
    await click("Manage draft routing");
    await click("Add redirect");
    await click("Save draft routing");
    expect(document.body.textContent).toContain("avoid duplicate redirects");
    await click("Remove redirect");
    await click("Save draft routing");
    expect(document.body.textContent).toContain("Draft routing saved.");
    await click("Publish version");
    expect(requests).toHaveLength(0);
    await click("Publish and replace the draft");
    expect(document.body.textContent).toContain(
      "Choose whether to save or discard",
    );
    await click("Discard edits and continue");
    expect(requests).toEqual([
      { kind: "publish", versionId, replacement: { draftId, revision: 2 } },
      {
        kind: "publish",
        versionId,
        replacement: { draftId, revision: 2, decision: { action: "discard" } },
      },
    ]);
    expect(document.body.textContent).toContain("Version published.");
    await click("Take site offline");
    await click("Confirm taking the site offline");
    expect(document.body.textContent).toContain("Site is offline.");
    await click("Publish version");
    await click("Confirm publication and keep the draft");
    expect(requests.at(-1)).toEqual({ kind: "publish", versionId });
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    await browser.close();
  }
});
it("confirms Dashboard version deletion and requires a separate choice to replace edited drafts", async () => {
  const browser = new Window({ url: "http://localhost/sites/manage" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const siteId = crypto.randomUUID();
  const versionId = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const version = {
    id: versionId,
    number: 2,
    description: "Second",
    createdAt: new Date().toISOString(),
    live: false,
    trashExpiresAt: null,
  };
  const actions: unknown[] = [];
  let inTrash = false;
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected HTTP request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified: true, csrfToken: "proof" });
    if (request.url.endsWith("/draft-lease"))
      return Response.json({
        status: "read",
        draftId,
        revision: 2,
        lease: null,
      });
    if (request.method === "GET")
      return Response.json([
        {
          ...version,
          trashExpiresAt: inTrash ? new Date().toISOString() : null,
        },
      ]);
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    expect(request.headers.get("Idempotency-Key")).toBeTruthy();
    const body = (await request.json()) as {
      action?: string;
      decision?: { action: string };
    };
    actions.push(body);
    if (request.url.endsWith("/draft-reset"))
      return Response.json({
        status:
          body.decision?.action === "discard" ? "reset" : "decision-required",
      });
    inTrash = body.action === "trash";
    return Response.json({ status: inTrash ? "trashed" : "restored" });
  });
  const click = (caption: string) =>
    act(async () => {
      const button = [...document.querySelectorAll("button")].find(
        (item) => item.textContent === caption,
      );
      expect(button).toBeDefined();
      button!.click();
    });
  try {
    await act(async () =>
      root.render(<VersionActions siteId={siteId} language="en" />),
    );
    await click("Manage versions");
    await click("Move to version trash");
    expect(actions).toHaveLength(0);
    await click("Confirm move to version trash");
    expect(actions[0]).toEqual({ action: "trash", versionId, confirmed: true });
    await click("Restore version");
    expect(actions[1]).toEqual({ action: "restore", versionId });
    await click("Reset draft");
    expect(document.body.textContent).toContain(
      "Choose whether to save or discard",
    );
    await click("Discard edits and continue");
    expect(actions[3]).toEqual({
      draftId,
      revision: 2,
      target: { kind: "latest" },
      decision: { action: "discard" },
    });
    expect(document.body.textContent).toContain("Draft reset.");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    await browser.close();
  }
});

it("requires confirmation before releasing a lease and preserves the retry key", async () => {
  const browser = new Window({ url: "http://localhost/sites/manage" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const siteId = crypto.randomUUID();
  const leaseId = crypto.randomUUID();
  const keys: (string | null)[] = [];
  let readable = false;
  let verified = false;
  let processingUntil: string | undefined = new Date().toISOString();
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected HTTP request");
    if (request.url.endsWith("/account/session"))
      return Response.json({ verified, csrfToken: "proof" });
    expect(request.url).toContain(`/sites/${siteId}/draft-lease`);
    if (request.method === "GET") {
      if (!readable) return Response.json({}, { status: 503 });
      return Response.json({
        status: "read",
        draftId: crypto.randomUUID(),
        revision: 0,
        lease: {
          id: leaseId,
          expiresAt: new Date().toISOString(),
          processingUntil,
          released: false,
        },
      });
    }
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    keys.push(request.headers.get("Idempotency-Key"));
    const body = await request.json();
    expect(body).toEqual({
      leaseId,
      processing: processingUntil ? "finish" : "cancel",
    });
    if (keys.length === 1) throw new Error("Connection lost");
    return Response.json({
      status: processingUntil ? "finishing" : "released",
    });
  });
  const click = (caption: string) =>
    act(async () => {
      const button = [...document.querySelectorAll("button")].find(
        (element) => element.textContent === caption,
      );
      expect(button).toBeDefined();
      button!.click();
    });
  try {
    await act(async () =>
      root.render(<DraftLeaseActions siteId={siteId} language="en" />),
    );
    await click("Check draft editing lease");
    expect(document.querySelector("[role=alert]")?.textContent).toContain(
      "Try again",
    );
    readable = true;
    await click("Check draft editing lease");
    await click("Force release the editing lease?");
    await click("Keep lease");
    await click("Force release the editing lease?");
    expect(keys).toEqual([]);
    await click("Force release and let current processing finish");
    expect(keys).toEqual([]);
    verified = true;
    await click("Force release and let current processing finish");
    expect(document.querySelector("[role=alert]")?.textContent).toContain(
      "Try again",
    );
    await click("Force release and let current processing finish");
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(document.body.textContent).toContain(
      "Only the current operation may finish.",
    );
    processingUntil = undefined;
    await click("Check draft editing lease");
    await click("Force release the editing lease?");
    await click("Confirm force release");
    expect(keys[2]).not.toBe(keys[1]);
    expect(document.body.textContent).toContain(
      "The editing lease was released.",
    );
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    vi.unstubAllGlobals();
  }
});

it("requires explicit alternative selection and canonical deletion confirmation after offline restoration", async () => {
  const browser = new Window({ url: "http://localhost/sites/manage" });
  browser.document.body.innerHTML = "<div></div>";
  vi.stubGlobal("window", browser);
  vi.stubGlobal("self", browser);
  vi.stubGlobal("document", browser.document);
  vi.stubGlobal("FormData", browser.FormData);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(document.querySelector("div")!);
  const id = crypto.randomUUID();
  let site = {
    id,
    state: "online",
    name: "Atlas",
    label: "atlas",
    hostname: "atlas.example.test",
    trashExpiresAt: null as string | null,
  };
  let catalogFailure = true;
  let verified = false;
  const attempts: {
    key: string | null;
    action: string;
    label?: string;
    confirmation?: string;
  }[] = [];
  respond.mockImplementation(async (request) => {
    if (!(request instanceof Request)) throw new Error("Expected HTTP request");
    if (request.method === "GET") {
      if (request.url.endsWith("/account/session"))
        return Response.json({ verified, csrfToken: "proof" });
      if (catalogFailure) throw new Error("Connection lost");
      return Response.json([site]);
    }
    const body = (await request.json()) as {
      action: string;
      label?: string;
      confirmation?: string;
    };
    expect(request.headers.get("X-CSRF-Token")).toBe("proof");
    attempts.push({ key: request.headers.get("Idempotency-Key"), ...body });
    if (attempts.length === 1) throw new Error("Connection lost");
    if (body.action === "rename") {
      if (body.label === "panel")
        return Response.json({
          status: "address-unavailable",
          suggestions: ["panel-2", "panel-3", "panel-4", "panel-5", "panel-6"],
        });
      site = { ...site, label: "panel-2", hostname: "panel-2.example.test" };
      return Response.json({
        status: "changed",
        label: site.label,
        hostname: site.hostname,
      });
    }
    if (body.action === "trash") {
      const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      site = { ...site, state: "trash", trashExpiresAt: expiresAt };
      return Response.json({ status: "trashed", expiresAt });
    }
    if (body.action === "restore") {
      if (attempts.length === 5)
        return Response.json({ status: "capacity", limit: 5, inUse: 5 });
      site = { ...site, state: "offline", trashExpiresAt: null };
      return Response.json({
        status: "restored",
        label: site.label,
        hostname: site.hostname,
      });
    }
    if (body.confirmation !== site.label)
      return Response.json({ status: "confirmation-mismatch" });
    site = { ...site, state: "purging" };
    return Response.json({ status: "deletion-pending" });
  });
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find(
      (element) => element.textContent === label,
    );
  const click = (label: string) => act(async () => button(label)!.click());
  const submit = () =>
    act(async () => {
      const label =
        document.querySelector<HTMLInputElement>("input[name=label]");
      if (label?.value === "") label.value = "panel";
      document.querySelector("form")!.requestSubmit();
    });
  const fill = (name: string, value: string) =>
    act(async () => {
      const input = document.querySelector(`input[name=${name}]`);
      Object.getOwnPropertyDescriptor(
        browser.HTMLInputElement.prototype,
        "value",
      )?.set?.call(input, value);
      input!.dispatchEvent(
        new browser.Event("input", { bubbles: true }) as unknown as Event,
      );
    });
  try {
    await act(async () => root.render(<ManageSitesPage />));
    expect(document.querySelector("[role=alert]")?.textContent).toContain(
      "Try again",
    );
    catalogFailure = false;
    await click("Refresh site list");
    await fill("label", "panel");
    await submit();
    expect(attempts).toHaveLength(0);
    verified = true;
    await submit();
    expect(document.querySelector("[role=alert]")?.textContent).toContain(
      "Try again",
    );
    await submit();
    expect(attempts[1]).toEqual(attempts[0]);
    expect(document.querySelectorAll("li button")).toHaveLength(5);
    await click("panel-2");
    expect(attempts).toHaveLength(2);
    await submit();
    expect(document.body.textContent).toContain(
      "panel-2.example.test · Online",
    );
    await click("Move to trash");
    expect(document.querySelector("time")?.textContent).toContain("UTC");
    await click("Restore offline");
    expect(document.querySelector("[role=status]")?.textContent).toContain(
      "5/5",
    );
    await click("Restore offline");
    expect(document.body.textContent).toContain(
      "panel-2.example.test · Offline",
    );
    await click("Move to trash");
    await fill("confirmation", "wrong");
    await submit();
    expect(document.querySelector("[role=status]")?.textContent).toContain(
      "does not match",
    );
    await fill("confirmation", "panel-2");
    await submit();
    expect(document.body.textContent).toContain("Deletion pending protection");
    expect(button("Restore offline")).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    vi.unstubAllGlobals();
  }
});
