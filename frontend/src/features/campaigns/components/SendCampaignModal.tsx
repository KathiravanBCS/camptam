import { useState } from 'react';
import { Alert, Button, Group, Modal, Radio, Select, Stack, Switch, Text } from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { useGetContactLists, useSendCampaign } from '@/features/campaigns/api/useCampaigns';
import type { Campaign } from '@/features/campaigns/types';

interface SendCampaignModalProps {
  campaign: Campaign;
  onClose: () => void;
}

/** Choose the audience and the time. Render it only while it is open. */
export function SendCampaignModal({ campaign, onClose }: SendCampaignModalProps) {
  const lists = useGetContactLists();
  const send = useSendCampaign();
  const [audience, setAudience] = useState<'all' | 'list'>('all');
  const [listId, setListId] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState<string | null>(null);

  const ready = campaign.subject && campaign.emailTemplateId && campaign.senderIdentityId;
  const whenDate = when ? new Date(when) : null;
  const [tooSoon, setTooSoon] = useState(false);
  const missingList = audience === 'list' && !listId;

  return (
    <Modal opened onClose={onClose} title={`Send "${campaign.campaignName}"`} centered>
      <Stack gap="sm">
        {!ready && (
          <Alert color="yellow">
            Edit the campaign first: it needs a subject, a template and a verified sender.
          </Alert>
        )}
        <Radio.Group
          label="Who gets it?"
          value={audience}
          onChange={(v) => setAudience(v as 'all' | 'list')}
        >
          <Stack gap={6} mt={6}>
            <Radio value="all" label="Every subscribed contact" />
            <Radio value="list" label="A contact list" />
          </Stack>
        </Radio.Group>
        {audience === 'list' && (
          <Select
            placeholder="Choose a list"
            value={listId}
            onChange={setListId}
            data={(lists.data ?? []).map((l) => ({
              value: String(l.id),
              label: `${l.listName} (${l.memberCount})`,
            }))}
            nothingFoundMessage="No lists yet"
          />
        )}
        <Switch
          label="Send later"
          checked={later}
          onChange={(e) => setLater(e.currentTarget.checked)}
        />
        {later && (
          <DateTimePicker
            label="Send at"
            placeholder="Pick date and time"
            value={when}
            onChange={(value) => {
              setWhen(value);
              setTooSoon(false);
            }}
            minDate={new Date()}
            error={tooSoon ? 'Pick a time at least a minute from now' : undefined}
          />
        )}
        <Text fz="xs" c="dimmed">
          People who unsubscribed, bounced or complained are always left out. Every email carries an
          unsubscribe link.
        </Text>
        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose} disabled={send.isPending}>
            Cancel
          </Button>
          <Button
            loading={send.isPending}
            disabled={!ready || missingList || (later && !whenDate)}
            onClick={() => {
              if (later && whenDate && whenDate.getTime() < Date.now() + 60_000) {
                setTooSoon(true);
                return;
              }

              send.mutate(
                {
                  id: campaign.id,
                  input: {
                    ...(audience === 'list' ? { listId: Number(listId) } : { allSubscribed: true }),
                    ...(later && whenDate ? { scheduledAt: whenDate.toISOString() } : {}),
                  },
                },
                { onSuccess: onClose },
              );
            }}
          >
            {later ? 'Schedule' : 'Send now'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
