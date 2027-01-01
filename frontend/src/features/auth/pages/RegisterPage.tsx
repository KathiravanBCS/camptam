import {
  Alert,
  Anchor,
  Box,
  Button,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { hasLength, isEmail, useForm } from '@mantine/form';
import { IconAlertCircle } from '@tabler/icons-react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useRegister } from '@/features/auth/api/useRegister';
import { getRedirectPath } from '@/features/auth/utils';
import { getErrorMessage } from '@/shared/api/api-client';
import { useAuthStore } from '@/shared/api/authStore';

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const accessToken = useAuthStore((state) => state.accessToken);
  const register = useRegister();
  // Limits mirror the backend's RegisterDto.
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { firstName: '', lastName: '', organizationName: '', email: '', password: '' },
    validate: {
      firstName: (value) =>
        value.trim().length === 0
          ? 'Enter your first name'
          : value.trim().length > 100
            ? 'Use at most 100 characters'
            : null,
      lastName: (value) => (value.trim().length > 100 ? 'Use at most 100 characters' : null),
      organizationName: (value) =>
        value.trim().length === 0
          ? 'Enter your business name'
          : value.trim().length > 200
            ? 'Use at most 200 characters'
            : null,
      email: isEmail('Enter a valid email address'),
      password: hasLength({ min: 8, max: 128 }, 'Use 8 to 128 characters'),
    },
  });

  if (accessToken) {
    return <Navigate to={getRedirectPath(searchParams)} replace />;
  }

  return (
    <Stack gap="xl" data-component="register-page">
      <Box>
        <Title order={1} fz={{ base: '1.75rem', md: '2.125rem' }} mb="xl">
          Create your account
        </Title>
        <Text c="dimmed">
          Send campaigns in Tamil and English, and read every reply in one inbox.
        </Text>
      </Box>

      <Box
        component="form"
        noValidate
        onSubmit={form.onSubmit((values) =>
          register.mutate({
            firstName: values.firstName.trim(),
            lastName: values.lastName.trim() || undefined,
            organizationName: values.organizationName.trim(),
            email: values.email.trim(),
            password: values.password,
          }),
        )}
      >
        <Stack gap="md">
          {register.isError && (
            <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />}>
              {getErrorMessage(register.error)}
            </Alert>
          )}
          <Group grow align="flex-start">
            <TextInput
              label="First name"
              placeholder="Meena"
              autoComplete="given-name"
              size="md"
              key={form.key('firstName')}
              {...form.getInputProps('firstName')}
            />
            <TextInput
              label="Last name"
              placeholder="Krishnan"
              autoComplete="family-name"
              size="md"
              key={form.key('lastName')}
              {...form.getInputProps('lastName')}
            />
          </Group>
          <TextInput
            label="Business name"
            placeholder="Meena Stores"
            autoComplete="organization"
            size="md"
            key={form.key('organizationName')}
            {...form.getInputProps('organizationName')}
          />
          <TextInput
            label="Email"
            placeholder="you@business.in"
            autoComplete="email"
            size="md"
            key={form.key('email')}
            {...form.getInputProps('email')}
          />
          <PasswordInput
            label="Password"
            description="At least 8 characters"
            autoComplete="new-password"
            size="md"
            key={form.key('password')}
            {...form.getInputProps('password')}
          />
          <Button type="submit" size="lg" loading={register.isPending} fullWidth mt="xs">
            Create account
          </Button>
          <Text ta="center" c="dimmed">
            Already have an account?{' '}
            <Anchor component={Link} to={`/login?${searchParams}`} fw={600}>
              Sign in
            </Anchor>
          </Text>
        </Stack>
      </Box>
    </Stack>
  );
}
