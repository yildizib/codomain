# F-048 · T08.03 — Analyze static technical SEO

[Checklist](tasks.md) · [Delivery record](delivery-record.md) · [Issue #150](https://github.com/yildizib/codomain/issues/150)

- **K1:** Validate supported sitemap inputs and explicit static routes against the version manifest. Prefer a supplied sitemap, then explicit routes, then exact HTML discovery. Never fetch external resources.
- **K2:** Analyze verified immutable version files asynchronously. Save a versioned per-page and overall score using the approved ten-criterion rubric. Report critical, high, medium, suggestion, pass and unevaluated findings with English and Turkish messages; exclude unevaluated criteria from the denominator.
- **K3:** Expose owner-scoped report retrieval, comparison and on-demand analysis through Dashboard and MCP. Analysis does not block a valid capture, modify version files or publish them.
- Demonstrate failed/invalid inputs, broken references, unverifiable SPA routes, ownership and unchanged publication. Apply the [fixed-head quality gates](../../quality-profile.md).
