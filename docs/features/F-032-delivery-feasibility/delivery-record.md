# F-032 · T03.05 — Delivery

[Plan](plan.md) · [Checklist](tasks.md) · [Issue #102](https://github.com/yildizib/codomain/issues/102)

Base `be570a6eec475ec9b24a7677ef85eff15579413a`. Run:

```sh
node scripts/verification-run.ts --docker -- node scripts/verify-caddy-delivery.ts
```

The fixture uses the Caddy image pinned in local Compose, a run-owned directory and container, and an ephemeral loopback port.

## Local evidence

Caddy 2.10.2, pinned image from local Compose. Run `codomain-check-dfc98600715c41d3afa3c6c8ba578e6b` exited `0` with verified cleanup.

| Probe               | Observed                                                                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gzip                | Client received 339 encoded bytes (106,496 after decoding); the log recorded 339.                                                                                                                                            |
| Range               | `206`, `Content-Range` matched the request, and both body and log measured 60 bytes.                                                                                                                                         |
| Conditional         | `304` returned an empty body and logged 0 bytes.                                                                                                                                                                             |
| Concurrent requests | Two peers completed while a paused response had no completion log.                                                                                                                                                           |
| Client disconnect   | Caddy logged 12,726,576 of 67,108,864 bytes. The test client had consumed 512 bytes before pausing. Caddy and network buffering mean these observations measure different boundaries; the exact partial count varies by run. |
| Forced process stop | The open response never produced a completion log. Caddy served a newly logged response after restart.                                                                                                                       |

## Consequence for T09.03

Reject completed access logs as the sole enforcement input: a later request can finish while a previous transfer has no record, and a forced process stop can lose the in-flight record altogether. The probe does not prove immediate quota enforcement or durable accounting. T09.03 must explicitly define the byte-observation boundary, coordinate response progress and admission across concurrent transfers, and prove recovery after interruption. No production metering implementation was selected.

The same fixture runs in the required local infrastructure CI job.

## Final acceptance

[PR #103](https://github.com/yildizib/codomain/pull/103) merged into `develop` as `92a70acc9ac91b6e1f930d444677625b1cb3ca4d`. The fixed head `47f5eb3d6fe58ccaf011355f316da6772811a0c0` passed all four [CI jobs](https://github.com/yildizib/codomain/actions/runs/49532091596), including both disposable fixtures. The pre-merge rerun `codomain-check-d84dfd79f4244659913b0f0bdb3f92f8` exited `0` with verified cleanup. The merge tree matched the reviewed candidate; local `develop` was fast-forwarded and both implementation branches were removed.
