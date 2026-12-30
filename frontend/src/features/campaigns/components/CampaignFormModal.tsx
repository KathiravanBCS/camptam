import { useMemo } from 'react';
import { Alert, Button, Group, Modal, Select, Stack, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useCreateCampaign, useUpdateCampaign } from '@/features/campaigns/api/useCampaigns';
import type { Campaign, CampaignInput } from '@/features/campaigns/types';
import { useConnections, useSenders } from '@/features/providers/api/useProviders';
import { useGetTemplates } from '@/features/templates/api/useTemplates';

interface CampaignFormModalProps {
  /** The draft to edit; leave out to create a new campaign. */
  campaign?: Campaign;
  onClose: () => void;
}

const templatePicker = { page: 1, pageSize: 100, sort: 'templateName', order: 'asc' } as const;

const asId = (value: string | null) => (value ? Number(value) : undefined);

/** Create or edit a draft campaign. Render it only while it is open, so its form starts fresh. */
export function CampaignFormModal({ campaign, onClose }: CampaignFormModalProps) {
  const create = useCreateCampaign();
  const update = useUpdateCampaign();
  const templates = useGetTemplates(templatePicker);
  const connections = useConnections();
  const senders = useSenders();
  const saving = create.isPending || update.isPending;

  const usable = (connections.data ?? []).filter((c) => c.connectionStatus === 'verified');
  const defaultConnection = usable.find((c) => c.isDefault) ?? usable[0];

  const form = useForm({
    mode: 'controlled',
    initialValues: {
      campaignName: campaign?.campaignName ?? '',
      subject: campaign?.subject ?? '',
      previewText: campaign?.previewText ?? '',
      emailTemplateId: campaign?.emailTemplateId ? String(campaign.emailTemplateId) : null,
      providerConnectionId: campaign?.providerConnectionId
        ? String(campaign.providerConnectionId)
        : defaultConnection
          ? String(defaultConnection.id)
          : null,
      senderIdentityId: campaign?.senderIdentityId ? String(campaign.senderIdentityId) : null,
    },
    validate: {
      campaignName: (v) => (v.trim() ? null : 'Give the campaign a name'),
      subject: (v) => (v.length > 998 ? 'Use at most 998 characters' : null),
      previewText: (v) => (v.length > 255 ? 'Use at most 255 characters' : null),
    },
  });

  const connectionId = asId(form.getValues().providerConnectionId);
  const senderOptions = useMemo(
    () =>
      (senders.data ?? [])
        .filter((s) => s.connectionId === connectionId)
        .map((s) => ({
          value: String(s.id),
          label: `${s.senderName} <${s.senderEmail}>${s.verificationStatus === 'verified' ? '' : ' (not verified)'}`,
          disabled: s.verificationStatus !== 'verified',
        })),
    [senders.data, connectionId],
  );

  const submit = form.onSubmit((values) => {
    const input: CampaignInput = {
      campaignName: values.campaignName.trim(),
      subject: values.subject.trim() || undefined,
      previewText: values.previewText.trim() || undefined,
      emailTemplateId: asId(values.emailTemplateId),
      providerConnectionId: asId(values.providerConnectionId),
      senderIdentityId: asId(values.senderIdentityId),
    };

    if (campaign) update.mutate({ id: campaign.id, input }, { onSuccess: onClose });
    else create.mutate(input, { onSuccess: onClose });
  });

  return (
    <Modal
      opened
      onClose={onClose}
      title={campaign ? 'Edit campaign' : 'New campaign'}
      centered
      size="lg"
    >
      <form noValidate onSubmit={submit}>
        <Stack gap="sm">
          {connections.isSuccess && usable.length === 0 && (
            <Alert color="yellow" title="Connect Brevo first">
              Add your Brevo API key and a verified sender in Settings, under Email, before sending.
              You can still save a draft.
            </Alert>
          )}
          <TextInput label="Campaign name" required {...form.getInputProps('campaignName')} />
          <Select
            label="Template"
            placeholder="Choose a template"
            searchable
            clearable
            data={(templates.data?.items ?? []).map((t) => ({
              value: String(t.id),
              label: t.templateName,
            }))}
            {...form.getInputProps('emailTemplateId')}
          />
          <TextInput
            label="Subject"
            description="Placeholders such as {{first_name}} are filled for every recipient."
            {...form.getInputProps('subject')}
          />
          <TextInput label="Preview text" {...form.getInputProps('previewText')} />
          <Group grow align="flex-start">
            <Select
              label="Send through"
              placeholder="Provider connection"
              data={usable.map((c) => ({ value: String(c.id), label: c.connectionName }))}
              value={form.getValues().providerConnectionId}
              onChange={(value) => {
                form.setFieldValue('providerConnectionId', value);
                form.setFieldValue('senderIdentityId', null);
              }}
              error={form.errors.providerConnectionId}
            />
            <Select
              label="Sender"
              placeholder="Verified sender"
              data={senderOptions}
              {...form.getInputProps('senderIdentityId')}
            />
          </Group>
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {campaign ? 'Save' : 'Create draft'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
