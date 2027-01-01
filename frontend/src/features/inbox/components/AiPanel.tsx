import { Alert, Badge, Button, Group, Loader, Paper, Stack, Text, Textarea } from '@mantine/core';
import { IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import {
  useAiConsent,
  useAnalyzeMessage,
  useGrantAi,
  useReplyDraft,
  useWithdrawAi,
} from '@/features/inbox/api/useMailActions';

const priorityColors = { critical: 'red', high: 'orange', normal: 'gray', low: 'blue' } as const;

/** AI help for one open message. Shows the consent text first; nothing is sent to the AI until the person agrees. */
export function AiPanel({ mailboxId, messageId }: { mailboxId: number; messageId: string }) {
  const consent = useAiConsent(mailboxId);
  const grant = useGrantAi(mailboxId);
  const withdraw = useWithdrawAi(mailboxId);
  const analyze = useAnalyzeMessage(mailboxId);
  const draft = useReplyDraft(mailboxId);
  const [instruction, setInstruction] = useState('');
  const status = consent.data;

  if (consent.isPending) return <Loader size="xs" />;
  if (!status || !status.availableOnServer) return null;

  if (!status.enabledForOrganization) {
    return (
      <Alert color="gray" icon={<IconSparkles size={16} />} title="AI help is off">
        An administrator can turn it on in Settings, Mailboxes.
      </Alert>
    );
  }

  if (status.status !== 'granted') {
    return (
      <Paper withBorder p="sm">
        <Stack gap="xs">
          <Text fw={600} size="sm">
            Allow AI help for this mailbox?
          </Text>
          <Text size="sm" style={{ whiteSpace: 'pre-line' }}>
            {status.consentText}
          </Text>
          <Group>
            <Button
              size="sm"
              loading={grant.isPending}
              onClick={() =>
                grant.mutate({
                  consentVersion: status.consentVersion,
                  consentTextHash: status.consentTextHash,
                })
              }
            >
              I agree
            </Button>
          </Group>
        </Stack>
      </Paper>
    );
  }

  const result = analyze.data;

  return (
    <Paper withBorder p="sm">
      <Stack gap="xs">
        <Group justify="space-between">
          <Group gap={6}>
            <IconSparkles size={16} />
            <Text fw={600} size="sm">
              AI help
            </Text>
          </Group>
          <Button
            size="compact-sm"
            variant="subtle"
            color="gray"
            loading={withdraw.isPending}
            onClick={() => withdraw.mutate(false)}
          >
            Turn AI off
          </Button>
        </Group>

        {!result && (
          <Button
            size="sm"
            variant="light"
            loading={analyze.isPending}
            onClick={() => analyze.mutate(messageId)}
          >
            Summarize this message
          </Button>
        )}

        {result && (
          <Stack gap={6}>
            <Text size="sm">{result.summary}</Text>
            <Group gap={6}>
              <Badge variant="light">{result.category}</Badge>
              <Badge color={priorityColors[result.priority]}>{result.priority}</Badge>
              <Badge variant="outline" color="gray">
                {result.sentiment}
              </Badge>
              {result.needsAttention && <Badge color="red">Needs attention</Badge>}
            </Group>
            <Text size="sm" c="dimmed">
              {result.priorityReason}
            </Text>
            {result.tasks.length > 0 && (
              <Stack gap={2}>
                {result.tasks.map((task, index) => (
                  <Text size="sm" key={index}>
                    • {task.title}
                    {task.dueDate ? ` (by ${task.dueDate})` : ''}
                  </Text>
                ))}
              </Stack>
            )}
          </Stack>
        )}

        <Textarea
          size="sm"
          placeholder="Optional: what should the reply say?"
          value={instruction}
          onChange={(event) => setInstruction(event.currentTarget.value)}
          maxLength={500}
        />
        <Button
          size="sm"
          variant="default"
          loading={draft.isPending}
          onClick={() => draft.mutate({ messageId, instruction: instruction.trim() || undefined })}
        >
          Write a reply draft
        </Button>
        {draft.data && (
          <Alert color="teal" p="xs">
            Saved to your Outlook Drafts. Nothing was sent.{' '}
            {draft.data.webLink && (
              <a href={draft.data.webLink} target="_blank" rel="noopener noreferrer">
                Open in Outlook
              </a>
            )}
          </Alert>
        )}
      </Stack>
    </Paper>
  );
}
