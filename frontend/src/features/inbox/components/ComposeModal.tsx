import { Button, Group, Modal, Stack, TagsInput, Text, Textarea, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useMemo } from 'react';
import { useSendMail } from '@/features/inbox/api/useMailActions';

interface ComposeModalProps {
  mailboxId: number;
  fromAddress: string;
  onClose: () => void;
  /** Set when answering a message. */
  reply?: { messageId: string; to: string; subject: string };
}

const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const toHtml = (text: string) =>
  text
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');

const emailOk = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/** Write a message, or a reply, and send it from the chosen mailbox. Render it only while it is open. */
export function ComposeModal({ mailboxId, fromAddress, onClose, reply }: ComposeModalProps) {
  const send = useSendMail(mailboxId);
  // One key per opening of the dialog: a double click can never send the message twice.
  const idempotencyKey = useMemo(() => crypto.randomUUID(), []);
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      to: reply ? [reply.to] : ([] as string[]),
      cc: [] as string[],
      subject: reply ? (/^re:/i.test(reply.subject) ? reply.subject : `Re: ${reply.subject}`) : '',
      body: '',
    },
    validate: {
      to: (value) =>
        value.length === 0
          ? 'Add at least one recipient'
          : value.every(emailOk)
            ? null
            : 'One of the addresses is not valid',
      cc: (value) => (value.every(emailOk) ? null : 'One of the addresses is not valid'),
      subject: (value) => (value.trim() ? null : 'Write a subject'),
      body: (value) => (value.trim() ? null : 'Write a message'),
    },
  });

  return (
    <Modal
      opened
      onClose={onClose}
      title={reply ? 'Reply' : 'New message'}
      size="lg"
      closeOnClickOutside={false}
    >
      <form
        onSubmit={form.onSubmit((values) =>
          send.mutate(
            {
              to: values.to,
              cc: values.cc.length ? values.cc : undefined,
              subject: values.subject.trim(),
              bodyHtml: toHtml(values.body.trim()),
              idempotencyKey,
              replyToMessageId: reply?.messageId,
            },
            { onSuccess: onClose },
          ),
        )}
      >
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            From {fromAddress}
          </Text>
          <TagsInput
            label="To"
            placeholder="name@example.com, press Enter"
            splitChars={[',', ';', ' ']}
            key={form.key('to')}
            {...form.getInputProps('to')}
          />
          <TagsInput
            label="Cc"
            splitChars={[',', ';', ' ']}
            key={form.key('cc')}
            {...form.getInputProps('cc')}
          />
          <TextInput label="Subject" key={form.key('subject')} {...form.getInputProps('subject')} />
          <Textarea
            label="Message"
            minRows={8}
            autosize
            key={form.key('body')}
            {...form.getInputProps('body')}
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={send.isPending}>
              Cancel
            </Button>
            <Button type="submit" loading={send.isPending}>
              Send
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
