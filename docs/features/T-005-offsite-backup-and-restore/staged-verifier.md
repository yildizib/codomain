# Staged backup integrity check

To create the v1 manifest for an already assembled private stage, build and run `node build/create-backup-manifest.js <private-stage>`. The stage must contain only the four role directories before this command, and must be exclusively operator-controlled and immutable throughout creation. The operator is responsible for assembling a consistent, nonempty PostgreSQL dump and matching files; this command does not capture or establish consistency. It never overwrites an existing manifest. Run the verifier afterward. This local operation does not encrypt, upload, schedule, or publish a recovery point.

Build with `npm run build`, then run `node build/verify-backup.js <private-stage>`. The decrypted staging directory must be controlled exclusively by the operator and remain immutable for the entire check. The command reads files and returns zero only when the staged inventory and bytes match; it does not restore data or validate database references.

The stage contains `manifest.json` and exactly four directories: `postgres`, `quarantine`, `content`, and `https`. Empty directories are required where a role has no payload. Manifest version 1 is a JSON object with `schemaVersion: 1` and an `entries` array. Each entry has `role`, slash-separated relative `path`, nonnegative safe integer `bytes`, and lowercase SHA-256 hexadecimal `sha256`. Every regular payload file must have exactly one entry. PostgreSQL has exactly one nonempty dump. Paths cannot contain empty, dot, dot-dot, backslash or NUL components. Symlinks and special filesystem entries are rejected.

## Restored custom certificates

After staged integrity verification, restore the database and HTTPS files privately with writers stopped. Preserve `https/custom/generations/<storage_key>.pem` and `https/custom/selected/<domain_id>.pem` with private directories and files; do not capture the runtime Caddy admin socket. Start the restored ingress on a private address with its intended TLS configuration and keep public traffic closed. Then run:

```sh
DATABASE_URL='<private restored database URL>' node build/verify-restored-certificates.js '<restored https/custom directory>' '<private TLS host>' '<TLS port>' '<trusted CA bundle>'
```

The command also checks durable synthetic order keys and certificates: dispatched orders require their original key, and completed orders require the original key, issued certificate and matching immutable generation, including superseded generations. Queued orders can lack material and dispatched orders can lack the issued certificate; present material must be valid and consistent. The command rejects unresolved certificate installations, removed domains with installed certificates, unsafe or missing paths, unexpected selected files, mismatched selected and generation bytes, and certificate metadata or private-key mismatches. It connects to each selected hostname using SNI and the supplied trust bundle, validates the hostname and chain, and compares the served leaf fingerprint to the restored database. A nonzero result blocks reopening. Use the actual applicable trust roots; an isolated local test CA proves only the local test. Keep the database and files unchanged through the checks and reopening decision.

This command does not restore data, validate content or quarantine database references, or orchestrate traffic reopening. Those remaining restore gates and a clean-host offsite recovery exercise still apply. A successful local check does not establish public DNS, public trust, or provider operation.

## Restored uploads and sealed artifacts
After staged integrity verification and private database and file restoration, with all writers and cleanup stopped, run:

```sh
DATABASE_URL='<private restored database URL>' node build/verify-restored-uploads.js '<restored quarantine directory>' '<restored content directory>'
```

Both roots and their ancestors must be exclusively operator-controlled and immutable during the check; the roots, artifact directories, and checked files must be private. The command checks accepted pending and scanning uploads against their ready quarantine files, and all committed sealed artifacts against their owning upload files, database manifest, disk manifest and bytes. Expired scanning leases are not reclaimed. Logical paths are metadata, not filesystem paths. Open uploads, failed jobs and uncommitted scan attempts do not add required payload references. A nonzero result blocks reopening; the command makes no repair, does not restore or capture data, and does not replace the remaining recovery gates.
