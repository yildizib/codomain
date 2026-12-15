import { Table, type MigrationInterface, type QueryRunner } from "typeorm";
import { passwordAccount } from "../account-schema.js";
import {
  adminAccount,
  adminAudit,
  adminSetup,
  adminSetupId,
} from "../admin-schema.js";

export class AdminBootstrap1765756805000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.createTable(
      new Table({
        name: "identity_admin_setup",
        columns: [
          { name: "id", type: "integer", isPrimary: true },
          {
            name: "token_digest",
            type: "varchar",
            length: "64",
            isNullable: true,
          },
          {
            name: "grant_digest",
            type: "varchar",
            length: "64",
            isNullable: true,
          },
          { name: "expires_at", type: "timestamptz" },
          { name: "completed", type: "boolean" },
          { name: "customer_access_open", type: "boolean" },
          { name: "draft", type: "jsonb", isNullable: true },
          { name: "smtp_envelope", type: "text", isNullable: true },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "identity_admin_account",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "email", type: "varchar", length: "254" },
          { name: "language", type: "varchar", length: "2" },
          { name: "password_hash", type: "varchar" },
          { name: "verified_at", type: "timestamptz" },
        ],
        uniques: [{ name: "uq_identity_admin_email", columnNames: ["email"] }],
      }),
    );
    await runner.createTable(
      new Table({
        name: "identity_admin_recovery_code",
        columns: [
          { name: "digest", type: "varchar", length: "64", isPrimary: true },
          { name: "admin_id", type: "uuid" },
        ],
        foreignKeys: [
          {
            name: "fk_identity_admin_recovery_account",
            columnNames: ["admin_id"],
            referencedTableName: "identity_admin_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
    await runner.createTable(
      new Table({
        name: "identity_admin_audit",
        columns: [
          { name: "id", type: "uuid", isPrimary: true },
          { name: "occurred_at", type: "timestamptz" },
          { name: "actor", type: "varchar" },
          { name: "action", type: "varchar" },
          { name: "outcome", type: "varchar" },
        ],
        indices: [
          {
            name: "ix_identity_admin_audit_time",
            columnNames: ["occurred_at"],
          },
        ],
      }),
    );
    await runner.manager.getRepository(adminSetup).insert({
      id: adminSetupId,
      tokenDigest: null,
      grantDigest: null,
      expiresAt: new Date(0),
      completed: false,
      customerAccessOpen:
        (await runner.manager.getRepository(passwordAccount).count()) > 0,
    });
    await runner.createTable(
      new Table({
        name: "identity_admin_login_challenge",
        columns: [
          { name: "digest", type: "varchar", length: "64", isPrimary: true },
          { name: "admin_id", type: "uuid" },
          { name: "otp", type: "jsonb" },
          { name: "code_digest", type: "varchar", length: "64" },
          { name: "expires_at", type: "timestamptz" },
        ],
        indices: [
          {
            name: "ix_identity_admin_login_expiry",
            columnNames: ["expires_at"],
          },
        ],
        foreignKeys: [
          {
            name: "fk_identity_admin_login_account",
            columnNames: ["admin_id"],
            referencedTableName: "identity_admin_account",
            referencedColumnNames: ["id"],
            onDelete: "CASCADE",
          },
        ],
      }),
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    if (
      (await runner.manager.getRepository(adminAccount).count()) ||
      (await runner.manager.getRepository(adminAudit).count())
    ) {
      throw new Error(
        "Refusing to drop administrator accounts or audit records.",
      );
    }
    await runner.dropTable("identity_admin_login_challenge");
    await runner.dropTable("identity_admin_recovery_code");
    await runner.dropTable("identity_admin_account");
    await runner.dropTable("identity_admin_audit");
    await runner.dropTable("identity_admin_setup");
  }
}
