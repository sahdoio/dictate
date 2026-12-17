---
name: add-integration
description: Onboard a new SaaS product into Dictate (domain detection, authentication, discovery sources). Use when the user wants Dictate to support a product other than Brevo.
---

# Add a product integration

1. **Create the folder** `back-end/src/modules/integrations/<product>/`.
2. **Domain matcher.** Register the product's domains (e.g. `brevo.com`, `app.brevo.com`) in the integration registry so a pasted URL resolves to it.
3. **Auth descriptor.** List the auth methods the product supports and which one is implemented. Include a short "where to get the key" text and a docs link for the setup screen.
4. **Connection check.** Implement `validate(credential)` using a cheap, read-only endpoint (Brevo: `GET /v3/account`). Return account name/email, never the credential.
5. **Discovery sources.** Provide the OpenAPI URL (or docs index) and the tags/paths in scope. Keep the initial scope small and say so in the README.
6. **Private actions (optional).** Add them with evidence following `record-private-action-evidence`.
7. **Run discovery** and check the catalog screen. Agent tools are generated from the catalog automatically; no agent code changes should be needed.
8. **Document** coverage and gaps in the README's integrations section.
