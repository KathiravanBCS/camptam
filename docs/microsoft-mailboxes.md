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

- Inbox, Sent and Drafts are read live from Microsoft Graph; nothing is stored in CampTam's database yet (storage arrives with delta sync).
- Only the person who connected a mailbox can read it. Other users and organizations get "not found".
- Access tokens stay in memory for about an hour; only the encrypted refresh cache is stored.
- Message bodies are sanitized on the server: scripts, forms and remote images are removed (the count of blocked images is shown), and the page shows them in a sandboxed frame.
- Opening a message writes an audit row (who, which mailbox, message id) but never the content.
- Reads retry on Microsoft's throttling (429, honouring Retry-After) and temporary errors; a rejected sign-in marks the mailbox "needs reconnect".
- Search uses Microsoft's own search (subject, sender and body); it cannot be combined with sorting, so results come in Microsoft's relevance order.
- Attachments are listed but cannot be downloaded yet.
