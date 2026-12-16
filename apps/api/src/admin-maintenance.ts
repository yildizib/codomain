import type { MaintenanceCommand } from "@codomain/contracts/maintenance";
import { lockActiveAdmin } from "@codomain/identity/composition";
import {
  recordAdminAudit,
  saveMaintenance,
  type createLocalDataSource,
} from "@codomain/operations/composition";

export function changeMaintenance(
  database: ReturnType<typeof createLocalDataSource>,
  actor: Parameters<typeof lockActiveAdmin>[1],
  command: MaintenanceCommand,
) {
  return database.transaction(async (manager) => {
    if (!(await lockActiveAdmin(manager, actor))) return "unauthorized";
    const now = new Date();
    const { surface, window } = command;
    const next = window && {
      startsAt: new Date(window.startsAt),
      endsAt: new Date(window.endsAt),
      description: window.description,
    };
    if (next && (next.endsAt <= now || next.endsAt <= next.startsAt))
      return "invalid";
    await saveMaintenance(manager, surface, next);
    await recordAdminAudit(manager, {
      actor: actor.adminId,
      action: `maintenance.${surface}`,
      outcome: "succeeded",
      occurredAt: now,
      details: { next: window ? JSON.stringify(window) : "clear" },
    });
    return "changed";
  });
}
