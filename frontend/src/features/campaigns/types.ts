import type { SortOrder } from '@/shared/api/types';

export const campaignStatuses = [
  'draft',
  'scheduled',
  'queued',
  'processing',
  'paused',
  'completed',
  'failed',
  'cancelled',
] as const;
export type CampaignStatus = (typeof campaignStatuses)[number];

/** Sort fields the backend accepts (ListCampaignsQueryDto); they are also the grid's column ids. */
export const campaignSortFields = [
  'campaignName',
  'campaignStatus',
  'createdDate',
  'scheduledAt',
  'startedAt',
] as const;
export type CampaignSortField = (typeof campaignSortFields)[number];

export interface CampaignStats {
  recipients: number;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
  unsubscribed: number;
  failed: number;
  suppressed: number;
}

export interface Campaign {
  id: number;
  uniqueCode: string;
  campaignName: string;
  campaignStatus: CampaignStatus;
  emailTemplateId: number | null;
  providerConnectionId: number | null;
  senderIdentityId: number | null;
  subject: string | null;
  previewText: string | null;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  stats: CampaignStats;
}

export interface CampaignInput {
  campaignName: string;
  subject?: string;
  previewText?: string;
  emailTemplateId?: number;
  providerConnectionId?: number;
  senderIdentityId?: number;
}

export interface SendInput {
  listId?: number;
  allSubscribed?: boolean;
  scheduledAt?: string;
}

export interface SendResult {
  campaign: Campaign;
  eligible: number;
  suppressed: number;
  notSubscribed: number;
}

export interface CampaignsQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: CampaignStatus;
  sort: CampaignSortField;
  order: SortOrder;
}

export interface CampaignRecipient {
  id: number;
  contactId: number;
  email: string;
  status: string;
  sentAt: string | null;
  deliveredAt: string | null;
  openedAt: string | null;
  clickedAt: string | null;
  bouncedAt: string | null;
  failureReason: string | null;
}

export interface RecipientsQuery {
  page: number;
  pageSize: number;
  status?: string;
}

export interface ContactList {
  id: number;
  uniqueCode: string;
  listName: string;
  memberCount: number;
}

export const campaignStatusLabels: Record<CampaignStatus, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  queued: 'Queued',
  processing: 'Sending',
  paused: 'Paused',
  completed: 'Sent',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const campaignStatusColors: Record<CampaignStatus, string> = {
  draft: 'gray',
  scheduled: 'blue',
  queued: 'blue',
  processing: 'indigo',
  paused: 'yellow',
  completed: 'teal',
  failed: 'red',
  cancelled: 'gray',
};

export const recipientStatuses = [
  'queued',
  'sent',
  'delivered',
  'opened',
  'clicked',
  'bounced',
  'complained',
  'unsubscribed',
  'failed',
  'suppressed',
  'skipped',
] as const;
