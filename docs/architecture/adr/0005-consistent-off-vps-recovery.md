# ADR 0005: Consistent off-VPS recovery

**Status:** Accepted

## Context

PostgreSQL references accepted uploads and sealed filesystem artifacts. Caddy also has persistent HTTPS data. A clean VPS must be able to recover these together without the original disks.

## Options considered

- Back up stores independently or capture them together after pausing and draining writes and cleanup.

## Decision

Pause new writes and cleanup and drain in-flight writes. Capture PostgreSQL, accepted uploads, sealed content and HTTPS data as one backup set with a checksum manifest. Encrypt the set and store it off the VPS. Keep backup access and decryption credentials recoverable independently of the VPS. Validate hashes and restored database references before opening traffic. A missing or mismatched referenced file blocks reopening.

## Consequences

Complete VPS loss recovers to the last successful backup. The recovery procedure must exercise live content, retained versions, histories, HTTPS and accepted pending work. Backup target, schedule, retention and recovery objectives remain open.

[ADR 0017](0017-custom-certificates-and-linked-publication.md) extends the HTTPS recovery set with immutable custom certificate material and validation of installed metadata and actual TLS before reopening.
