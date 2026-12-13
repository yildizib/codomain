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
export class GlobalIdentifiers1700000000001 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "LOCK TABLE accounts, account_history IN ACCESS EXCLUSIVE MODE",
    );
    await q.query("CREATE SEQUENCE global_entity_id_seq AS BIGINT MINVALUE 1");
    await q.query(
      `SELECT setval('global_entity_id_seq', GREATEST(COALESCE((SELECT MAX(id) FROM accounts), 0), COALESCE((SELECT MAX(id) FROM account_history), 0)) + 1, false)`,
    );
    await q.query("ALTER TABLE accounts ALTER COLUMN id DROP IDENTITY");
    await q.query("ALTER TABLE account_history ALTER COLUMN id DROP IDENTITY");
    await q.query(
      "UPDATE account_history h SET id = nextval('global_entity_id_seq') WHERE EXISTS (SELECT 1 FROM accounts a WHERE a.id = h.id)",
    );
    await q.query(
      "ALTER TABLE accounts ALTER COLUMN id SET DEFAULT nextval('global_entity_id_seq')",
    );
    await q.query(
      "ALTER TABLE account_history ALTER COLUMN id SET DEFAULT nextval('global_entity_id_seq')",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "LOCK TABLE accounts, account_history IN ACCESS EXCLUSIVE MODE",
    );
    await q.query("ALTER TABLE accounts ALTER COLUMN id DROP DEFAULT");
    await q.query("ALTER TABLE account_history ALTER COLUMN id DROP DEFAULT");
    await q.query(
      "ALTER TABLE accounts ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY",
    );
    await q.query(
      "ALTER TABLE account_history ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY",
    );
    await q.query(
      `SELECT setval(pg_get_serial_sequence('accounts','id'), COALESCE((SELECT MAX(id) FROM accounts), 0) + 1, false)`,
    );
    await q.query(
      `SELECT setval(pg_get_serial_sequence('account_history','id'), COALESCE((SELECT MAX(id) FROM account_history), 0) + 1, false)`,
    );
    await q.query("DROP SEQUENCE global_entity_id_seq");
  }
}
export class Credentials1700000000002 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE mcp_credentials (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), token_hash TEXT NOT NULL UNIQUE, state TEXT NOT NULL CHECK (state IN ('Pending','Active','Revoked')), created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    );
    await q.query(
      `CREATE TABLE credential_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), credential_id BIGINT NOT NULL REFERENCES mcp_credentials(id), previous_state TEXT, new_state TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), actor TEXT NOT NULL, source TEXT NOT NULL)`,
    );
    await q.query(
      `CREATE TABLE sites (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), name TEXT NOT NULL)`,
    );
    await q.query(
      `CREATE TABLE mcp_activity (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), credential_id BIGINT NOT NULL REFERENCES mcp_credentials(id), occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), action TEXT NOT NULL, resource TEXT, outcome TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'mcp')`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "DROP TABLE mcp_activity, sites, credential_history, mcp_credentials",
    );
  }
}
export class PlatformDomains1700000000003 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "CREATE TABLE product_settings (key TEXT PRIMARY KEY, integer_value INTEGER NOT NULL CHECK (integer_value >= 0))",
    );
    await q.query(
      "INSERT INTO product_settings(key,integer_value) VALUES ('platform_subdomain_allowance',5)",
    );
    await q.query(
      "ALTER TABLE sites ADD CONSTRAINT sites_id_account_unique UNIQUE (id,account_id)",
    );
    await q.query(
      `CREATE TABLE domains (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), site_id BIGINT NOT NULL, hostname TEXT NOT NULL UNIQUE CHECK (hostname = lower(hostname)), source TEXT NOT NULL CHECK (source = 'platform'), state TEXT NOT NULL CHECK (state IN ('Active','Inactive')), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), FOREIGN KEY (site_id,account_id) REFERENCES sites(id,account_id))`,
    );
    await q.query(
      `CREATE TABLE domain_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), domain_id BIGINT NOT NULL REFERENCES domains(id), previous_state TEXT, new_state TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), actor TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('dashboard','mcp')))`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query("DROP TABLE domain_history, domains, product_settings");
    await q.query("ALTER TABLE sites DROP CONSTRAINT sites_id_account_unique");
  }
}
export class DurableUploads1700000000004 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE upload_sessions (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), site_id BIGINT NOT NULL, request_key TEXT NOT NULL, manifest_hash TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('Open','Accepted')), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(account_id,request_key), FOREIGN KEY (site_id,account_id) REFERENCES sites(id,account_id))`,
    );
    await q.query(
      `CREATE TABLE upload_files (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), upload_id BIGINT NOT NULL REFERENCES upload_sessions(id), path TEXT NOT NULL, size BIGINT NOT NULL CHECK (size>=0), sha256 TEXT NOT NULL, ready BOOLEAN NOT NULL DEFAULT false, UNIQUE(upload_id,path))`,
    );
    await q.query(
      `CREATE TABLE upload_operations (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), upload_id BIGINT NOT NULL UNIQUE REFERENCES upload_sessions(id), state TEXT NOT NULL CHECK (state='Pending'), created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    );
    await q.query(
      `CREATE TABLE upload_jobs (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), operation_id BIGINT NOT NULL UNIQUE REFERENCES upload_operations(id), state TEXT NOT NULL CHECK (state='Pending'), created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    );
    await q.query(
      `CREATE TABLE upload_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), upload_id BIGINT NOT NULL REFERENCES upload_sessions(id), previous_state TEXT, new_state TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), actor TEXT NOT NULL, source TEXT NOT NULL)`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "DROP TABLE upload_history, upload_jobs, upload_operations, upload_files, upload_sessions",
    );
  }
}
export class ScanPreview1700000000005 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE upload_jobs DROP CONSTRAINT upload_jobs_state_check",
    );
    await q.query(
      "ALTER TABLE upload_jobs ADD CONSTRAINT upload_jobs_state_check CHECK (state IN ('Pending','Processing','Complete','Failed'))",
    );
    await q.query(
      "ALTER TABLE upload_jobs ADD COLUMN lease_token UUID, ADD COLUMN lease_expires_at TIMESTAMPTZ",
    );
    await q.query(
      "ALTER TABLE upload_operations DROP CONSTRAINT upload_operations_state_check",
    );
    await q.query(
      "ALTER TABLE upload_operations ADD CONSTRAINT upload_operations_state_check CHECK (state IN ('Pending','Scanning','Ready','Failed'))",
    );
    await q.query(
      `CREATE TABLE operation_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), operation_id BIGINT NOT NULL REFERENCES upload_operations(id), previous_state TEXT, new_state TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), actor TEXT NOT NULL, source TEXT NOT NULL)`,
    );
    await q.query("LOCK TABLE upload_operations IN SHARE ROW EXCLUSIVE MODE");
    await q.query(
      `CREATE FUNCTION record_upload_operation_creation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO operation_history(operation_id,previous_state,new_state,occurred_at,actor,source) VALUES (NEW.id,NULL,NEW.state,NEW.created_at,'customer','mcp'); RETURN NEW; END $$`,
    );
    await q.query(
      "CREATE TRIGGER record_upload_operation_creation AFTER INSERT ON upload_operations FOR EACH ROW EXECUTE FUNCTION record_upload_operation_creation()",
    );
    await q.query(
      "INSERT INTO operation_history(operation_id,previous_state,new_state,occurred_at,actor,source) SELECT id,NULL,'Pending',created_at,'customer','mcp' FROM upload_operations",
    );
    await q.query(
      `CREATE TABLE sealed_artifacts (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), operation_id BIGINT NOT NULL UNIQUE REFERENCES upload_operations(id), storage_key TEXT NOT NULL UNIQUE, manifest JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    );
    await q.query(
      `CREATE TABLE previews (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), artifact_id BIGINT NOT NULL REFERENCES sealed_artifacts(id), host_label TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
    );
    await q.query(
      `CREATE TABLE preview_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), preview_id BIGINT NOT NULL REFERENCES previews(id), previous_state TEXT, new_state TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), actor TEXT NOT NULL, source TEXT NOT NULL)`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "DROP TRIGGER record_upload_operation_creation ON upload_operations",
    );
    await q.query("DROP FUNCTION record_upload_operation_creation()");
    await q.query(
      "DROP TABLE preview_history, previews, sealed_artifacts, operation_history",
    );
    await q.query(
      "ALTER TABLE upload_jobs DROP COLUMN lease_token, DROP COLUMN lease_expires_at",
    );
    await q.query(
      "ALTER TABLE upload_jobs DROP CONSTRAINT upload_jobs_state_check",
    );
    await q.query(
      "ALTER TABLE upload_jobs ADD CONSTRAINT upload_jobs_state_check CHECK (state='Pending')",
    );
    await q.query(
      "ALTER TABLE upload_operations DROP CONSTRAINT upload_operations_state_check",
    );
    await q.query(
      "ALTER TABLE upload_operations ADD CONSTRAINT upload_operations_state_check CHECK (state='Pending')",
    );
  }
}
export class ScanAttempts1700000000006 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE scan_attempts (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), job_id BIGINT NOT NULL REFERENCES upload_jobs(id), lease_token UUID NOT NULL, storage_key UUID NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), cleanup_checked_at TIMESTAMPTZ, UNIQUE(job_id,lease_token))`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query("DROP TABLE scan_attempts");
  }
}
export class ApprovedPublication1700000000007 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE site_versions (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), site_id BIGINT NOT NULL REFERENCES sites(id), artifact_id BIGINT NOT NULL REFERENCES sealed_artifacts(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(id,site_id))`,
    );
    await q.query(
      `ALTER TABLE sites ADD COLUMN current_version_id BIGINT, ADD CONSTRAINT sites_current_version_site_fk FOREIGN KEY (current_version_id,id) REFERENCES site_versions(id,site_id)`,
    );
    await q.query(
      `CREATE TABLE publications (domain_id BIGINT PRIMARY KEY REFERENCES domains(id), site_id BIGINT NOT NULL REFERENCES sites(id), state TEXT NOT NULL CHECK (state IN ('Online','Offline')))`,
    );
    await q.query(
      `CREATE TABLE publication_approvals (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), site_id BIGINT NOT NULL, artifact_id BIGINT NOT NULL REFERENCES sealed_artifacts(id), artifact_digest TEXT NOT NULL, action TEXT NOT NULL CHECK (action='Publish'), domain_ids JSONB NOT NULL, request_key TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL, state TEXT NOT NULL CHECK (state IN ('Pending','Approved','Denied','Consumed')), decided_by BIGINT REFERENCES accounts(id), decided_at TIMESTAMPTZ, version_id BIGINT REFERENCES site_versions(id), UNIQUE(account_id,request_key), FOREIGN KEY (site_id,account_id) REFERENCES sites(id,account_id))`,
    );
    await q.query(
      `CREATE TABLE publication_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), approval_id BIGINT NOT NULL REFERENCES publication_approvals(id), domain_id BIGINT NOT NULL REFERENCES domains(id), version_id BIGINT NOT NULL REFERENCES site_versions(id), occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), actor TEXT NOT NULL, source TEXT NOT NULL)`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "DROP TABLE publication_history, publication_approvals, publications",
    );
    await q.query(
      "ALTER TABLE sites DROP CONSTRAINT sites_current_version_site_fk, DROP COLUMN current_version_id",
    );
    await q.query("DROP TABLE site_versions");
  }
}
export class PublicationTransitions1700000000008 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE approval_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), approval_id BIGINT NOT NULL REFERENCES publication_approvals(id), previous_state TEXT, new_state TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), actor TEXT NOT NULL, source TEXT NOT NULL)`,
    );
    await q.query(
      `ALTER TABLE publication_history ADD COLUMN previous_state TEXT, ADD COLUMN new_state TEXT NOT NULL DEFAULT 'Online', ADD COLUMN previous_version_id BIGINT REFERENCES site_versions(id)`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE publication_history DROP COLUMN previous_state, DROP COLUMN new_state, DROP COLUMN previous_version_id",
    );
    await q.query("DROP TABLE approval_history");
  }
}
export class RollbackOutcomes1700000000009 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE publication_approvals DROP CONSTRAINT publication_approvals_action_check, ADD CONSTRAINT publication_approvals_action_check CHECK (action IN ('Publish','Rollback')), ADD COLUMN target_version_id BIGINT REFERENCES site_versions(id)",
    );
    await q.query(
      "ALTER TABLE publication_history ALTER COLUMN approval_id DROP NOT NULL",
    );
    await q.query(
      "CREATE TABLE publication_failures (approval_id BIGINT PRIMARY KEY REFERENCES publication_approvals(id), account_id BIGINT NOT NULL REFERENCES accounts(id), site_id BIGINT NOT NULL, reason TEXT NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), FOREIGN KEY (site_id,account_id) REFERENCES sites(id,account_id))",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query("DROP TABLE publication_failures");
    await q.query(
      "ALTER TABLE publication_history ALTER COLUMN approval_id SET NOT NULL",
    );
    await q.query(
      "ALTER TABLE publication_approvals DROP COLUMN target_version_id, DROP CONSTRAINT publication_approvals_action_check, ADD CONSTRAINT publication_approvals_action_check CHECK (action='Publish')",
    );
  }
}
export class VersionRetention1700000000010 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE site_versions ADD COLUMN removed_at TIMESTAMPTZ, ADD COLUMN removal_actor TEXT, ADD COLUMN removal_source TEXT, ADD COLUMN removal_reason TEXT, ADD CONSTRAINT version_removal_metadata CHECK ((removed_at IS NULL AND removal_actor IS NULL AND removal_source IS NULL AND removal_reason IS NULL) OR (removed_at IS NOT NULL AND removal_actor IS NOT NULL AND removal_source IS NOT NULL AND removal_reason IS NOT NULL AND removal_source IN ('dashboard','mcp') AND removal_reason IN ('manual','automatic'))) ",
    );
    await q.query(
      `CREATE FUNCTION preserve_version_removal() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.removed_at IS NOT NULL AND (NEW.removed_at, NEW.removal_actor, NEW.removal_source, NEW.removal_reason) IS DISTINCT FROM (OLD.removed_at, OLD.removal_actor, OLD.removal_source, OLD.removal_reason) THEN RAISE EXCEPTION 'version removal metadata is immutable'; END IF; RETURN NEW; END $$`,
    );
    await q.query(
      "CREATE TRIGGER preserve_version_removal BEFORE UPDATE ON site_versions FOR EACH ROW EXECUTE FUNCTION preserve_version_removal()",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query("DROP TRIGGER preserve_version_removal ON site_versions");
    await q.query("DROP FUNCTION preserve_version_removal()");
    await q.query(
      "ALTER TABLE site_versions DROP CONSTRAINT version_removal_metadata, DROP COLUMN removed_at, DROP COLUMN removal_actor, DROP COLUMN removal_source, DROP COLUMN removal_reason",
    );
  }
}
export class PasswordRecovery1700000000011 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE accounts ADD COLUMN recovery_hash TEXT, ADD COLUMN recovery_expires_at TIMESTAMPTZ, ADD COLUMN recovery_requested_at TIMESTAMPTZ",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE accounts DROP COLUMN recovery_hash, DROP COLUMN recovery_expires_at, DROP COLUMN recovery_requested_at",
    );
  }
}
export class VerifiedRecoveryMailbox1700000000012 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE accounts ADD COLUMN verification_recipient TEXT, ADD COLUMN recovery_recipient TEXT",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE accounts DROP COLUMN verification_recipient, DROP COLUMN recovery_recipient",
    );
  }
}
export class CustomerActivity1700000000013 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE customer_activity_observations (
      id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'),
      account_id BIGINT NOT NULL REFERENCES accounts(id),
      credential_id BIGINT REFERENCES mcp_credentials(id),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      action TEXT NOT NULL CHECK (action IN ('connection','site_read','version_list','version_remove','publication_request','publication_apply','subdomain_check','subdomain_suggest','subdomain_allocate','upload_start','upload_finalize','upload_transfer','signin','recovery_mailbox_confirm','password_reset','credential_issue','credential_activate','credential_revoke','preview_issue','preview_revoke','approval_preview','approval_decision','publication_offline')),
      source TEXT NOT NULL CHECK (source IN ('dashboard','mcp')),
      outcome TEXT NOT NULL CHECK (outcome IN ('success','denied','failed','replayed')),
      resource_type TEXT CHECK (resource_type IN ('site','version','upload','operation','domain','approval')),
      resource_id BIGINT,
      CHECK ((resource_type IS NULL) = (resource_id IS NULL))
    )`);
    await q.query(
      "CREATE INDEX customer_activity_account_time ON customer_activity_observations(account_id, occurred_at DESC, id DESC)",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query("DROP TABLE customer_activity_observations");
  }
}
export class AccountDomainAdministration1700000000014 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE accounts ADD COLUMN role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','super_admin'))",
    );
    await q.query(
      "ALTER TABLE domains DROP CONSTRAINT domains_state_check, ADD CONSTRAINT domains_state_check CHECK (state IN ('Active','Inactive','Removed'))",
    );
    await q.query(
      "ALTER TABLE domain_history DROP CONSTRAINT domain_history_source_check, ADD CONSTRAINT domain_history_source_check CHECK (source IN ('dashboard','mcp','super_admin'))",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE domain_history DROP CONSTRAINT domain_history_source_check, ADD CONSTRAINT domain_history_source_check CHECK (source IN ('dashboard','mcp'))",
    );
    await q.query(
      "ALTER TABLE domains DROP CONSTRAINT domains_state_check, ADD CONSTRAINT domains_state_check CHECK (state IN ('Active','Inactive'))",
    );
    await q.query("ALTER TABLE accounts DROP COLUMN role");
  }
}
export class DomainChangeActivity1700000000015 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE customer_activity_observations DROP CONSTRAINT customer_activity_observations_action_check, ADD CONSTRAINT customer_activity_observations_action_check CHECK (action IN ('connection','site_read','version_list','version_remove','publication_request','publication_apply','subdomain_check','subdomain_suggest','subdomain_allocate','domain_change','upload_start','upload_finalize','upload_transfer','signin','recovery_mailbox_confirm','password_reset','credential_issue','credential_activate','credential_revoke','preview_issue','preview_revoke','approval_preview','approval_decision','publication_offline'))",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE customer_activity_observations DROP CONSTRAINT customer_activity_observations_action_check, ADD CONSTRAINT customer_activity_observations_action_check CHECK (action IN ('connection','site_read','version_list','version_remove','publication_request','publication_apply','subdomain_check','subdomain_suggest','subdomain_allocate','upload_start','upload_finalize','upload_transfer','signin','recovery_mailbox_confirm','password_reset','credential_issue','credential_activate','credential_revoke','preview_issue','preview_revoke','approval_preview','approval_decision','publication_offline'))",
    );
  }
}
export class ProductSettingHistory1700000000016 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE product_setting_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), setting_key TEXT NOT NULL REFERENCES product_settings(key), previous_value INTEGER NOT NULL, new_value INTEGER NOT NULL, occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), actor_account_id BIGINT NOT NULL REFERENCES accounts(id), source TEXT NOT NULL CHECK (source='super_admin'))`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query("DROP TABLE product_setting_history");
  }
}
export class ExistingCustomDomains1700000000017 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE accounts ADD COLUMN custom_domain_entitled BOOLEAN NOT NULL DEFAULT false",
    );
    await q.query(
      "ALTER TABLE domains DROP CONSTRAINT domains_source_check, ADD CONSTRAINT domains_source_check CHECK (source IN ('platform','custom_domain','custom_subdomain')), DROP CONSTRAINT domains_state_check, ADD CONSTRAINT domains_state_check CHECK (state IN ('Pending','Active','Inactive','Removed')), ADD COLUMN wildcard_routing BOOLEAN NOT NULL DEFAULT false, ADD COLUMN verified_at TIMESTAMPTZ",
    );
    await q.query(
      `CREATE TABLE custom_domain_requests (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), site_id BIGINT NOT NULL, hostname TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('custom_domain','custom_subdomain')), wildcard_routing BOOLEAN NOT NULL, challenge TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'Pending' CHECK (state IN ('Pending','Verified')), domain_id BIGINT REFERENCES domains(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(account_id,hostname), FOREIGN KEY(site_id,account_id) REFERENCES sites(id,account_id))`,
    );
    await q.query(
      `CREATE TABLE custom_domain_request_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), request_id BIGINT NOT NULL REFERENCES custom_domain_requests(id), new_state TEXT NOT NULL CHECK (new_state IN ('Pending','Verified')), occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(), source TEXT NOT NULL CHECK (source IN ('dashboard','mcp')))`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "DROP TABLE custom_domain_request_history, custom_domain_requests",
    );
    await q.query(
      "ALTER TABLE domains DROP COLUMN wildcard_routing, DROP COLUMN verified_at, DROP CONSTRAINT domains_source_check, ADD CONSTRAINT domains_source_check CHECK (source='platform'), DROP CONSTRAINT domains_state_check, ADD CONSTRAINT domains_state_check CHECK (state IN ('Active','Inactive','Removed'))",
    );
    await q.query("ALTER TABLE accounts DROP COLUMN custom_domain_entitled");
  }
}
export class DomainPurchase1700000000018 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE purchase_quotes (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), site_id BIGINT NOT NULL, hostname TEXT NOT NULL, provider_account TEXT NOT NULL, provider_mode TEXT NOT NULL CHECK (provider_mode='synthetic'), price_minor INTEGER NOT NULL CHECK (price_minor>=0), currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'), term_years SMALLINT NOT NULL DEFAULT 1 CHECK (term_years=1), auto_renew BOOLEAN NOT NULL DEFAULT false CHECK (NOT auto_renew), expires_at TIMESTAMPTZ NOT NULL, FOREIGN KEY(site_id,account_id) REFERENCES sites(id,account_id))`,
    );
    await q.query(
      `CREATE TABLE domain_purchases (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), account_id BIGINT NOT NULL REFERENCES accounts(id), site_id BIGINT NOT NULL, hostname TEXT NOT NULL, request_key TEXT NOT NULL, quote_id BIGINT NOT NULL REFERENCES purchase_quotes(id), provider_account TEXT NOT NULL, provider_mode TEXT NOT NULL CHECK (provider_mode='synthetic'), price_minor INTEGER NOT NULL, currency TEXT NOT NULL, term_years SMALLINT NOT NULL DEFAULT 1 CHECK (term_years=1), auto_renew BOOLEAN NOT NULL DEFAULT false CHECK (NOT auto_renew), registrant JSONB NOT NULL, confirmed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), state TEXT NOT NULL CHECK (state IN ('Queued','Reconciling','Registered','Failed','Conflict')), dispatched_at TIMESTAMPTZ, provider_workflow TEXT, domain_id BIGINT REFERENCES domains(id), routing_state TEXT NOT NULL DEFAULT 'Pending' CHECK (routing_state IN ('Pending','Ready','Conflict')), source TEXT NOT NULL CHECK(source IN ('dashboard','mcp')), UNIQUE(account_id,request_key), FOREIGN KEY(site_id,account_id) REFERENCES sites(id,account_id))`,
    );
    await q.query(
      `CREATE TABLE purchase_reservations (hostname TEXT PRIMARY KEY, purchase_id BIGINT NOT NULL UNIQUE REFERENCES domain_purchases(id))`,
    );
    await q.query(
      `CREATE TABLE purchase_history (id BIGINT PRIMARY KEY DEFAULT nextval('global_entity_id_seq'), purchase_id BIGINT NOT NULL REFERENCES domain_purchases(id), state TEXT NOT NULL, source TEXT NOT NULL CHECK(source IN ('dashboard','mcp','worker')), occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp())`,
    );
    await q.query(
      `CREATE TABLE purchase_jobs (purchase_id BIGINT PRIMARY KEY REFERENCES domain_purchases(id), lease_token UUID, lease_expires_at TIMESTAMPTZ, next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed BOOLEAN NOT NULL DEFAULT false)`,
    );
    await q.query(
      "ALTER TABLE domains ADD COLUMN purchase_id BIGINT UNIQUE REFERENCES domain_purchases(id)",
    );
    await q.query(
      "ALTER TABLE domain_history DROP CONSTRAINT domain_history_source_check, ADD CONSTRAINT domain_history_source_check CHECK (source IN ('dashboard','mcp','super_admin','worker'))",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE domain_history DROP CONSTRAINT domain_history_source_check, ADD CONSTRAINT domain_history_source_check CHECK (source IN ('dashboard','mcp','super_admin'))",
    );
    await q.query("ALTER TABLE domains DROP COLUMN purchase_id");
    await q.query(
      "DROP TABLE purchase_jobs,purchase_history,purchase_reservations,domain_purchases,purchase_quotes",
    );
  }
}
export class CustomCertificates1700000000019 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE custom_certificates (domain_id BIGINT PRIMARY KEY REFERENCES domains(id), source TEXT NOT NULL CHECK (source IN ('customer','synthetic_purchase')), storage_key UUID NOT NULL UNIQUE, fingerprint TEXT NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'), not_before TIMESTAMPTZ NOT NULL, not_after TIMESTAMPTZ NOT NULL CHECK (not_after > not_before), state TEXT NOT NULL CHECK (state='Ready'))`,
    );
    await q.query(
      `CREATE TABLE certificate_install_operations (domain_id BIGINT PRIMARY KEY REFERENCES domains(id), previous_storage_key UUID, storage_key UUID NOT NULL, source TEXT NOT NULL CHECK (source IN ('customer','synthetic_purchase')), fingerprint TEXT NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'), not_before TIMESTAMPTZ NOT NULL, not_after TIMESTAMPTZ NOT NULL CHECK (not_after > not_before), state TEXT NOT NULL CHECK (state='Staged'))`,
    );
    await q.query(
      `CREATE TABLE certificate_orders (id UUID PRIMARY KEY, account_id BIGINT NOT NULL REFERENCES accounts(id), domain_id BIGINT NOT NULL REFERENCES domains(id), request_key TEXT NOT NULL, provider TEXT NOT NULL CHECK (provider='ssl.com'), provider_mode TEXT NOT NULL CHECK (provider_mode='synthetic'), product TEXT NOT NULL CHECK (product='basic_ssl'), price_minor INTEGER NOT NULL CHECK (price_minor=1000), currency TEXT NOT NULL CHECK (currency='USD'), confirmed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), state TEXT NOT NULL CHECK (state IN ('Queued','Dispatched','Complete')), provider_reference TEXT NOT NULL UNIQUE, storage_key UUID, UNIQUE(account_id,request_key))`,
    );
    await q.query(
      `CREATE TABLE certificate_retirements (domain_id BIGINT PRIMARY KEY REFERENCES domains(id))`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "DROP TABLE certificate_retirements, certificate_orders, certificate_install_operations, custom_certificates",
    );
  }
}
export class StaticPlatformPublication1700000000020 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE publications ADD COLUMN static_platform BOOLEAN NOT NULL DEFAULT false",
    );
    await q.query("ALTER TABLE previews ADD COLUMN session_hash TEXT");
    await q.query(
      "ALTER TABLE previews ADD COLUMN session_expires_at TIMESTAMPTZ",
    );
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(
      "ALTER TABLE previews DROP COLUMN session_hash, DROP COLUMN session_expires_at",
    );
    await q.query("ALTER TABLE publications DROP COLUMN static_platform");
  }
}
export function database(): DataSource {
  return new DataSource({
    type: "postgres",
    url: process.env.DATABASE_URL,
    migrations: [
      Registration1700000000000,
      GlobalIdentifiers1700000000001,
      Credentials1700000000002,
      PlatformDomains1700000000003,
      DurableUploads1700000000004,
      ScanPreview1700000000005,
      ScanAttempts1700000000006,
      ApprovedPublication1700000000007,
      PublicationTransitions1700000000008,
      RollbackOutcomes1700000000009,
      VersionRetention1700000000010,
      PasswordRecovery1700000000011,
      VerifiedRecoveryMailbox1700000000012,
      CustomerActivity1700000000013,
      AccountDomainAdministration1700000000014,
      DomainChangeActivity1700000000015,
      ProductSettingHistory1700000000016,
      ExistingCustomDomains1700000000017,
      DomainPurchase1700000000018,
      CustomCertificates1700000000019,
      StaticPlatformPublication1700000000020,
    ],
    synchronize: false,
  });
}
