# F-049 · T09.01 — Publish and roll back safely

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #153](https://github.com/yildizib/codomain/issues/153)

- **K1:** Capture the draft separately from publication. Publish only a verified retained version. Commit the live pointer and the selected preview's expiration together.
- **K2:** Publish a retained version, unpublish and roll back without changing the current draft by default. With explicit replacement, reuse the save/discard/cancel guard and protect the selected rollback target from eviction.
- **K3:** Interrupt capture and publication independently. Verify the prior live response, draft and preview state, ownership, replay and the protected rollback target through the service and Android Dashboard.
