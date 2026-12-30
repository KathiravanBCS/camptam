import {
  BrevoAdapter,
  brevoEventKey,
  normalizeMessageId,
} from './brevo.adapter';
import { ProviderError } from './email-provider';
import { renderMessage } from './message-renderer';
import { SecretBoxService } from './secret-box.service';

const credentials = { apiKey: 'xkeysib-test-key', webhookSecret: 's3cret' };

function reply(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
) {
  return Promise.resolve(
    new Response(JSON.stringify(body), { status, headers }),
  );
}

describe('renderMessage', () => {
  const contact = {
    email: 'a@x.in',
    firstName: 'Kavya',
    lastName: '<b>R</b>',
    companyName: null,
  };

  it('fills placeholders, escapes contact values and adds a footer when the template has no link', () => {
    const out = renderMessage(
      {
        subject: 'Hi {{first_name}}',
        html: '<p>{{ first_name }} {{last_name}} {{unknown}}</p>',
        text: 'Hi {{first_name}}',
      },
      contact,
      'https://api.test/unsubscribe/T',
    );

    expect(out.subject).toBe('Hi Kavya');
    expect(out.html).toContain('<p>Kavya &lt;b&gt;R&lt;/b&gt; </p>');
    expect(out.html).toContain('href="https://api.test/unsubscribe/T"');
    expect(out.text).toBe(
      'Hi Kavya\n\nUnsubscribe: https://api.test/unsubscribe/T',
    );
  });

  it('uses the template’s own {{unsubscribe_url}} instead of adding a footer', () => {
    const out = renderMessage(
      { subject: 'S', html: '<a href="{{unsubscribe_url}}">stop</a>' },
      contact,
      'https://api.test/u/T',
    );

    expect(out.html).toBe('<a href="https://api.test/u/T">stop</a>');
  });

  it('keeps a header-injection attempt out of the subject', () => {
    const out = renderMessage(
      { subject: 'Hi {{first_name}}', html: 'x' },
      { ...contact, firstName: 'A\r\nBcc: evil@x.in' },
      'u',
    );

    expect(out.subject).not.toMatch(/[\r\n]/);
  });
});

describe('SecretBoxService', () => {
  const box = new SecretBoxService({ masterKey: 'a'.repeat(40) } as never);

  it('encrypts and decrypts, with a fresh IV each time', () => {
    const a = box.encrypt('{"apiKey":"k"}');
    const b = box.encrypt('{"apiKey":"k"}');

    expect(a).not.toBe(b);
    expect(a).not.toContain('apiKey');
    expect(box.decrypt(a)).toBe('{"apiKey":"k"}');
  });

  it('refuses tampered ciphertext', () => {
    const [v, iv, tag, data] = box.encrypt('hello').split('.');

    expect(() =>
      box.decrypt([v, iv, tag, `A${data.slice(1)}`].join('.')),
    ).toThrow();
  });

  it('signs tokens and rejects changed ones', () => {
    const token = box.signToken({ o: 1, c: 2 });

    expect(box.verifyToken(token)).toEqual({ o: 1, c: 2 });
    expect(box.verifyToken(`${token}x`)).toBeNull();
    expect(
      box.verifyToken(
        `${Buffer.from('{"o":9,"c":2}').toString('base64url')}.${token.split('.')[1]}`,
      ),
    ).toBeNull();
    expect(box.verifyToken('garbage')).toBeNull();
  });
});

