import { DataSource, MigrationInterface, QueryRunner } from "typeorm";

export class Registration1700000000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE accounts (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, registered_at TIMESTAMPTZ NOT NULL DEFAULT now(), registration_ip INET NOT NULL, verified_at TIMESTAMPTZ, status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive')), verification_hash TEXT, verification_expires_at TIMESTAMPTZ)`,
    );
    await q.query(
      `CREATE TABLE policy_consents (account_id BIGINT NOT NULL REFERENCES accounts(id), policy TEXT NOT NULL, version TEXT NOT NULL, policy_text TEXT NOT NULL, accepted_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (account_id,policy))`,
    );
    await q.query(
      `CREATE TABLE account_history (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, account_id BIGINT NOT NULL REFERENCES accounts(id), previous_state TEXT, new_state TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), actor TEXT NOT NULL, source TEXT NOT NULL)`,
    );
    await q.query(
      `CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, account_id BIGINT NOT NULL REFERENCES accounts(id), expires_at TIMESTAMPTZ NOT NULL)`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "DROP TABLE sessions, account_history, policy_consents, accounts",
    );
  }
}
export function database(): DataSource {
  return new DataSource({
    type: "postgres",
    url: process.env.DATABASE_URL,
    migrations: [Registration1700000000000],
    synchronize: false,
  });
}
