import { expect, it, vi } from "vitest";
import { AdministrativeNotification1765756806970 } from "../modules/communications/src/infrastructure/migrations/1765756806970-administrative-notification";
import { UploadPolicy1765756807030 } from "../modules/content/src/infrastructure/migrations/1765756807030-upload-policy";
import { AdminActionChallenge1765756806940 } from "../modules/identity/src/infrastructure/migrations/1765756806940-admin-action-challenge";
import { AdministratorDeletion1765756806950 } from "../modules/identity/src/infrastructure/migrations/1765756806950-administrator-deletion";
import { PasswordRenewal1765756806990 } from "../modules/identity/src/infrastructure/migrations/1765756806990-password-renewal";
import { PanelSessionLimit1765756807010 } from "../modules/identity/src/infrastructure/migrations/1765756807010-panel-session-limit";
import { AdministratorDeletionRecovery1765756806960 } from "../modules/operations/src/infrastructure/migrations/1765756806960-administrator-deletion-recovery";
import { ScopedRestoreAuthorization1765756807000 } from "../modules/operations/src/infrastructure/migrations/1765756807000-scoped-restore-authorization";
import { Maintenance1765756807020 } from "../modules/operations/src/infrastructure/migrations/1765756807020-maintenance";
import { VersionLimit1765756807040 } from "../modules/publishing/src/infrastructure/migrations/1765756807040-version-limit";
import { RetiredSite1765756807100 } from "../modules/publishing/src/infrastructure/migrations/1765756807100-retired-site";
import { AdministratorSiteDeletion1765756806980 } from "../modules/sites/src/infrastructure/migrations/1765756806980-administrator-site-deletion";

it("prevents rollback from erasing pending restrictions, notifications, or configured limits", async () => {
  const protectedMigrations = [
    new AdministrativeNotification1765756806970(),
    new AdministratorDeletion1765756806950(),
    new PasswordRenewal1765756806990(),
    new PanelSessionLimit1765756807010(),
    new AdministratorDeletionRecovery1765756806960(),
    new Maintenance1765756807020(),
    new VersionLimit1765756807040(),
    new RetiredSite1765756807100(),
    new AdministratorSiteDeletion1765756806980(),
    new UploadPolicy1765756807030(),
  ];
  for (const migration of protectedMigrations) {
    const exists = vi.fn().mockResolvedValueOnce(true).mockResolvedValue(false);
    const ddl = {
      addColumn: vi.fn(),
      addColumns: vi.fn(),
      createTable: vi.fn(),
      dropColumn: vi.fn(),
      dropColumns: vi.fn(),
      dropTable: vi.fn(),
    };
    const runner = {
      ...ddl,
      manager: { getRepository: () => ({ existsBy: exists, exists }) },
    } as unknown as Parameters<typeof migration.up>[0];
    await migration.up(runner);
    expect(
      ddl.addColumn.mock.calls.length +
        ddl.addColumns.mock.calls.length +
        ddl.createTable.mock.calls.length,
    ).toBeGreaterThan(0);
    await expect(migration.down(runner)).rejects.toThrow("Refusing to discard");
    expect(ddl.dropColumn).not.toHaveBeenCalled();
    expect(ddl.dropColumns).not.toHaveBeenCalled();
    expect(ddl.dropTable).not.toHaveBeenCalled();
    await migration.down(runner);
    expect(
      ddl.dropColumn.mock.calls.length +
        ddl.dropColumns.mock.calls.length +
        ddl.dropTable.mock.calls.length,
    ).toBeGreaterThan(0);
  }
});

it("cascades ephemeral proofs with administrator lifecycle and drops only the dedicated proof tables", async () => {
  const createTable = vi.fn();
  const dropTable = vi.fn();
  for (const migration of [
    new AdminActionChallenge1765756806940(),
    new ScopedRestoreAuthorization1765756807000(),
  ]) {
    const runner = { createTable, dropTable } as unknown as Parameters<
      typeof migration.up
    >[0];
    await migration.up(runner);
    const table = createTable.mock.lastCall?.[0];
    expect(table).toMatchObject({
      foreignKeys: [
        { referencedTableName: "identity_admin_account", onDelete: "CASCADE" },
      ],
    });
    await migration.down(runner);
    expect(dropTable).toHaveBeenLastCalledWith(table.name);
  }
});
