const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Recovery } = require("../build/recovery");

test("unknown or expired recovery digest never invokes password hashing", async () => {
  let hashes = 0,
    queries = 0;
  const db = {
    query: async () => {
      queries++;
      return [];
    },
    transaction: () => {
      throw Error("unexpected transaction");
    },
  };
  const recovery = new Recovery(
    db,
    {},
    "fixture@example.test",
    "http://localhost",
    async () => {
      hashes++;
      return "unused";
    },
  );
  assert.equal(
    await recovery.redeem("a".repeat(64), "password-fixture"),
    false,
  );
  assert.equal(queries, 1);
  assert.equal(hashes, 0);
});

test("scheduled issuance returns while lookup or delivery is pending and handles failures", async () => {
  let resolveQuery,
    resolveMail,
    started = false;
  const db = {
    query: () =>
      new Promise((resolve) => {
        resolveQuery = resolve;
      }),
  };
  const transport = {
    sendMail: () => {
      started = true;
      return new Promise((resolve) => {
        resolveMail = resolve;
      });
    },
  };
  const recovery = new Recovery(
    db,
    transport,
    "fixture@example.test",
    "http://localhost",
  );
  assert.equal(recovery.schedule("owner@example.test"), undefined);
  await new Promise(setImmediate);
  assert.equal(started, false);
  resolveQuery([{ id: "1", recovery_recipient: "owner@example.test" }]);
  await new Promise(setImmediate);
  assert.equal(started, true);
  resolveMail();
  await new Promise(setImmediate);
  const failing = new Recovery(
    {
      query: async () => {
        throw Error("fixture failure");
      },
    },
    transport,
    "fixture@example.test",
    "http://localhost",
  );
  failing.schedule("owner@example.test");
  await new Promise(setImmediate);
});
