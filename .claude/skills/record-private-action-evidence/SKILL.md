---
name: record-private-action-evidence
description: Capture and sanitize evidence for a private action (an operation available in a product's authenticated UI but absent from its public API). Use before adding a private action to the catalog and after reproducing it.
---

# Record private action evidence

## 1. Capture (done by a human on their own test account)

- Perform the action once in the product UI with browser DevTools open (Network tab).
- Save the relevant request: method, URL, request body, response status and body.
- Take one screenshot of the UI entry point (e.g. the template card).

## 2. Sanitize (mandatory before commit)

Remove or replace with `<redacted>`:

- `Cookie`, `Authorization`, `api-key`, `x-csrf-token` and any other auth header
- Account IDs that are not needed to understand the call, emails, names, IP addresses
- Any query string token

Then run:

```bash
grep -rniE "xkeysib|bearer |cookie:|session|csrf|@[a-z0-9-]+\.[a-z]{2,}" evidence/ || echo "clean"
```

## 3. File layout

```
evidence/<action_id>/
  capture.md         What was done in the UI, when, and the sanitized request/response
  ui-entry.png       Screenshot of the UI entry point (no personal data visible)
  reproduction.md    Written after Dictate runs it: run ID, created resource ID, independent read result
```

## 4. Update the catalog

- After capture: `verification.status = "observed"`, `evidence = "evidence/<action_id>/capture.md"`.
- After a fresh-chat run **and** an independent public-API read confirms the result: `status = "reproduced"`, `verifiedAt = <ISO date>`.
