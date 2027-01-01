# Mailbox features: data, privacy and compliance notes

This is a working document for the person responsible for the product. It is not legal advice.

## What CampTam stores about a connected mailbox

| Data | Where | Kept | Removed by |
|---|---|---|---|
| Microsoft refresh token (inside an encrypted cache) | `mailbox_credentials`, AES-256-GCM, key id recorded | While connected | Disconnect (hard delete) |
| Access tokens | Memory only, about an hour | Never stored | Restart, disconnect |
| Message headers (sender, recipients, subject, preview, flags) | `mailbox_messages` | Organization retention (default 90 days) | Disconnect (default), retention job |
| Delta bookmark (contains a Microsoft token) | `mailbox_sync_states`, encrypted | While syncing | Disconnect |
| Full message bodies, attachments | Not stored. Bodies are read live when a person opens a message | - | - |
| Messages CampTam sends (recipients, subject, body) | `mail_outbound_messages` | Until the organization is removed | Organization deletion |
| AI results | `mail_message_insights` | Until withdrawn (optional delete) or disconnect | Withdraw with delete, disconnect |
| AI consent history | `mail_ai_consents`, append-only | Permanent record of choices | - |
| Audit trail (who did what, ids only, no content) | `mail_audit_logs`, append-only | Permanent | - |

Disconnect asks whether to keep or delete the copies; the default deletes them (`deleteData=false` keeps them).

## Permissions requested from Microsoft (delegated only)

`openid`, `profile`, `email`, `offline_access`, `User.Read`, `Mail.Read`, `Mail.ReadWrite`, `Mail.Send`. No application
permissions, no `.All`, no shared-mailbox permissions. `Mail.ReadWrite` is needed for drafts (draft-then-send and AI reply drafts).

## Open items a person must settle (not decided here)

1. **AI provider terms (Groq).** The provider's retention and model-training terms were not read or verified during this build.
   The consent text says the provider's own terms apply, and an owner/admin must confirm they reviewed them before AI can be
   switched on. Read them, and record the date and what they say, before enabling AI for anyone.
2. **Microsoft's API terms for third-party AI.** Whether sending Microsoft 365 mail content to a third-party AI provider is
   allowed for this use needs a legal read (plan item U6). Until then keep AI off for customers who are not comfortable.
3. **Publisher verification.** Unverified multitenant apps asking for mail permissions are blocked by some organizations.
   Needs a Microsoft AI Cloud Partner Program account, a verified domain and an app in a work tenant.
4. **Personal Microsoft accounts.** Supported by configuration (`MICROSOFT_AUTHORITY=common`). Change notifications for personal
   accounts are not confirmed; the catch-up sync covers it.
5. **Privacy policy and terms pages.** Must exist and be public before production use (the Entra registration requires them).
6. **Data processing terms** with customers, for the mail content CampTam handles on their behalf.
7. **Hosting.** A free, sleeping host misses Microsoft notifications (see `docs/microsoft-mailboxes.md`).

## Security notes

- Sign-in uses the authorization code flow with PKCE, state and nonce; accounts are identified by tenant id + object id, never by email.
- Webhook calls are checked against a secret Microsoft echoes back (compared in constant time) and de-duplicated.
- Mail HTML is cleaned on the server and shown in a sandboxed frame without scripts; remote images are removed.
- The AI has no tools, its input is delimited as untrusted data, and its output is validated against a strict shape.
- Every mailbox endpoint is limited to the mailbox owner; other users and organizations receive "not found".
- Secrets (`MICROSOFT_CLIENT_SECRET`, `AI_API_KEY`, `CREDENTIALS_ENCRYPTION_KEY`) live in the host's secret store, never in the frontend.
