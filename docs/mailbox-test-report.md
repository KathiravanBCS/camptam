# Mailbox features: test report

## Automated (run with `npx -y node@24 --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand`, needs `TEST_DATABASE_URL`)

150 backend tests across 16 suites pass against a real PostgreSQL. Microsoft Graph and the AI provider are replaced by fakes.

- Sign-in flow, token cache encryption and key rotation, mailbox ownership (another user or organization gets "not found" on every endpoint).
- Reading: list, search, thread, sanitized bodies, retry on 429 with Retry-After, refresh once on 401, reconnect prompt, no leakage of Microsoft error text.
- Sync: paging, removals, saved bookmark, start over on 410, paused and reconnect-needed mailboxes, throttling retry.
- Webhooks: validation token, wrong secret ignored, duplicates ignored, one sync queued, lifecycle notices, subscription create and renew.
- Sending: save first, draft-then-send once, idempotency, input checks, daily cap, cancel, unclear outcome is never repeated and is reconciled, refused and throttled sends.
- AI: four gates (server, organization, consent, request), caching, prompt-injection handling (delimiter cannot be closed by the email, invalid output dropped, nothing sent), reply drafts only, withdrawal stops AI and can delete results.
- Automations: schedule maths including time zones and daylight saving, approval, rejection, suppression, one run per scheduled moment, kill switch, pause and data deletion on disconnect.
- Housekeeping: retention, receipt purge, dead jobs visible to administrators only.
- Frontend: type check, lint, build, 41 unit tests.

## NOT tested (needs a real Microsoft tenant and a personal Outlook.com account)

These could not be run from the build environment and are untested:

- The real code exchange and consent screens, admin-consent-required, Conditional Access messages, unverified publisher blocking.
- Real Graph behavior: delta edge cases, webhook validation from Microsoft, subscription limits, `createReply` with `internetMessageHeaders`, throttling.
- Whether the draft header `x-camptam-key` is accepted and kept on a real mailbox.
- Personal account behavior, including notifications.
- The real AI provider (request shape follows its documented chat format, unverified against the live service).
- Browser checks of the new screens beyond type-check and build.

Suggested manual check list: connect a work account and a personal account; turn sync on and watch a new mail arrive; send a
message and a reply; schedule and cancel one; turn AI on as administrator and as a user, analyze a message and save a reply draft;
withdraw consent; create an automation, approve a run; disconnect with and without deleting copies.
