export interface RenderContact {
  email: string;
  firstName: string | null;
  lastName: string | null;
  companyName: string | null;
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** The placeholders a template may use, e.g. {{first_name}}. Unknown ones are left empty. */
export const mergeFields = [
  'first_name',
  'last_name',
  'full_name',
  'email',
  'company_name',
  'unsubscribe_url',
] as const;

function valuesFor(contact: RenderContact, unsubscribeUrl: string) {
  const fullName = [contact.firstName, contact.lastName]
    .filter(Boolean)
    .join(' ');

  return {
    first_name: contact.firstName ?? '',
    last_name: contact.lastName ?? '',
    full_name: fullName,
    email: contact.email,
    company_name: contact.companyName ?? '',
    unsubscribe_url: unsubscribeUrl,
  } as Record<string, string>;
}

function fill(
  source: string,
  values: Record<string, string>,
  escape: (v: string) => string,
) {
  return source.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, key: string) =>
    escape(values[key.toLowerCase()] ?? ''),
  );
}

/**
 * Personalises one message. Contact values are HTML-escaped. Every message carries an unsubscribe
 * link: if the template has no {{unsubscribe_url}}, a footer with the link is added.
 */
export function renderMessage(
  template: { subject: string; html: string; text?: string | null },
  contact: RenderContact,
  unsubscribeUrl: string,
) {
  const values = valuesFor(contact, unsubscribeUrl);
  const hasLink = /\{\{\s*unsubscribe_url\s*\}\}/i.test(template.html);
  const footer = `<p style="font-size:12px;color:#666;text-align:center;margin-top:24px">You receive this email because you subscribed. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a></p>`;
  const html = fill(template.html, values, escapeHtml);
  const text = template.text
    ? fill(template.text, values, (v) => v)
    : undefined;

  return {
    subject: fill(template.subject, values, (v) => v.replace(/[\r\n]+/g, ' ')),
    html: hasLink ? html : html + footer,
    text: text
      ? /\{\{\s*unsubscribe_url\s*\}\}/i.test(template.text ?? '')
        ? text
        : `${text}\n\nUnsubscribe: ${unsubscribeUrl}`
      : undefined,
  };
}