describe('BrevoAdapter', () => {
  it('sends one transactional email with the api-key header and returns the message id without brackets', async () => {
    const http = jest
      .fn()
      .mockImplementation(() =>
        reply(201, { messageId: '<abc@smtp-relay.mailin.fr>' }),
      );
    const adapter = new BrevoAdapter('https://brevo.test/v3', http as never);
    const result = await adapter.send(credentials, {
      from: { name: 'Shop', email: 'hello@shop.in' },
      to: { email: 'kavya@x.in' },
      subject: 'Hi',
      html: '<p>Hi</p>',
      headers: { 'List-Unsubscribe': '<https://u>' },
      tags: ['campaign-CAMP0001'],
    });

    expect(result.providerMessageId).toBe('abc@smtp-relay.mailin.fr');

    const [url, init] = http.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as Record<string, unknown>;

    expect(url).toBe('https://brevo.test/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe(
      credentials.apiKey,
    );
    expect(body).toMatchObject({
      sender: { email: 'hello@shop.in' },
      to: [{ email: 'kavya@x.in' }],
      htmlContent: '<p>Hi</p>',
      headers: { 'List-Unsubscribe': '<https://u>' },
    });
  });

  it('marks 429 and 5xx as retryable (using the reset header) and other refusals as final', async () => {
    const responses = [
      reply(429, { message: 'slow down' }, { 'x-sib-ratelimit-reset': '2' }),
      reply(503, {}),
      reply(400, { message: 'sender not valid' }),
      reply(401, { message: 'Key not found' }),
    ];
    const adapter = new BrevoAdapter('https://brevo.test/v3', () =>
      responses.shift()!,
    );
    const msg = {
      from: { name: 'a', email: 'a@x.in' },
      to: { email: 'b@x.in' },
      subject: 's',
      html: 'h',
      headers: {},
    };
    const failure = async () => {
      try {
        await adapter.send(credentials, msg);
      } catch (error) {
        return error as ProviderError;
      }

      throw new Error('expected the send to fail');
    };
    const errors: ProviderError[] = [];

    for (let i = 0; i < 4; i += 1) errors.push(await failure());

    expect(errors.map((e) => [e.status, e.retryable])).toEqual([
      [429, true],
      [503, true],
      [400, false],
      [401, false],
    ]);
    expect(errors[0].retryAfterMs).toBe(2000);
    expect(errors[2].message).toBe('sender not valid');
  });

  it('keeps Brevo’s reason and code, such as an unauthorised IP', async () => {
    const message =
      'We have detected you are using an unrecognised IP address 1.2.3.4.';
    const adapter = new BrevoAdapter('https://brevo.test/v3', () =>
      reply(401, { code: 'unauthorized', message }),
    );

    await expect(adapter.verifyCredentials(credentials)).rejects.toMatchObject({
      status: 401,
      code: 'unauthorized',
      message,
    });
  });

  it('turns a network failure into a retryable error', async () => {
    const adapter = new BrevoAdapter('https://brevo.test/v3', () =>
      Promise.reject(new Error('boom')),
    );

    await expect(adapter.verifyCredentials(credentials)).rejects.toMatchObject({
      retryable: true,
    });
  });

  describe('webhooks', () => {
    const adapter = new BrevoAdapter(
      'https://brevo.test/v3',
      jest.fn() as never,
    );
    const base = {
      email: 'k@x.in',
      'message-id': '<m1@relay>',
      ts_event: 1_767_000_000,
      date: '2025-12-29 10:00:00',
    };

    it('accepts the secret as our header or as a Bearer token, and nothing else', () => {
      const same = (a: string, b: string) => a === b;

      expect(
        adapter.verifyWebhook(
          { 'x-camptam-webhook-secret': 's3cret' },
          credentials,
          same,
        ),
      ).toEqual({ ok: true, method: 'custom_header' });
      expect(
        adapter.verifyWebhook(
          { authorization: 'Bearer s3cret' },
          credentials,
          same,
        ),
      ).toEqual({ ok: true, method: 'bearer_token' });
      expect(
        adapter.verifyWebhook(
          { authorization: 'Bearer nope' },
          credentials,
          same,
        ).ok,
      ).toBe(false);
      expect(adapter.verifyWebhook({}, credentials, same)).toEqual({
        ok: false,
        method: 'none',
      });
    });

    it('maps Brevo events to ours, using UTC timestamps and no brackets in message ids', () => {
      const events = adapter.parseWebhook([
        { ...base, event: 'delivered' },
        { ...base, event: 'hard_bounce', reason: 'mailbox does not exist' },
        { ...base, event: 'soft_bounce' },
        { ...base, event: 'spam' },
        { ...base, event: 'unsubscribe' },
        { ...base, event: 'click', link: 'https://shop.in' },
        { ...base, event: 'something_new' },
        { event: 'delivered' },
      ]);

      expect(events.map((e) => [e.type, e.subtype])).toEqual([
        ['delivered', undefined],
        ['bounced', 'hard'],
        ['bounced', 'soft'],
        ['complained', undefined],
        ['unsubscribed', undefined],
        ['clicked', undefined],
      ]);
      expect(events[0].providerMessageId).toBe('m1@relay');
      expect(events[0].occurredAt.toISOString()).toBe(
        new Date(1_767_000_000_000).toISOString(),
      );
      expect(events[1].reason).toBe('mailbox does not exist');
    });

    it('builds the same event id for a repeated event and different ones otherwise', () => {
      const [a] = adapter.parseWebhook({ ...base, event: 'delivered' });
      const [b] = adapter.parseWebhook({ ...base, event: 'delivered' });
      const [c] = adapter.parseWebhook({
        ...base,
        event: 'delivered',
        ts_event: base.ts_event + 1,
      });
      const [d] = adapter.parseWebhook({
        ...base,
        event: 'click',
        link: 'https://a',
      });
      const [e] = adapter.parseWebhook({
        ...base,
        event: 'click',
        link: 'https://b',
      });

      expect(a.providerEventId).toBe(b.providerEventId);
      expect(new Set([a, c, d, e].map((x) => x.providerEventId)).size).toBe(4);
      expect(a.providerEventId).toBe(
        brevoEventKey('m1@relay', 'delivered', 1_767_000_000_000, undefined),
      );
      expect(normalizeMessageId(' <x@y> ')).toBe('x@y');
    });
  });
});
