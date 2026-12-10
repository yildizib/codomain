# Domain purchase: local fixture boundary

F-015 supports deterministic local contract tests only. Purchase is disabled by
default. The purchase worker refuses to start unless all of
`PURCHASE_LOCAL_ENABLED=true`, `PURCHASE_PROVIDER_ACCOUNT` and
`PURCHASE_FIXTURE_URL` are set. The URL must be an `http://127.0.0.1:<port>/`
loopback endpoint. Web, MCP and the separate `node build/purchase-worker.js`
process must receive the same synthetic account and fixture configuration.
This is not a Cloudflare credential or a production purchase configuration.

The fixture implements Cloudflare-shaped domain-check, registration, status,
registration resource, zone and individual DNS record requests. It must contain
only synthetic registrants and reserved example names. The worker uses
`CUSTOM_DOMAIN_INGRESS_IPS` for DNS-only A/AAAA advice; absent or invalid
configuration leaves routing Pending. It does not change unrelated records or
publish the purchased name.

Actual registrar credentials, spending, customer billing, production privacy,
real DNS changes and external verification require separate authorization and
release work. Local success is not evidence of real registration, public DNS,
or HTTPS readiness.
