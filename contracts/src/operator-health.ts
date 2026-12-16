import { z } from "zod";

export const operatorHealthRoute = "admin/health";
const probe = z.strictObject({
  status: z.enum(["available", "unavailable", "unconfigured"]),
  durationMs: z.number().nonnegative().nullable(),
});
export const operatorHealthSchema = z.strictObject({
  observedAt: z.iso.datetime(),
  cpuLoad: z.array(z.number().nonnegative()).length(3),
  memory: z.strictObject({
    freeBytes: z.int().nonnegative(),
    totalBytes: z.int().positive(),
  }),
  disk: z
    .strictObject({
      freeBytes: z.int().nonnegative(),
      totalBytes: z.int().nonnegative(),
    })
    .nullable(),
  database: probe,
  redis: probe,
  smtpConfiguration: probe,
  api: probe.optional(),
  mcp: probe.optional(),
  web: probe.optional(),
  gateway: probe.optional(),
  worker: probe.optional(),
  scanner: probe.optional(),
  certificateExpiresAt: z.iso.datetime().nullable().optional(),
  lastSuccessfulBackupAt: z.iso.datetime().nullable().optional(),
  jobs: z
    .strictObject({
      pendingDispatches: z.int().nonnegative(),
      processing: z.int().nonnegative(),
      uncertain: z.int().nonnegative(),
    })
    .nullable(),
});
export type OperatorHealthSnapshot = z.infer<typeof operatorHealthSchema>;
