import { expect, it, vi } from "vitest";
import { submitConfiguredMailWithReceipt } from "../modules/communications/dist/composition.js";
import { deliverOperatorAlerts } from "../apps/worker/src/operator-alerts";

vi.mock("../modules/communications/dist/composition.js", async (load) => ({
  ...(await load<
    typeof import("../modules/communications/dist/composition.js")
  >()),
  submitConfiguredMailWithReceipt: vi.fn(),
}));

it("localizes critical-operation alerts and throttles each verified operator after SMTP acceptance", async () => {
  const existsBy = vi.fn().mockResolvedValue(false);
  const find = vi.fn().mockResolvedValue([
    { id: "first", email: "first@example.test", language: "tr" },
    { id: "second", email: "second@example.test", language: "en" },
  ]);
  const insert = vi.fn();
  const update = vi.fn();
  const manager = {
    getRepository: () => ({ existsBy, find, insert, update }),
  } as unknown as Parameters<typeof deliverOperatorAlerts>[0];
  const set = vi.fn().mockResolvedValue("OK");
  const expire = vi.fn();
  const redis = { set, expire } as unknown as Parameters<
    typeof deliverOperatorAlerts
  >[1];
  const readSmtp = vi.fn().mockResolvedValue({
    connection: { kind: "local" },
    sender: { name: "Codomain", address: "codomain@example.test" },
    connectionTimeoutMs: 5000,
  });
  const send = vi.mocked(submitConfiguredMailWithReceipt);
  const check = () =>
    deliverOperatorAlerts(
      manager,
      redis,
      readSmtp,
      new Date(),
      "http://localhost:8080",
    );

  await check();
  expect(readSmtp).not.toHaveBeenCalled();
  existsBy.mockResolvedValue(true);
  readSmtp.mockResolvedValueOnce(undefined);
  await check();
  expect(find).not.toHaveBeenCalled();

  set.mockResolvedValueOnce("OK").mockResolvedValueOnce(null);
  send.mockResolvedValueOnce({ outcome: "sent", responseCode: 250 });
  await check();
  expect(send).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ connectionTimeoutMs: 2000 }),
    expect.objectContaining({
      to: "first@example.test",
      subject: "Codomain kritik iş uyarısı",
    }),
  );
  expect(insert).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      recipient: "first@example.test",
      template: "operator-alert",
      language: "tr",
    }),
  );
  expect(expire).toHaveBeenCalledExactlyOnceWith(
    "codomain:operator-alert:critical-jobs:first",
    86_400,
  );

  set.mockResolvedValueOnce(null).mockResolvedValueOnce("OK");
  send.mockResolvedValueOnce({ outcome: "transient", responseCode: 451 });
  await expect(check()).rejects.toThrow(
    "Unable to deliver one or more operator alerts.",
  );
  expect(send).toHaveBeenLastCalledWith(
    expect.any(Object),
    expect.objectContaining({
      to: "second@example.test",
      subject: "Codomain critical job alert",
    }),
  );
  expect(expire).toHaveBeenCalledTimes(1);
  expect(update).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({
      status: "failed",
      responseCode: 451,
      error: "smtp-temporary",
    }),
  );
});
