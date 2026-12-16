import {
  EntitySchema,
  LessThanOrEqual,
  MoreThan,
  type EntityManager,
} from "typeorm";

export interface MaintenanceWindow {
  surface: string;
  startsAt: Date;
  endsAt: Date;
  description: { en: string; tr: string };
}

export const maintenanceWindows = new EntitySchema<MaintenanceWindow>({
  name: "MaintenanceWindow",
  tableName: "operations_maintenance_window",
  columns: {
    surface: { type: "varchar", length: 32, primary: true },
    startsAt: { name: "starts_at", type: "timestamptz" },
    endsAt: { name: "ends_at", type: "timestamptz" },
    description: { type: "jsonb" },
  },
});

export function activeMaintenance(
  manager: EntityManager,
  surface: string,
  now = new Date(),
) {
  return manager.getRepository(maintenanceWindows).findOneBy({
    surface,
    startsAt: LessThanOrEqual(now),
    endsAt: MoreThan(now),
  });
}

export async function saveMaintenance(
  manager: EntityManager,
  surface: string,
  window: Omit<MaintenanceWindow, "surface"> | null,
) {
  const windows = manager.getRepository(maintenanceWindows);
  if (!window) await windows.delete({ surface });
  else await windows.upsert({ surface, ...window }, ["surface"]);
}

export function maintenanceUnavailable(
  window: MaintenanceWindow,
  language: "en" | "tr",
  now = new Date(),
) {
  const retryAfter = Math.max(
    1,
    Math.ceil((window.endsAt.getTime() - now.getTime()) / 1000),
  );
  return {
    headers: {
      "Cache-Control": "no-store",
      "Content-Language": language,
      "Content-Type": "text/plain; charset=utf-8",
      "Retry-After": String(retryAfter),
    },
    body: `${window.description[language]}\n${language === "tr" ? "Beklenen bitiş" : "Expected end"}: ${window.endsAt.toISOString()}\n`,
  };
}
