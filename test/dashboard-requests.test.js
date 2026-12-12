const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate } = require("node:timers/promises");
const { lastValueFrom, Subject } = require("rxjs");
const { DashboardRequests } = require("../build/dashboard-requests");

test("dashboard drain waits for handler work even after unsubscription", async () => {
  const dashboard = new DashboardRequests();
  const handler = new Subject();
  const response = dashboard.intercept(null, { handle: () => handler });
  const subscription = response.subscribe();
  subscription.unsubscribe();
  assert.equal(handler.observed, true);

  dashboard.stopAccepting();
  assert.throws(
    () => dashboard.intercept(null, { handle: () => assert.fail("admitted") }),
    { status: 503 },
  );
  let drained = false;
  const drain = dashboard.drain().then(() => (drained = true));
  await setImmediate();
  assert.equal(drained, false);
  handler.next("handled");
  handler.complete();
  await drain;
  assert.equal(handler.observed, false);
});

test("a handler error is delivered to Nest and releases the drain", async () => {
  const dashboard = new DashboardRequests();
  const handler = new Subject();
  const response = dashboard.intercept(null, { handle: () => handler });
  const failure = new Error("Handler failed");
  const delivered = assert.rejects(lastValueFrom(response), failure);
  dashboard.stopAccepting();
  handler.error(failure);
  await delivered;
  await dashboard.drain();
});
