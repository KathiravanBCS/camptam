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
import { isEmail, isNotEmpty, useForm } from '@mantine/form';
import { IconAlertCircle } from '@tabler/icons-react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useLogin } from '@/features/auth/api/useLogin';
import { getRedirectPath } from '@/features/auth/utils';
import { getErrorMessage } from '@/shared/api/api-client';
import { useAuthStore } from '@/shared/api/authStore';

export function LoginPage() {
  const [searchParams] = useSearchParams();
  const accessToken = useAuthStore((state) => state.accessToken);
  const login = useLogin();
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: '', password: '' },
    validate: {
      email: isEmail('Enter a valid email address'),
      password: isNotEmpty('Enter your password'),
    },
  });

  if (accessToken) {
    return <Navigate to={getRedirectPath(searchParams)} replace />;
  }

  return (
    <Stack gap="xl" data-component="login-page">
      <Box>
        <Title order={1} fz={{ base: 28, md: 34 }}>
          Welcome back
        </Title>
        <Text c="dimmed" mt={6}>
          Sign in to manage your campaigns and inbox.
        </Text>
      </Box>

      <Box
        component="form"
        noValidate
        onSubmit={form.onSubmit((values) =>
          login.mutate({ email: values.email.trim(), password: values.password }),
        )}
      >
        <Stack gap="md">
          {login.isError && (
            <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />}>
              {getErrorMessage(login.error)}
            </Alert>
          )}
          <TextInput
            label="Email"
            placeholder="you@business.in"
            autoComplete="username"
            size="md"
            key={form.key('email')}
            {...form.getInputProps('email')}
          />
          <PasswordInput
            label="Password"
            autoComplete="current-password"
            size="md"
            key={form.key('password')}
            {...form.getInputProps('password')}
          />
          <Button type="submit" size="md" loading={login.isPending} fullWidth mt="xs">
            Sign in
          </Button>
          <Text fz="sm" ta="center" c="dimmed">
            New to CampTam?{' '}
            <Anchor component={Link} to={`/register?${searchParams}`} fw={600}>
              Create an account
            </Anchor>
          </Text>
        </Stack>
      </Box>
    </Stack>
  );
}
