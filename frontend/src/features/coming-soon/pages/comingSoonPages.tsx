import { IconInbox, IconSend } from '@tabler/icons-react';
import { ComingSoon } from '@/components/ComingSoon';

// Placeholders for the modules on the roadmap. Each becomes features/<module>/ when it is built.

export function CampaignsPage() {
  return (
    <ComingSoon
      title="Campaigns"
      icon={<IconSend size={36} />}
      description="Write a campaign in Tamil or English, pick contacts and send it. Delivery switches to a backup provider when one fails."
    />
  );
}

export function InboxPage() {
  return (
    <ComingSoon
      title="Inbox"
      icon={<IconInbox size={36} />}
      description="Gmail and Outlook replies in one place, streamed as they load and sorted by AI into leads, support and unsubscribe requests."
    />
  );
}
