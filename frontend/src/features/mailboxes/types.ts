export type MailboxStatus = 'connected' | 'needs_reauth' | 'disconnected' | 'error';

export interface Mailbox {
  id: number;
  uniqueCode: string;
  provider: 'microsoft';
  accountKind: 'work' | 'personal';
  emailAddress: string;
  displayName: string | null;
  status: MailboxStatus;
  grantedScopes: string[];
  connectedAt: string;
  syncEnabled: boolean;
  syncStartDate: string | null;
  lastSyncAt: string | null;
  isOwner: boolean;
}

export interface MailboxConfig {
  microsoftEnabled: boolean;
  allowPersonalAccounts: boolean;
  scopes: string[];
}

export const mailboxStatusColors: Record<MailboxStatus, string> = {
  connected: 'teal',
  needs_reauth: 'yellow',
  disconnected: 'gray',
  error: 'red',
};

/** What to tell the person after Microsoft sends them back with `mailbox_error=<code>`. */
export const mailboxErrorMessages: Record<string, string> = {
  consent_denied: 'You did not allow access, so nothing was connected. You can try again any time.',
  admin_consent_required:
    'Your organization needs an administrator to approve this app first. Ask them to approve CampTam in Microsoft Entra, then try again.',
  conditional_access_blocked:
    'Your organization’s sign-in rules blocked this sign-in (for example from this device or location). Ask your IT administrator.',
  session_expired: 'The Microsoft sign-in expired. Please try again.',
  unsupported_account:
    'This kind of Microsoft account cannot be connected. Use a work, school or personal Outlook account that has a mailbox.',
  invalid_request: 'That sign-in link was already used or has expired. Please start again.',
  not_configured: 'Microsoft mailboxes are not set up on this server yet.',
  sign_in_failed: 'Microsoft sign-in did not complete. Please try again.',
};
