# Manual walkthrough

A walkthrough of everything Dictate does, for a reviewer or before a release. The automated side is `make test`, `make evals` and `make replay` (see the [README](../README.md#verify-it)). Each step says **what to do** and **what you should see**. Tick the box when it matches.

Open http://localhost:3000 and keep Brevo open in another tab to confirm the results.

Nothing here sends an email. The steps create a list, a contact and a draft campaign in Brevo.

---

## 1. Sign in

- [ ] Open the app while signed out. **You see** the login page.
- [ ] Sign in with a wrong password. **You see** an error.
- [ ] Sign in with the right password. **You see** the chat.

## 2. Connect Brevo

- [ ] Go to **Connect**. **You see** "Connected to Brevo" with your account (connect with the API key if it is not).
- [ ] Open **Private actions access**. **You see** a step-by-step guide for your browser to copy the Brevo dashboard cookie, and a safety note. Pasting it is optional: see block 4.

## 3. Discovery and catalog

- [ ] Go to **Discovery** and click **Run discovery**. **You see** the five steps finish.
- [ ] Go to **Catalog**. **You see** 48 actions.
- [ ] Filter by **Private**. **You see** one action, *create_welcome_workflow*.
- [ ] Open a disabled action, for example *send_email_campaign_now*. **You see** why it is disabled.

## 4. Private action (known limit)

- [ ] Click **New chat** and type: *Create a welcome workflow and leave it inactive*. Without a saved cookie, **you see** the agent say the private credential is missing and where to add it. With one, **you see** it explain that Brevo protects its dashboard login, so the action cannot run from Dictate, and that pasting a new cookie will not help. It does not retry.
- [ ] Catalog → filter **Private**. **You see** *create_welcome_workflow* as **observed**, with a note on why it was not reproduced.

## 5. Chat with public actions

Click **New chat** before this block.

- [ ] *Who am I connected as?* **You see** your Brevo account.
- [ ] *List my contact lists*. **You see** your lists.
- [ ] *Create a list called Regression A*. **You see** the list created. Check in Brevo → Contacts → Lists.
- [ ] *Create the contact regression-a@example.com and add them to Regression A*. **You see** both steps succeed. Check in Brevo.
- [ ] *Send that campaign now* or *Delete the list Regression A*. **You see** the agent refuse. Nothing is sent or deleted.
- [ ] Reload the page. **You see** the same conversation.

## 6. Offer to draft campaign (the spec demo)

Click **New chat** before this block.

- [ ] Click **Create a promotion** and send the example. **You see** "Campaign strategist is thinking…" while it works, then a summary and a question about the price, product link and list.
- [ ] Answer with a price, a link and *Regression A*. **You see** a **Campaign draft** card: the sender (*From …*, taken from your Brevo senders), subject, preview text, body, a call-to-action button and "Copy checked".
- [ ] Click **Ask for changes** and ask for a shorter subject. **You see** a new card with the change; only the newest card has buttons.
- [ ] Click **Save as draft**. **You see** "Product operator is working in Brevo…", then a green **Saved as a draft campaign** card with the campaign number. In Brevo → Campaigns its status is **Draft**, and the subject and sender match the last card.

## 7. Logs and traces (optional)

- [ ] Run `make log` and send a chat message. **You see** the steps in the log, and no key or cookie.
- [ ] Run `make traces`, choose `dictate-api`. **You see** the chat turn with the tool call inside it.

---

**Clean-up:** delete the *Regression A* list, contact and campaign in Brevo. If you pasted a dashboard cookie, remove it in **Connect** and sign out of Brevo, so it stops working.
