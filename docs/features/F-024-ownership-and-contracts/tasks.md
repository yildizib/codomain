# F-024 · T01.01 — Task checklist

[Plan](plan.md) · [Delivery record](delivery-record.md) · [Main register](../../tasks.md#phase-01--system-architecture-and-technical-design)

| Task | Work | Owner | Criterion | Completion evidence | Status |
| --- | --- | --- | --- | --- | --- |
| T01.01a | Map web, API, MCP and Worker entry points to shared use cases and persistence boundaries. | Architect | K1 | [Ownership map](ownership-map.md) | Ready for integration |
| T01.01b | Review REST, SSE, MCP, private delivery and error contracts for cross-account isolation. | Architect | K2 | Contract rules in the [architecture](../../architecture.md#3-interfaces-and-identity) | Ready for integration |
| T01.01-D1 | Freeze the shared Phase 01 candidate and run the documentation checks. Covers F-025. | Developer | K1, K2 | After T01.01a–b and T01.02a–b; fixed commit and check results | In progress |
| T01.01-D2 | Review the fixed candidate. Covers F-025. | Reviewer | K1, K2 | After D1; independent PASS on the same commit | Waiting |
| T01.01-D3 | Accept, merge, close #84 and clean up. Covers F-025. | PO, then Developer | K1, K2 | After D2; merge and cleanup evidence | Waiting |

**Progress: 0/5 leaf tasks completed.** Branch `docs/84-phase-01-architecture`. The [documentation-only delivery gate](../../quality-profile.md#documentation-only-delivery-gate) applies.
