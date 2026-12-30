import { Button, Card, Group, Select, Stack, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { PageLoader } from '@/components/PageLoader';
import { QueryErrorAlert } from '@/components/QueryErrorAlert';
import { useOrganization, useUpdateOrganization } from '@/features/settings/api/useOrganization';
import type { Organization } from '@/features/settings/types';

const tooLong = (max: number) => (value: string) =>
  value.trim().length > max ? `Use at most ${max} characters` : null;

const timezones =
  typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : ['Asia/Kolkata'];

function OrganizationForm({
  organization,
  canEdit,
}: {
  organization: Organization;
  canEdit: boolean;
}) {
  const update = useUpdateOrganization();
  // Limits mirror the backend's UpdateOrganizationDto.
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      name: organization.name,
      industry: organization.industry ?? '',
      website: organization.website ?? '',
      country: organization.country ?? '',
      timezone: organization.timezone,
    },
    validate: {
      name: (value) => (!value.trim() ? 'Enter the business name' : tooLong(200)(value)),
      industry: tooLong(100),
      website: tooLong(500),
      country: tooLong(100),
    },
  });

  return (
    <Card withBorder padding="lg">
      <Title order={3} fz={18} mb="md">
        Business details
      </Title>
      <form
        noValidate
        onSubmit={form.onSubmit((values) => {
          // Blank optional fields are left out: the backend does not clear a field sent empty.
          const input = Object.fromEntries(
            Object.entries(values)
              .map(([key, value]) => [key, value.trim()])
              .filter(([, value]) => value !== ''),
          );
          update.mutate(input);
        })}
      >
        <Stack gap="sm" maw={480}>
          <TextInput
            label="Business name"
            required
            disabled={!canEdit}
            key={form.key('name')}
            {...form.getInputProps('name')}
          />
          <TextInput
            label="Industry"
            disabled={!canEdit}
            key={form.key('industry')}
            {...form.getInputProps('industry')}
          />
          <TextInput
            label="Website"
            placeholder="https://"
            disabled={!canEdit}
            key={form.key('website')}
            {...form.getInputProps('website')}
          />
          <Group grow>
            <TextInput
              label="Country"
              disabled={!canEdit}
              key={form.key('country')}
              {...form.getInputProps('country')}
            />
            <Select
              label="Time zone"
              searchable
              allowDeselect={false}
              data={timezones}
              disabled={!canEdit}
              key={form.key('timezone')}
              {...form.getInputProps('timezone')}
            />
          </Group>
          {canEdit && (
            <Group>
              <Button type="submit" loading={update.isPending}>
                Save details
              </Button>
            </Group>
          )}
        </Stack>
      </form>
    </Card>
  );
}

export function OrganizationTab({ canEdit }: { canEdit: boolean }) {
  const organization = useOrganization();

  if (organization.isPending) return <PageLoader />;
  if (organization.isError) {
    return (
      <QueryErrorAlert error={organization.error} onRetry={() => void organization.refetch()} />
    );
  }

  return <OrganizationForm organization={organization.data} canEdit={canEdit} />;
}
