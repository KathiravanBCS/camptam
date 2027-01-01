export interface Schedule {
  type: 'daily' | 'weekly';
  time: string;
  weekday?: number;
}

export interface Automation {
  id: number;
  uniqueCode: string;
  name: string;
  mailboxId: number;
  triggerType: 'manual' | 'schedule';
  schedule: Schedule | null;
  timeZone: string;
  templateId: number;
  recipients: string[];
  enabled: boolean;
  requiresApproval: boolean;
  nextRunAt: string | null;
}

export interface AutomationRun {
  id: number;
  automationId: number;
  scheduledFor: string;
  status: 'awaiting_approval' | 'queued' | 'rejected' | 'failed';
  recipientCount: number;
  skippedCount: number;
  error: string | null;
}

export interface CreateAutomationInput {
  name: string;
  mailboxId: number;
  triggerType: 'manual' | 'schedule';
  schedule?: Schedule;
  timeZone: string;
  templateId: number;
  recipients: string[];
  requiresApproval: boolean;
  authorizationConfirmed: boolean;
}

export const weekdayLabels = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const authorizationText =
  'I allow CampTam to send the emails of this automation from my mailbox, at the times I set, to the recipients I listed. I can turn it off at any time, and it stops if I disconnect the mailbox.';

export const runStatusLabels: Record<AutomationRun['status'], string> = {
  awaiting_approval: 'Waiting for your approval',
  queued: 'Approved, sending',
  rejected: 'Rejected',
  failed: 'Failed',
};
