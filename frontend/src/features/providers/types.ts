export interface ProviderConnection {
  id: number;
  uniqueCode: string;
  connectionName: string;
  providerCode: string;
  connectionStatus: 'pending' | 'verified' | 'failed' | 'disabled';
  isDefault: boolean;
  accountName: string | null;
  webhookRegistered: boolean;
  webhookUrl: string;
  verifiedAt: string | null;
  createdAt: string;
}

export interface ConnectionInput {
  connectionName: string;
  apiKey: string;
  isDefault?: boolean;
}

export interface WebhookSecret {
  webhookUrl: string;
  headerName: string;
  secret: string;
}

export type SenderStatus = 'unverified' | 'pending' | 'verified' | 'failed';

export interface SenderIdentity {
  id: number;
  uniqueCode: string;
  connectionId: number;
  senderName: string;
  senderEmail: string;
  replyToEmail: string | null;
  domain: string | null;
  verificationStatus: SenderStatus;
  isDefault: boolean;
}

export interface SenderInput {
  connectionId: number;
  senderName: string;
  senderEmail: string;
  replyToEmail?: string;
}

export const senderStatusColors: Record<SenderStatus, string> = {
  unverified: 'gray',
  pending: 'yellow',
  verified: 'teal',
  failed: 'red',
};

export const connectionStatusColors: Record<ProviderConnection['connectionStatus'], string> = {
  pending: 'yellow',
  verified: 'teal',
  failed: 'red',
  disabled: 'gray',
};
