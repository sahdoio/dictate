# Capture: create_welcome_workflow

**Captured on:** 2026-12-17, on the account connected to Dictate, in the Brevo web app (Chrome).
**Captured how:** the action was performed once in the UI. The page's `fetch`/`XMLHttpRequest` calls were recorded in the page itself: method, URL, request body, status and response body, plus header **names** only. No header values, no cookies.

## UI path

Automations → Workflows → **Create an automation** → template **Welcome message** → language **English** → **Create automation**.

The template has three steps: *Contact added to list* → *Wait 2 days* → *Send an email*. Brevo opens the new workflow in the editor with the status **inactive**. Nothing is sent until someone picks a list, completes the email and clicks **Activate automation**.

## The request that creates the workflow

Of all the requests the click triggered, only one creates something in Brevo. The others went to analytics and screen-recording hosts (`fsrelay.brevo.com`, `px.ads.linkedin.com`, `ph.brevo.com`) and are not part of the action.

```http
POST https://workflow-apis.brevo.com/v1/workflow/create
Content-Type: application/json
```

No auth header is set by the page: the call is a credentialed cross-site `fetch`, so the browser attaches the dashboard login cookie (value never read).

```json
{
  "workflow_name": "Welcome message",
  "workflow_desc": "Send a welcome message after a subscriber joins your list.",
  "multiple_trigger": false,
  "premade_id": 1,
  "is_new_editor": true,
  "premade_lang": "en"
}
```

**Response:** `200`

```json
{ "scenario_id": 1 }
```

After this, the browser went to `https://app.brevo.com/automation/edit/1` (query string omitted), the editor for the new workflow.

## What this tells us

| Finding | Consequence for the catalog |
| --- | --- |
| The host is `workflow-apis.brevo.com`, not `api.brevo.com/v3`. The path `/v1/workflow/create` is not in Brevo's public API reference. | Private action. The public API only reads workflows (`list_workflows`, `get_workflow`). |
| The only header the page sets is `Content-Type`. Authentication is the dashboard login cookie, attached by the browser. | `credentialHeader: 'Cookie'`. The user pastes that cookie in **Connect → Private actions access**. It is stored encrypted and never reaches the model, the logs or the audit. |
| `premade_id: 1` selects the *Welcome message* template; `premade_lang` selects the email language. | Fixed body defaults. The agent only chooses `workflow_name`. |
| The response returns `scenario_id`, which is the workflow ID used by the editor URL. | The independent check reads it back with the public `get_workflow` and expects the status `inactive`. |

## Sanitization

- No cookie, token or anti-forgery value was read or stored. Only header names were recorded.
- Query strings were dropped from every URL.
- No email, name or account identifier appears above. `scenario_id: 1` is the first workflow of the account and identifies nothing outside it.
