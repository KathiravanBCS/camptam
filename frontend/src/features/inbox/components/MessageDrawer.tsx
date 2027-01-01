import { Alert, Badge, Button, Divider, Drawer, Group, Loader, Stack, Text } from '@mantine/core';
import { IconAlertCircle, IconArrowBackUp, IconPaperclip } from '@tabler/icons-react';
import { useState } from 'react';
import { AiPanel } from '@/features/inbox/components/AiPanel';
import { ComposeModal } from '@/features/inbox/components/ComposeModal';
import { useMessage, needsReconnect } from '@/features/inbox/api/useMessages';
import type { MailAddress } from '@/features/mailboxes/types';
import { getErrorMessage } from '@/shared/api/api-client';
import { formatBytes } from '@/shared/lib/formatBytes';
import dayjs from 'dayjs';

interface MessageDrawerProps {
  mailboxId: number | null;
  messageId: string | null;
  onClose: () => void;
  onReconnect: () => void;
}

const people = (list: MailAddress[]) =>
  list
    .map((person) => (person.name ? `${person.name} <${person.email}>` : person.email))
    .join(', ');

/** The body arrives already sanitized; the sandbox without allow-scripts is a second lock. */
const frameDocument = (html: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">` +
  `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">` +
  `<style>body{font:14px/1.5 system-ui,sans-serif;margin:12px;word-wrap:break-word}img{max-width:100%;height:auto}</style>` +
  `</head><body>${html}</body></html>`;

export function MessageDrawer({ mailboxId, messageId, onClose, onReconnect }: MessageDrawerProps) {
  const message = useMessage(mailboxId, messageId);
  const detail = message.data;
  const [replying, setReplying] = useState(false);

  return (
    <Drawer
      opened={messageId !== null}
      onClose={onClose}
      position="right"
      size="xl"
      title={detail?.subject || 'Message'}
    >
      {message.isPending && messageId !== null && <Loader size="sm" />}

      {message.isError &&
        (needsReconnect(message.error) ? (
          <Alert color="yellow" icon={<IconAlertCircle size={18} />} title="Reconnect needed">
            <Text fz="sm" mb="sm">
              Microsoft asked this mailbox to sign in again.
            </Text>
            <Button size="xs" onClick={onReconnect}>
              Reconnect mailbox
            </Button>
          </Alert>
        ) : (
          <Alert
            color="red"
            icon={<IconAlertCircle size={18} />}
            title="Could not open the message"
          >
            {getErrorMessage(message.error)}
          </Alert>
        ))}

      {detail && (
        <Stack gap="sm">
          <Stack gap={2}>
            <Text fz="sm">
              <b>From:</b> {detail.from ? people([detail.from]) : 'Unknown'}
            </Text>
            <Text fz="sm">
              <b>To:</b> {people(detail.to)}
            </Text>
            {detail.cc.length > 0 && (
              <Text fz="sm">
                <b>Cc:</b> {people(detail.cc)}
              </Text>
            )}
            <Text fz="sm" c="dimmed">
              {detail.receivedAt || detail.sentAt
                ? dayjs(detail.receivedAt ?? detail.sentAt).format('D MMM YYYY, h:mm A')
                : ''}
            </Text>
          </Stack>

          {detail.remoteImagesBlocked > 0 && (
            <Alert color="gray" variant="light" p="xs">
              {detail.remoteImagesBlocked} remote image{detail.remoteImagesBlocked === 1 ? '' : 's'}{' '}
              blocked to protect your privacy.
            </Alert>
          )}

          <Group>
            <Button
              size="xs"
              variant="light"
              leftSection={<IconArrowBackUp size={14} />}
              disabled={!detail.from || mailboxId === null}
              onClick={() => setReplying(true)}
            >
              Reply
            </Button>
          </Group>

          {mailboxId !== null && messageId !== null && (
            <AiPanel mailboxId={mailboxId} messageId={messageId} />
          )}

          <Divider />

          <iframe
            title="Message body"
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={frameDocument(detail.bodyHtml)}
            style={{ width: '100%', minHeight: 420, border: 0 }}
          />

          {detail.attachments.length > 0 && (
            <>
              <Divider label="Attachments" labelPosition="left" />
              <Group gap="xs">
                {detail.attachments
                  .filter((file) => !file.isInline)
                  .map((file) => (
                    <Badge
                      key={file.id}
                      variant="light"
                      color="gray"
                      leftSection={<IconPaperclip size={12} />}
                    >
                      {file.name} · {formatBytes(file.size)}
                    </Badge>
                  ))}
              </Group>
              <Text fz="xs" c="dimmed">
                Attachment download is coming in a later update.
              </Text>
            </>
          )}
        </Stack>
      )}
      {replying && detail?.from && mailboxId !== null && (
        <ComposeModal
          mailboxId={mailboxId}
          fromAddress="your mailbox"
          reply={{ messageId: detail.id, to: detail.from.email, subject: detail.subject }}
          onClose={() => setReplying(false)}
        />
      )}
    </Drawer>
  );
}
