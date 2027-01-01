# Microsoft mailboxes: setup

CampTam connects a person's own Outlook or Microsoft 365 mailbox with delegated permissions. Brevo stays the
campaign sender; mailboxes are for one-to-one mail. Until `MICROSOFT_CLIENT_ID` is set the feature is off.

## 1. Register the app (Entra admin centre, a work or school tenant you own)

Make one registration per environment (`CampTam (local)`, `CampTam (staging)`, `CampTam (production)`); never share a secret.

1. **App registrations > New registration.**
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**
     (use "any organizational directory" only if `MICROSOFT_AUTHORITY=organizations`).
   - Redirect URI, platform **Web**: production `https://camptam-api.kathiravanvittobha.com/api/mailboxes/microsoft/callback`;
     local registration `http://localhost:8050/api/mailboxes/microsoft/callback`. No localhost URI on the production registration.
2. Copy the **Application (client) ID** into `MICROSOFT_CLIENT_ID`.
3. **Certificates & secrets > New client secret** (6 to 12 months). Copy the **Value** once into `MICROSOFT_CLIENT_SECRET`
   (Render environment, never git). Put the expiry date in your calendar.
4. **API permissions > Microsoft Graph > Delegated**: `openid`, `profile`, `email`, `offline_access`, `User.Read`, `Mail.Read`, `Mail.Send`.
   No application permissions. Do not click "Grant admin consent" for customers; their administrators do that in their own tenant.
5. **Authentication:** leave implicit grant unticked and "Allow public client flows" off.
6. **Branding & properties:** logo, home page, privacy statement and terms of service URLs (public pages), and the publisher domain.
7. **Manifest:** `requestedAccessTokenVersion` = `2` (needed with the `common` authority).
8. **Publisher verification** (needed before employees of most other organizations can connect without an administrator):
   Microsoft AI Cloud Partner Program account (Partner One ID), domain matching the publisher domain, then Branding & properties >
   Publisher verification. This proves who publishes the app; it is not a security certification.

## 2. Configure the API

`MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `MICROSOFT_AUTHORITY` (`common` or `organizations`), `FRONTEND_URL`,
and optionally `MICROSOFT_REDIRECT_URI` (must equal the Entra value exactly; production must be https).

## 3. What people will see

- Consent denied, administrator approval required, Conditional Access blocks, expired sign-in and unsupported accounts each
  show a plain message on Settings > Mailboxes.
- Some organizations only allow an administrator to approve the app. That is their choice and cannot be bypassed.
- Synchronization stays off until the person switches it on.

## 4. Reading mail (step C)

- Inbox, Sent and Drafts are read live from Microsoft Graph. Full message bodies are never stored.
- Only the person who connected a mailbox can read it. Other users and organizations get "not found".
- Access tokens stay in memory for about an hour; only the encrypted refresh cache is stored.
- Message bodies are sanitized on the server: scripts, forms and remote images are removed (the count of blocked images is shown), and the page shows them in a sandboxed frame.
- Opening a message writes an audit row (who, which mailbox, message id) but never the content.
- Reads retry on Microsoft's throttling (429, honouring Retry-After) and temporary errors; a rejected sign-in marks the mailbox "needs reconnect".
- Search uses Microsoft's own search (subject, sender and body); it cannot be combined with sorting, so results come in Microsoft's relevance order.
- Attachments are listed but cannot be downloaded yet.

## 5. Synchronization (step D)

- Switching sync on (Settings > Mailboxes) starts a first delta sync of Inbox and Sent Items from the chosen start date, and
  creates one Microsoft change subscription. Only headers are stored: sender, recipients, subject, a 255-character preview,
  flags. Never the body or attachments.
- Webhooks only say "something changed". A job then reads the changes with Microsoft's delta query. Repeated notifications are
  ignored (unique receipt), and a notification with a wrong secret is ignored.
- **Free hosting caveat:** Render's free plan sleeps the API, so Microsoft's notifications can be missed. A catch-up sync runs
  every 15 minutes while the API is awake (a timer in the API process), and a missed notification is repaired by the next
  one. For near-real-time mail, keep the API always on (paid plan) or run a separate worker (`MAIL_JOBS_ROLE=worker`).
- The subscription address must be public https (`MICROSOFT_WEBHOOK_URL`, default `PUBLIC_API_URL/webhooks/microsoft`). On a
  developer's computer there are no webhooks; the catch-up sync still works.
- If Microsoft forgets the delta bookmark (410) the folder is read again from the start date. If sign-in is refused, the mailbox
  becomes "needs reconnect" and sync stops.
- Subscriptions last under 3 days; a job renews those that run out within a day. Disconnecting or switching sync off removes it.
- Old messages are deleted after the organization's retention (default 90 days). A daily housekeeping job also removes expired
  sign-in attempts and notification receipts older than 14 days.

## 6. Sending (step E)

- **New permission:** drafts need `Mail.ReadWrite`. Mailboxes connected before this step must be reconnected once.
- Sending is draft-then-send: the message is saved in CampTam first, then created as a Microsoft draft and sent. The send call is
  never repeated automatically.
- States shown to people: waiting, sending, "Sent from your mailbox" (Microsoft accepted it), "Checking with Microsoft" (outcome
  unclear: do not resend), not sent, cancelled. CampTam never claims "delivered".
- If the outcome is unclear, a check looks at the draft: no longer a draft means it was sent; still a draft means it was not
  (and it is marked failed); missing from Drafts stays "checking" because it cannot be known.
- The same idempotency key never sends twice. Limits: 50 recipients per message, a daily cap per mailbox (default 100, in
  `mail_settings`), scheduled sends can be cancelled until sending starts.
- Bodies are cleaned on the server (no scripts, no remote images). Attachments cannot be sent yet.

## 7. AI help (step F)

- Off unless all four hold: the server has `AI_API_KEY`; an owner or admin turned AI on for the organization (and confirmed they
  read the provider's terms); the mailbox owner agreed to the consent text (versioned, hash recorded, append-only history); and
  the person asked for it on a specific message.
- Only the text of that message (no attachments, quoted history trimmed, at most 6,000 characters) is sent. The model has no
  tools and cannot send or read anything. Its answer is checked against a strict shape; anything else is dropped.
- Results (summary, category, priority, sentiment, tasks) are saved per message and prompt version and reused. Withdrawing
  consent stops AI at once, and can delete the saved results.
- Reply drafts are saved to Outlook Drafts. They are never sent by the AI.
- See `docs/mailbox-compliance.md` for what is unverified about the provider.

## 8. Automations (step G)

- A few named recipients (at most 20), one separate email each, from the owner's mailbox, daily or weekly at a set time
  (India time by default) or on demand. Suppressed addresses are skipped and counted.
- Only the owner of a mailbox can create automations for it, and must confirm the authorization text. Each run waits for
  approval unless switched off. An automation stops when the mailbox is disconnected or needs reconnecting.
- Not for lists: use campaigns (Brevo) for that.

## 9. Administration

- Owners and admins can see background jobs that failed for good (`GET /api/mail-admin/dead-jobs`) and put one back.
