import { Alert, Button, Card, Group, PasswordInput, Stack, TextInput, Title } from '@mantine/core';
import { hasLength, isNotEmpty, useForm } from '@mantine/form';
import { IconAlertCircle } from '@tabler/icons-react';
import { useChangePassword } from '@/features/auth/api/useChangePassword';
import { useUpdateProfile } from '@/features/auth/api/useUpdateProfile';
import type { AuthUser } from '@/features/auth/types';
import { getErrorMessage } from '@/shared/api/api-client';

function ProfileForm({ user }: { user: AuthUser }) {
  const update = useUpdateProfile();
  // Limits mirror the backend's UpdateProfileDto.
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      firstName: user.firstName,
      lastName: user.lastName ?? '',
      profileImage: user.profileImage ?? '',
    },
    validate: {
      firstName: (value) =>
        !value.trim()
          ? 'Enter your first name'
          : value.trim().length > 100
            ? 'Use at most 100 characters'
            : null,
      lastName: (value) => (value.trim().length > 100 ? 'Use at most 100 characters' : null),
      profileImage: (value) =>
        value.trim() && !/^https:\/\/\S+$/.test(value.trim())
          ? 'Use a link that starts with https://'
          : null,
    },
  });

  return (
    <Card withBorder padding="lg">
      <Title order={3} fz={18} mb="md">
        Your profile
      </Title>
      <form
        noValidate
        onSubmit={form.onSubmit((values) =>
          update.mutate({
            firstName: values.firstName.trim(),
            lastName: values.lastName.trim(),
            profileImage: values.profileImage.trim() || null,
          }),
        )}
      >
        <Stack gap="sm" maw={480}>
          <TextInput label="Email" value={user.email} disabled />
          <Group grow>
            <TextInput
              label="First name"
              required
              key={form.key('firstName')}
              {...form.getInputProps('firstName')}
            />
            <TextInput
              label="Last name"
              key={form.key('lastName')}
              {...form.getInputProps('lastName')}
            />
          </Group>
          <TextInput
            label="Picture link"
            placeholder="https://…"
            key={form.key('profileImage')}
            {...form.getInputProps('profileImage')}
          />
          <Group>
            <Button type="submit" loading={update.isPending}>
              Save profile
            </Button>
          </Group>
        </Stack>
      </form>
    </Card>
  );
}

function PasswordForm() {
  const changePassword = useChangePassword();
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { currentPassword: '', newPassword: '' },
    validate: {
      currentPassword: isNotEmpty('Enter your current password'),
      newPassword: hasLength({ min: 8, max: 128 }, 'Use 8 to 128 characters'),
    },
  });

  return (
    <Card withBorder padding="lg">
      <Title order={3} fz={18} mb="md">
        Change password
      </Title>
      <form
        noValidate
        onSubmit={form.onSubmit((values) =>
          changePassword.mutate(values, { onSuccess: () => form.reset() }),
        )}
      >
        <Stack gap="sm" maw={480}>
          {changePassword.isError && (
            <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />}>
              {getErrorMessage(changePassword.error)}
            </Alert>
          )}
          <PasswordInput
            label="Current password"
            autoComplete="current-password"
            key={form.key('currentPassword')}
            {...form.getInputProps('currentPassword')}
          />
          <PasswordInput
            label="New password"
            description="At least 8 characters"
            autoComplete="new-password"
            key={form.key('newPassword')}
            {...form.getInputProps('newPassword')}
          />
          <Group>
            <Button type="submit" loading={changePassword.isPending}>
              Change password
            </Button>
          </Group>
        </Stack>
      </form>
    </Card>
  );
}

export function ProfileTab({ user }: { user: AuthUser }) {
  return (
    <Stack gap="md">
      <ProfileForm user={user} />
      <PasswordForm />
    </Stack>
  );
}
