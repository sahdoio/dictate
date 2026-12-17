---
name: add-catalog-action
description: Add a new action to the Dictate action catalog or change its verification status. Use when exposing a new product operation to the agent, fixing an action's schema, or marking an action as observed/reproduced.
---

# Add or verify a catalog action

## Steps

1. **Pick a stable ID.** `snake_case`, verb first, business language: `add_contact_to_list`, not `post_contacts_lists_add`. Never rename an existing ID.
2. **Find the source.**
   - Public: the operation in the product's OpenAPI document. Record `sources: [{ kind: "openapi", ref: "<operationId or path>" }]`.
   - Private: a UI capture under `evidence/`. Follow the `record-private-action-evidence` skill first.
3. **Write the Zod input schema** in the integration's `actions/` folder. Describe every field with `.describe()`: the agent reads these descriptions. Keep only the fields the business action needs.
4. **Write the output schema** from the documented response. Mark undocumented fields as optional.
5. **Set the transport** (`method`, `path`, `baseUrl`) and `auth.type`.
6. **Classify**: `public` if in the public API reference, `private` if only in the authenticated UI, `both` if available both ways.
7. **Set `enabled: false`** for destructive or outbound actions (delete, send). See `docs/guardrails.md`.
8. **Verification status**:
   - `documented`: comes from docs, not executed yet.
   - `observed`: seen working in the UI or captured traffic, not reproduced by Dictate.
   - `reproduced`: executed by Dictate **and** confirmed by an independent read. Store the evidence path and `verifiedAt`.
9. **Test**: add a unit test with a mocked HTTP client covering success, a 400 validation error and a 401.

## Checklist

- [ ] ID is stable and business-oriented
- [ ] Input fields all have `.describe()` text in English
- [ ] No credentials in schemas, examples or evidence
- [ ] Verification status is honest
