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
  client_secret_invalid:
    'CampTam’s Microsoft client secret is wrong. In Microsoft Entra, copy the secret Value (not the Secret ID) into MICROSOFT_CLIENT_SECRET on the server, then try again.',
  client_secret_expired:
    'CampTam’s Microsoft client secret has expired. Create a new secret in Microsoft Entra, put its Value in MICROSOFT_CLIENT_SECRET on the server, then try again.',
  app_account_types:
    'The CampTam app in Microsoft Entra does not allow this kind of account. Set its supported account types to include personal Microsoft accounts, then try again.',
  redirect_uri_mismatch:
    'The redirect address in Microsoft Entra does not match this server. Add the callback URL to the app’s Web redirect URIs exactly as configured on the server, then try again.',
  sign_in_failed: 'Microsoft sign-in did not complete. Please try again.',
};

export type MailFolder = 'inbox' | 'sentitems' | 'drafts';

export const mailFolderLabels: Record<MailFolder, string> = {
  inbox: 'Inbox',
  sentitems: 'Sent',
  drafts: 'Drafts',
};

export interface MailAddress {
  name: string | null;
  email: string;
}

export interface MessageSummary {
  id: string;
  conversationId: string;
  subject: string;
  from: MailAddress | null;
  to: MailAddress[];
  receivedAt: string | null;
  sentAt: string | null;
  isRead: boolean;
  isDraft: boolean;
  hasAttachments: boolean;
  importance: 'low' | 'normal' | 'high';
  preview: string;
}

export interface MessagePage {
  items: MessageSummary[];
  nextCursor: string | null;
}

export interface AttachmentInfo {
  id: string;
  name: string;
  contentType: string;
  size: number;
  isInline: boolean;
}

export interface MessageDetail extends MessageSummary {
  cc: MailAddress[];
  bodyHtml: string;
  remoteImagesBlocked: number;
  attachments: AttachmentInfo[];
}

export interface MessagesQuery {
  folder: MailFolder;
  q?: string;
  unread?: boolean;
  cursor?: string;
}

export type OutboundState =
  'queued' | 'submitting' | 'accepted' | 'unknown' | 'failed' | 'cancelled';

export interface OutboundMessage {
  id: number;
  kind: 'new' | 'reply' | 'automation';
  state: OutboundState;
  to: string[];
  subject: string;
  scheduledFor: string;
  submittedAt: string | null;
  errorCode: string | null;
  createdAt: string;
}

export interface SendMailInput {
  to: string[];
  cc?: string[];
  subject: string;
  bodyHtml: string;
  idempotencyKey: string;
  replyToMessageId?: string;
}

/** What we can honestly say: Microsoft accepted it, not that the recipient received it. */
export const outboundStateLabels: Record<OutboundState, string> = {
  queued: 'Waiting to send',
  submitting: 'Sending',
  accepted: 'Sent from your mailbox',
  unknown: 'Checking with Microsoft (do not resend)',
  failed: 'Not sent',
  cancelled: 'Cancelled',
};

export interface AiConsentStatus {
  availableOnServer: boolean;
  enabledForOrganization: boolean;
  status: 'none' | 'granted' | 'withdrawn';
  consentVersion: string;
  consentText: string;
  consentTextHash: string;
  providerName: string;
}

export interface AiTask {
  title: string;
  dueDate: string | null;
}

export interface MessageAnalysis {
  summary: string;
  category: string;
  priority: 'critical' | 'high' | 'normal' | 'low';
  priorityReason: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  needsAttention: boolean;
  tasks: AiTask[];
  cached: boolean;
}

export interface ReplyDraft {
  draftId: string;
  replyText: string;
  webLink: string | null;
}
