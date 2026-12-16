import { z } from "zod";

export const maintenanceSurfaceSchema = z.enum([
  "landing",
  "registration",
  "dashboard",
  "mcp",
  "uploads",
  "publishing",
  "draft-preview",
  "live",
]);
export type MaintenanceSurface = z.infer<typeof maintenanceSurfaceSchema>;
export const maintenanceRoute = "admin/maintenance";
export const maintenanceWindowSchema = z.strictObject({
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  description: z.strictObject({
    en: z.string().trim().min(1).max(500),
    tr: z.string().trim().min(1).max(500),
  }),
});
export const maintenanceCommandSchema = z.strictObject({
  surface: maintenanceSurfaceSchema,
  window: maintenanceWindowSchema.nullable(),
});
export type MaintenanceCommand = z.infer<typeof maintenanceCommandSchema>;
