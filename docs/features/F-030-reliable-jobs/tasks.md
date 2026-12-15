# F-030 · T03.03 — Tasks

[Plan](plan.md) · [Evidence](delivery-record.md)

| ID | Scope | Status |
| --- | --- | --- |
| T03.03a | Persist critical operations and dispatch intent transactionally. Dispatch to BullMQ after commit. | Ready for integration |
| T03.03b | Interrupt before and after enqueue and after a side effect. Verify safe recovery without duplicated effects or blind retries. | Ready for integration |

0/2 complete. Branch `feat/94-reliable-job-execution`.
