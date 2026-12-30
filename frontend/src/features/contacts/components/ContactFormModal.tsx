import { Button, Group, Modal, Select, Stack, TagsInput, TextInput } from '@mantine/core';
import { isEmail, useForm } from '@mantine/form';
import { useCreateContact } from '@/features/contacts/api/useCreateContact';
import { useUpdateContact } from '@/features/contacts/api/useUpdateContact';
import {
  contactStatusLabels,
  contactStatuses,
  type Contact,
  type ContactInput,
  type ContactStatus,
} from '@/features/contacts/types';

interface ContactFormModalProps {
  /** The contact to edit; leave out to add a new one. */
  contact?: Contact;
  onClose: () => void;
}

const phonePattern = /^\+[1-9][0-9]{6,14}$/;

function sameTags(a: string[], b: string[]) {
  return a.length === b.length && a.every((tag, index) => tag === b[index]);
}

const tooLong = (max: number) => (value: string) =>
  value.trim().length > max ? `Use at most ${max} characters` : null;

/** Add or edit a contact. Render it only while it is open, so its form starts fresh. */
export function ContactFormModal({ contact, onClose }: ContactFormModalProps) {
  const create = useCreateContact();
  const update = useUpdateContact();
  const saving = create.isPending || update.isPending;

  // Limits mirror the backend's CreateContactDto.
  const form = useForm({
    mode: 'uncontrolled',
    initialValues: {
      email: contact?.email ?? '',
      firstName: contact?.firstName ?? '',
      lastName: contact?.lastName ?? '',
      phoneNumber: contact?.phoneNumber ?? '',
      companyName: contact?.companyName ?? '',
      jobTitle: contact?.jobTitle ?? '',
      country: contact?.country ?? '',
      contactStatus: (contact?.contactStatus ?? 'subscribed') as ContactStatus,
      tags: contact?.tags ?? [],
    },
    validate: {
      email: isEmail('Enter a valid email address'),
      firstName: tooLong(100),
      lastName: tooLong(100),
      phoneNumber: (value) =>
        value.trim() && !phonePattern.test(value.trim())
          ? 'Use the international format, for example +919876543210'
          : null,
      companyName: tooLong(200),
      jobTitle: tooLong(150),
      country: tooLong(100),
      tags: (value) => (value.length > 20 ? 'Use at most 20 tags' : null),
    },
  });

  const handleSubmit = form.onSubmit((values) => {
    const text = (value: string) => value.trim() || null;
    const input = {
      email: values.email.trim(),
      firstName: text(values.firstName),
      lastName: text(values.lastName),
      phoneNumber: text(values.phoneNumber),
      companyName: text(values.companyName),
      jobTitle: text(values.jobTitle),
      country: text(values.country),
      contactStatus: values.contactStatus,
      tags: values.tags,
    } satisfies ContactInput;

    if (!contact) {
      // A new contact: empty optional fields are left out.
      const { email, contactStatus, tags, ...optional } = input;
      const filled = Object.fromEntries(
        Object.entries(optional).filter(([, value]) => value !== null),
      );
      create.mutate({ email, contactStatus, tags, ...filled }, { onSuccess: onClose });
      return;
    }

    // An edit sends only what changed, and closes without a request when nothing did.
    const changes: Partial<ContactInput> = {};
    if (input.email !== contact.email) changes.email = input.email;
    if (input.contactStatus !== contact.contactStatus) changes.contactStatus = input.contactStatus;
    if (!sameTags(input.tags, contact.tags)) changes.tags = input.tags;
    // Clearing an optional text field is sent as null, which empties it.
    for (const key of [
      'firstName',
      'lastName',
      'phoneNumber',
      'companyName',
      'jobTitle',
      'country',
    ] as const) {
      if (input[key] !== contact[key]) changes[key] = input[key];
    }

    if (Object.keys(changes).length === 0) {
      onClose();
      return;
    }

    update.mutate({ id: contact.id, input: changes }, { onSuccess: onClose });
  });

  return (
    <Modal
      opened
      onClose={onClose}
      title={contact ? 'Edit contact' : 'Add contact'}
      closeOnClickOutside={!saving}
      closeOnEscape={!saving}
      withCloseButton={!saving}
      centered
    >
      <form noValidate onSubmit={handleSubmit}>
        <Stack gap="sm">
          <TextInput
            label="Email"
            required
            key={form.key('email')}
            {...form.getInputProps('email')}
          />
          <Group grow>
            <TextInput
              label="First name"
              key={form.key('firstName')}
              {...form.getInputProps('firstName')}
            />
            <TextInput
              label="Last name"
              key={form.key('lastName')}
              {...form.getInputProps('lastName')}
            />
          </Group>
          <Group grow>
            <TextInput
              label="Phone"
              placeholder="+919876543210"
              key={form.key('phoneNumber')}
              {...form.getInputProps('phoneNumber')}
            />
            <TextInput
              label="Country"
              placeholder="India"
              key={form.key('country')}
              {...form.getInputProps('country')}
            />
          </Group>
          <Group grow>
            <TextInput
              label="Company"
              key={form.key('companyName')}
              {...form.getInputProps('companyName')}
            />
            <TextInput
              label="Job title"
              key={form.key('jobTitle')}
              {...form.getInputProps('jobTitle')}
            />
          </Group>
          <Select
            label="Status"
            data={contactStatuses.map((value) => ({ value, label: contactStatusLabels[value] }))}
            allowDeselect={false}
            key={form.key('contactStatus')}
            {...form.getInputProps('contactStatus')}
          />
          <TagsInput
            label="Tags"
            placeholder="Type a tag and press Enter"
            maxTags={20}
            key={form.key('tags')}
            {...form.getInputProps('tags')}
          />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {contact ? 'Save' : 'Add contact'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
