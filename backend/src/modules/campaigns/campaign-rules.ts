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

/** Columns a campaign list can be sorted by (the data grid's column ids). */
export const campaignSortFields = [
  'campaignName',
  'campaignStatus',
  'createdDate',
  'scheduledAt',
  'startedAt',
] as const;
export type CampaignSortField = (typeof campaignSortFields)[number];

export const recipientStatuses = [
  'pending',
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

/** Recipients per batch (campaign_batches). */
export const batchSize = 200;
/** Emails sent at the same time within a batch. */
export const sendConcurrency = 5;
/** A scheduled time must be at least this far ahead. */
export const minScheduleLeadMs = 60_000;
