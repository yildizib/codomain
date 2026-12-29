import type { EntityManager } from "typeorm";
import { expect, it } from "vitest";
import { uploadDefaults } from "../src/domain/upload-manifest";
import {
  readUploadPolicy,
  resolveUploadPolicy,
} from "../src/infrastructure/upload-policy";

const manager = (rows: object[]) =>
  ({
    getRepository: () => ({ findBy: async () => rows }),
  }) as unknown as EntityManager;

it("reports whether each upload limit comes from the account, the platform or the built-in default", async () => {
  const rows = [
    { scope: "acc", resource: "fileBytes", value: 11 },
    { scope: "default", resource: "fileBytes", value: 22 },
    { scope: "default", resource: "batchBytes", value: 33 },
  ];
  const resolved = await resolveUploadPolicy(manager(rows), "acc");
  expect(resolved.fileBytes).toEqual({ value: 11, source: "account" });
  expect(resolved.batchBytes).toEqual({ value: 33, source: "default" });
  expect(resolved.batchFiles).toEqual({
    value: uploadDefaults.batchFiles,
    source: "default",
  });
  expect(await readUploadPolicy(manager(rows), "acc")).toMatchObject({
    fileBytes: 11,
    batchBytes: 33,
    batchFiles: uploadDefaults.batchFiles,
  });
});
