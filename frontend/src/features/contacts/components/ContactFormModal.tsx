import { Button, Group, Modal, Select, Stack, TagsInput, TextInput } from '@mantine/core';
import { isEmail, useForm } from '@mantine/form';
import { useCreateContact } from '@/features/contacts/api/useCreateContact';
import { useUpdateContact } from '@/features/contacts/api/useUpdateContact';
import {
  contactLanguageLabels,
  contactLanguages,
  contactStatusLabels,
  contactStatuses,
  type Contact,
  type ContactInput,
  type ContactLanguage,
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
      name: contact?.name ?? '',
      phone: contact?.phone ?? '',
      city: contact?.city ?? '',
      language: (contact?.language ?? 'ta') as ContactLanguage,
      status: (contact?.status ?? 'SUBSCRIBED') as ContactStatus,
      tags: contact?.tags ?? [],
    },
    validate: {
      email: isEmail('Enter a valid email address'),
      name: (value) => (value.trim().length > 150 ? 'Use at most 150 characters' : null),
      phone: (value) =>
        value.trim() && !phonePattern.test(value.trim())
          ? 'Use the international format, for example +919876543210'
          : null,
      city: (value) => (value.trim().length > 100 ? 'Use at most 100 characters' : null),
      tags: (value) => (value.length > 20 ? 'Use at most 20 tags' : null),
    },
  });

  const handleSubmit = form.onSubmit((values) => {
    const input: ContactInput = {
      email: values.email.trim(),
      name: values.name.trim() || null,
      phone: values.phone.trim() || null,
      city: values.city.trim() || null,
      language: values.language,
      status: values.status,
      tags: values.tags,
    };

    if (!contact) {
      // A new contact: empty optional fields are left out.
      const { name, phone, city, ...rest } = input;
      create.mutate(
        { ...rest, name: name ?? undefined, phone: phone ?? undefined, city: city ?? undefined },
        { onSuccess: onClose },
      );
      return;
    }

    // An edit sends only what changed, and closes without a request when nothing did.
    const changes: Partial<ContactInput> = {};
    if (input.email !== contact.email) changes.email = input.email;
    if (input.name !== contact.name) changes.name = input.name;
    if (input.phone !== contact.phone) changes.phone = input.phone;
    if (input.city !== contact.city) changes.city = input.city;
    if (input.language !== contact.language) changes.language = input.language;
    if (input.status !== contact.status) changes.status = input.status;
    if (!sameTags(input.tags ?? [], contact.tags)) changes.tags = input.tags;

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
          <TextInput label="Name" key={form.key('name')} {...form.getInputProps('name')} />
          <Group grow>
            <TextInput
              label="Phone"
              placeholder="+919876543210"
              key={form.key('phone')}
              {...form.getInputProps('phone')}
            />
            <TextInput
              label="City"
              placeholder="Madurai"
              key={form.key('city')}
              {...form.getInputProps('city')}
            />
          </Group>
          <Group grow>
            <Select
              label="Language"
              data={contactLanguages.map((value) => ({
                value,
                label: contactLanguageLabels[value],
              }))}
              allowDeselect={false}
              key={form.key('language')}
              {...form.getInputProps('language')}
            />
            <Select
              label="Status"
              data={contactStatuses.map((value) => ({ value, label: contactStatusLabels[value] }))}
              allowDeselect={false}
              key={form.key('status')}
              {...form.getInputProps('status')}
            />
          </Group>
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
