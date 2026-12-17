# Connect Brevo to Dictate

Dictate talks to Brevo through Brevo's public API with an API key that you create in your Brevo account. The key is validated, encrypted at rest in the back-end and never sent to the browser or to the LLM (see [guardrails.md](guardrails.md)).

## 1. Create an API key in Brevo

1. Sign in to Brevo and open **Settings → SMTP & API → API Keys** (direct link: <https://app.brevo.com/settings/keys/api>).
2. Click **Generate a new API key**.
3. Fill in the form:
   - **Key name:** `Dictate` (any name works).
   - **Expiry:** your choice. Brevo also expires keys after 90 days without use.
   - **Access:** **Restricted** is recommended. Grant only what Dictate uses (next section). **Full** also works for a quick local test.

![Generate new API Key in Brevo](assets/brevo-generate-api-key.png)

4. Generate the key and copy it. It starts with `xkeysib-` and Brevo shows it only once.

### Permissions Dictate needs

With **Restricted** access, set at least:

| Brevo resource | Level | Why |
| --- | --- | --- |
| Contacts (contacts and lists) | Read/write or All | Find, create and update contacts; add them to lists |
| Email campaigns | All | Read campaigns and save new ones as **drafts** (Dictate never sends them) |
| Automation / workflows | Read | Read workflows; used to verify the private workflow action |
| Account and senders | Read | Validate the key (`GET /account`) and pick a sender for drafts |

Transactional email, SMS and WhatsApp can stay at **None**. If an action fails with *"The connected credential is not allowed to do this"*, the key is missing a permission. Edit the key in Brevo and try again; there is no need to reconnect.

> Never paste the key in a chat, an issue or a commit. Enter it only in Dictate's **Connect** screen.

## 2. Connect it in Dictate

1. Start Dictate (`make go`, see [SETUP.md](../SETUP.md)) and sign in at <http://localhost:3000> ([default credentials](authentication.md)).
2. Open **Connect** in the sidebar.
3. In **Product URL**, enter `https://app.brevo.com` (any `brevo.com` URL works) and click **Detect**. Dictate recognizes Brevo.
4. Choose **API key**, paste the key and click **Connect**.
5. Dictate calls Brevo's `GET /account` to validate the key. On success the sidebar shows **Connected to Brevo** with the account email.

## 3. Next steps

1. **Discovery:** run it to read Brevo's OpenAPI documents and publish the action catalog. It works without an OpenAI key, using the documented summaries; with one, the LLM writes clearer names and descriptions.
2. **Catalog:** browse the discovered actions, their input schemas and verification status.
3. **Chat:** ask for something, for example *"Create a contact for Eduardo (eduardo@example.com) and add him to the Newsletter list."* The chat needs `OPENAI_API_KEY` in `.env` and an OpenAI account with credits.

## Troubleshooting

| Message | What to do |
| --- | --- |
| *Brevo rejected this API key* when connecting | The key was mistyped, revoked or expired. Generate a new one. |
| *The connected credential is not allowed to do this* | Give the key the missing permission in Brevo (table above). |
| *The connected credential was rejected. Reconnect the product* | The key was revoked or expired after connecting. Connect again with a new key. |
| *The product is rate limiting requests* | Wait a few seconds and try again. |
