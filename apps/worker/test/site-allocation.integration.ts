import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createEmptySiteDraft } from "@codomain/content/composition";
import { lockVerifiedSiteOwner } from "@codomain/identity/composition";
import {
  recordSiteCreation,
  runSiteMutation,
} from "@codomain/operations/composition";
import { AllocateSite } from "@codomain/sites";
import { PostgresSiteAllocation } from "@codomain/sites/composition";
import { lockSiteCapacity } from "@codomain/usage/composition";
import { createWorkerDatabase } from "../src/database.ts";

if (process.env.CODOMAIN_INTEGRATION_FIXTURE !== "disposable")
  throw new Error("Run only against disposable integration services.");

const first = createWorkerDatabase(process.env);
const second = createWorkerDatabase(process.env);
await first.initialize();
try {
  await second.initialize();
  const owner = randomUUID();
  const another = randomUUID();
  const pending = randomUUID();
  const now = new Date();
  await first.getRepository("PasswordAccount").insert(
    [owner, another, pending].map((id) => ({
      id,
      email: `${id}@example.test`,
      passwordHash: null,
      language: "en",
      termsVersion: "fixture",
      privacyVersion: "fixture",
      acceptedAt: now,
      verifiedAt: id === pending ? null : now,
      sessionVersion: 0,
      loginOtpEnabled: false,
    })),
  );
  const ports = {
    lockCapacity: lockSiteCapacity,
    lockEligibleOwner: lockVerifiedSiteOwner,
    createDraft: createEmptySiteDraft,
    recordActivity: recordSiteCreation,
  };
  const mandatory = new Set(["panel"]);
  const a = new AllocateSite(
    new PostgresSiteAllocation(first, ports, mandatory),
  );
  const b = new AllocateSite(
    new PostgresSiteAllocation(second, ports, mandatory),
  );
  const create = (useCase: AllocateSite, accountId: string, label: string) =>
    useCase.create({ accountId, channel: "panel" }, { name: label, label });

  const addressRace = await Promise.all([
    create(a, owner, "shared-address"),
    create(b, another, "shared-address"),
  ]);
  assert.deepEqual(addressRace.map(({ status }) => status).sort(), [
    "address-unavailable",
    "created",
  ]);
  const winner = addressRace[0]?.status === "created" ? owner : another;
  for (let n = 1; n <= 3; n++) {
    assert.equal((await create(a, winner, `filler-${n}`)).status, "created");
  }
  const slotRace = await Promise.all([
    create(a, winner, "last-slot-a"),
    create(b, winner, "last-slot-b"),
  ]);
  assert.deepEqual(slotRace.map(({ status }) => status).sort(), [
    "capacity",
    "created",
  ]);
  assert.equal(
    (await create(a, pending, "pending-address")).status,
    "owner-ineligible",
  );
  assert.equal(
    (await create(a, another, "panel")).status,
    "address-unavailable",
  );

  const rollback = new AllocateSite(
    new PostgresSiteAllocation(
      first,
      {
        ...ports,
        async recordActivity() {
          throw new Error("site activity rollback fixture");
        },
      },
      mandatory,
    ),
  );
  const loser = winner === owner ? another : owner;
  await assert.rejects(
    create(rollback, loser, "rollback-address"),
    /rollback fixture/,
  );
  assert.equal((await create(a, loser, "rollback-address")).status, "created");
  assert.equal(await first.getRepository("Site").count(), 6);
  assert.equal(await first.getRepository("HostnameClaim").count(), 6);
  assert.equal(await first.getRepository("SiteDraft").count(), 6);
  assert.equal(await first.getRepository("SiteActivity").count(), 6);
  const key = randomUUID();
  const replay = (database: typeof first, fingerprint: string) =>
    runSiteMutation(
      database,
      loser,
      key,
      fingerprint,
      (manager) =>
        create(
          new AllocateSite(
            new PostgresSiteAllocation(manager, ports, mandatory),
          ),
          loser,
          "once-only",
        ),
      (result) => result as Awaited<ReturnType<typeof create>>,
    );
  const sameKey = await Promise.all([
    replay(first, "a".repeat(64)),
    replay(second, "a".repeat(64)),
  ]);
  assert.equal(sameKey[0]?.status, "result");
  if (sameKey[0]?.status === "result")
    assert.equal(sameKey[0].result.status, "created");
  assert.deepEqual(sameKey[0], sameKey[1]);
  assert.deepEqual(await replay(second, "b".repeat(64)), {
    status: "conflict",
  });
  assert.equal(await first.getRepository("SiteDraft").count(), 7);
  console.log(
    "PASS: site address and last-slot races, eligibility and transaction rollback",
  );
} finally {
  if (second.isInitialized) await second.destroy();
  await first.destroy();
}
