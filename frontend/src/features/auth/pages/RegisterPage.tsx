import {
  Alert,
  Anchor,
  Box,
  Button,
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
    initialValues: { name: '', email: '', password: '' },
    validate: {
      name: (value) =>
        value.trim().length === 0
          ? 'Enter your business name'
          : value.trim().length > 150
            ? 'Use at most 150 characters'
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
        <Title order={1} fz={{ base: 28, md: 34 }}>
          Create your account
        </Title>
        <Text c="dimmed" mt={6}>
          Send campaigns in Tamil and English, and read every reply in one inbox.
        </Text>
      </Box>

      <Box
        component="form"
        noValidate
        onSubmit={form.onSubmit((values) =>
          register.mutate({
            name: values.name.trim(),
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
          <TextInput
            label="Business name"
            placeholder="Meena Stores"
            autoComplete="organization"
            size="md"
            key={form.key('name')}
            {...form.getInputProps('name')}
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
          <Button type="submit" size="md" loading={register.isPending} fullWidth mt="xs">
            Create account
          </Button>
          <Text fz="sm" ta="center" c="dimmed">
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
