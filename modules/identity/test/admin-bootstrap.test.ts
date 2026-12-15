import { expect, it } from "vitest";
import { AdminBootstrap } from "../src/application/admin-bootstrap.js";
import {
  bootstrapLifetimeMs,
  hasSetupGrant,
  type BootstrapState,
} from "../src/domain/admin-setup.js";

it("exchanges only the current token once and preserves the setup deadline", async () => {
  let current: BootstrapState = {
    tokenDigest: null,
    grantDigest: null,
    expiresAt: 0,
    completed: false,
  };
  let sequence = 0;
  let now = 0;
  const actions: string[] = [];
  const bootstrap = new AdminBootstrap(
    {
      async update(change, action) {
        const next = change(current);
        if (!next) return false;
        current = next;
        actions.push(action);
        return true;
      },
    },
    {
      newLinkToken() {
        const secret = `token-${++sequence}`;
        return { secret, digest: `digest:${secret}` };
      },
      digestLinkToken: (secret) =>
        secret.startsWith("token-") ? `digest:${secret}` : undefined,
    },
    () => now,
  );

  const first = await bootstrap.issue();
  const currentToken = await bootstrap.issue();
  expect(await bootstrap.claim(first!)).toBeUndefined();
  expect(await bootstrap.claim("invalid")).toBeUndefined();
  now = bootstrapLifetimeMs - 1;
  const [firstClaim, secondClaim] = await Promise.all([
    bootstrap.claim(currentToken!),
    bootstrap.claim(currentToken!),
  ]);
  expect(firstClaim).toBeDefined();
  expect(secondClaim).toBeUndefined();
  expect(await bootstrap.issue()).toBeUndefined();
  expect(hasSetupGrant(current, `digest:${firstClaim}`, now)).toBe(true);
  expect(current.tokenDigest).toBeNull();
  expect(current.expiresAt).toBe(bootstrapLifetimeMs);
  now++;
  expect(hasSetupGrant(current, `digest:${firstClaim}`, now)).toBe(false);
  const replacement = await bootstrap.issue();
  now += bootstrapLifetimeMs;
  expect(await bootstrap.claim(replacement!)).toBeUndefined();
  current.completed = true;
  expect(await bootstrap.issue()).toBeUndefined();
  expect(actions).toEqual([
    "bootstrap.issued",
    "bootstrap.issued",
    "bootstrap.claimed",
    "bootstrap.issued",
  ]);
});
