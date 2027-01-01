import {
  Button,
  Checkbox,
  Group,
  Modal,
  Select,
  Stack,
  TagsInput,
  Text,
  TextInput,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { useCreateAutomation } from '@/features/automations/api/useAutomations';
import { authorizationText, weekdayLabels } from '@/features/automations/types';
import { useGetTemplates } from '@/features/templates/api/useTemplates';
import type { Mailbox } from '@/features/mailboxes/types';

const emailOk = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Create an automation. It starts switched off; the person confirms they allow it to send from their mailbox. */
export function AutomationFormModal({
  mailboxes,
  onClose,
}: {
  mailboxes: Mailbox[];
  onClose: () => void;
}) {
  const create = useCreateAutomation();
  const templates = useGetTemplates({ page: 1, pageSize: 100, sort: 'templateName', order: 'asc' });
  const form = useForm({
    mode: 'controlled',
    initialValues: {
      name: '',
      mailboxId: mailboxes[0] ? String(mailboxes[0].id) : '',
      triggerType: 'manual' as 'manual' | 'schedule',
      frequency: 'daily' as 'daily' | 'weekly',
      time: '09:00',
      weekday: 1,
      templateId: '',
      recipients: [] as string[],
      requiresApproval: true,
      authorizationConfirmed: false,
    },
    validate: {
      name: (value) => (value.trim() ? null : 'Give it a name'),
      mailboxId: (value) => (value ? null : 'Choose a mailbox'),
      templateId: (value) => (value ? null : 'Choose a template'),
      time: (value) =>
        /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : 'Use HH:MM, for example 09:00',
      recipients: (value) =>
        value.length === 0
          ? 'Add at least one recipient'
          : value.length > 20
            ? 'At most 20 recipients. For larger lists use a campaign.'
            : value.every(emailOk)
              ? null
              : 'One of the addresses is not valid',
      authorizationConfirmed: (value) => (value ? null : 'Please confirm to continue'),
    },
  });

  return (
    <Modal opened onClose={onClose} title="New automation" size="lg" closeOnClickOutside={false}>
      <form
        onSubmit={form.onSubmit((v) =>
          create.mutate(
            {
              name: v.name.trim(),
              mailboxId: Number(v.mailboxId),
              triggerType: v.triggerType,
              schedule:
                v.triggerType === 'schedule'
                  ? {
                      type: v.frequency,
                      time: v.time,
                      ...(v.frequency === 'weekly' ? { weekday: v.weekday } : {}),
                    }
                  : undefined,
              timeZone: 'Asia/Kolkata',
              templateId: Number(v.templateId),
              recipients: v.recipients,
              requiresApproval: v.requiresApproval,
              authorizationConfirmed: v.authorizationConfirmed,
            },
            { onSuccess: onClose },
          ),
        )}
      >
        <Stack gap="sm">
          <TextInput label="Name" {...form.getInputProps('name')} />
          <Select
            label="Send from"
            allowDeselect={false}
            data={mailboxes.map((m) => ({ value: String(m.id), label: m.emailAddress }))}
            {...form.getInputProps('mailboxId')}
          />
          <Select
            label="Template"
            placeholder="Choose a template"
            data={(templates.data?.items ?? []).map((t) => ({
              value: String(t.id),
              label: t.templateName,
            }))}
            {...form.getInputProps('templateId')}
          />
          <Text size="sm" c="dimmed">
            {
              '{{first_name}}, {{last_name}}, {{full_name}}, {{email}} and {{company_name}} are filled in from your contacts.'
            }
          </Text>
          <TagsInput
            label="Recipients (up to 20)"
            description="Each person gets their own one-to-one email."
            splitChars={[',', ';', ' ']}
            {...form.getInputProps('recipients')}
          />
          <Select
            label="When"
            allowDeselect={false}
            data={[
              { value: 'manual', label: 'Only when I start it' },
              { value: 'schedule', label: 'On a schedule (India time)' },
            ]}
            {...form.getInputProps('triggerType')}
          />
          {form.values.triggerType === 'schedule' && (
            <Group align="flex-end">
              <Select
                label="Repeat"
                allowDeselect={false}
                data={[
                  { value: 'daily', label: 'Every day' },
                  { value: 'weekly', label: 'Every week' },
                ]}
                {...form.getInputProps('frequency')}
              />
              {form.values.frequency === 'weekly' && (
                <Select
                  label="Day"
                  allowDeselect={false}
                  data={weekdayLabels.map((label, index) => ({ value: String(index), label }))}
                  value={String(form.values.weekday)}
                  onChange={(value) => form.setFieldValue('weekday', Number(value))}
                />
              )}
              <TextInput label="Time" w={100} {...form.getInputProps('time')} />
            </Group>
          )}
          <Checkbox
            label="Ask me to approve each run before anything is sent (recommended)"
            {...form.getInputProps('requiresApproval', { type: 'checkbox' })}
          />
          <Checkbox
            label={authorizationText}
            {...form.getInputProps('authorizationConfirmed', { type: 'checkbox' })}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={create.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
