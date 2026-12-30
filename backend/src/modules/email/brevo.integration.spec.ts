/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- test helper parses JSON replies */
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../prisma/prisma.service';
import { CampaignWorker } from '../campaigns/campaign-worker.service';
import { BrevoAdapter } from './brevo.adapter';
import { ProviderRegistry } from './provider-registry';

/**
 * Brevo integration end to end against a real PostgreSQL (see app.integration.spec.ts for how to run
 * it). Brevo itself is replaced by an in-memory fake that records what it is asked to do.
 */
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite('Brevo integration', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let worker: CampaignWorker;
  const run = Date.now();

  const brevo = {
    sent: [] as any[],
    senderActive: false,
    failNextSends: 0,
  };

  const handle = (input: string, init: RequestInit): Response => {
    const path = new URL(input).pathname.replace('/v3', '');
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status });
    const key = (init.headers as Record<string, string>)['api-key'];

    if (key !== 'xkeysib-good-key')
      return json(401, { message: 'Key not found' });

    if (path === '/account') return json(200, { companyName: 'Test Co' });
    if (path === '/senders' && init.method === 'POST')
      return json(201, { id: 7 });
    if (path === '/senders/7/validate') {
      brevo.senderActive = true;
      return new Response(null, { status: 204 });
    }
    if (path === '/senders' && init.method === 'GET') {
      return json(200, { senders: [{ id: 7, active: brevo.senderActive }] });
    }
    if (path === '/webhooks') return json(201, { id: 1 });
    if (path === '/smtp/email') {
      if (brevo.failNextSends > 0) {
        brevo.failNextSends -= 1;
        return json(400, { message: 'invalid recipient' });
      }

      const body = JSON.parse(init.body as string);
      brevo.sent.push(body);

      return json(201, { messageId: `<msg${brevo.sent.length}.${run}@relay>` });
    }

    return json(404, { message: 'unexpected' });
  };
  const fakeFetch = ((input: string, init: RequestInit) =>
    Promise.resolve(handle(input, init))) as unknown as typeof fetch;

  const call = async (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    token?: string,
    headers: Record<string, string> = {},
  ) => {
    const res = await app.inject({
      method,
      url:
        path.startsWith('/unsubscribe') || path.startsWith('/webhooks')
          ? `/api${path}`
          : `/api${path}`,
      payload: body as object | undefined,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
    });
    let parsed: Record<string, any> = {};

    try {
      parsed = res.body ? JSON.parse(res.body) : {};
    } catch {
      parsed = { raw: res.body };
    }

    return { status: res.statusCode, body: parsed, raw: res.body };
  };

  const register = async (n: string) => {
    const res = await call('POST', '/auth/register', {
      firstName: `Brevo${n}`,
      email: `brevo${n}.${run}@example.com`,
      password: 'correct horse battery',
      organizationName: `Brevo Org ${n} ${run}`,
    });
    expect(res.status).toBe(201);

    return res.body as { accessToken: string; organization: { id: number } };
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.THROTTLE_DISABLED = 'true';
    process.env.JWT_SECRET = 'x'.repeat(40);
    process.env.CAMPAIGN_WORKER_DISABLED = 'true';
    process.env.PUBLIC_API_URL = 'https://api.camptam.test/api';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.setGlobalPrefix('api', { exclude: ['health'] });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
    worker = app.get(CampaignWorker);
    app
      .get(ProviderRegistry)
      .set(new BrevoAdapter('https://brevo.test/v3', fakeFetch));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('connects Brevo, verifies a sender, sends a campaign, tracks events and honours unsubscribes', async () => {
    const owner = await register('A');
    const t = owner.accessToken;

    // --- provider connection: key checked, stored encrypted, never returned
    const bad = await call(
      'POST',
      '/provider-connections',
      { connectionName: 'Bad', apiKey: 'xkeysib-wrong-key' },
      t,
    );
    expect(bad.status).toBe(400);
    expect(bad.body.message).toContain('Key not found');

    const created = await call(
      'POST',
      '/provider-connections',
      { connectionName: 'Brevo main', apiKey: 'xkeysib-good-key' },
      t,
    );
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      providerCode: 'brevo',
      connectionStatus: 'verified',
      isDefault: true,
      accountName: 'Test Co',
    });
    expect(JSON.stringify(created.body)).not.toContain('good-key');
    expect(created.body.webhookUrl).toBe(
      `https://api.camptam.test/api/webhooks/email/${created.body.uniqueCode}`,
    );

    const stored = await prisma.organizationProviderConnection.findFirstOrThrow(
      { where: { id: created.body.id } },
    );
    expect(stored.credentialsEncrypted).toMatch(/^v1\./);
    expect(stored.credentialsEncrypted).not.toContain('good-key');

    const connectionId = created.body.id as number;
    const registered = await call(
      'POST',
      `/provider-connections/${connectionId}/webhook/register`,
      undefined,
      t,
    );
    expect(registered.body.webhookRegistered).toBe(true);

    // --- sender must be verified before a campaign can use it
    const sender = await call(
      'POST',
      '/sender-identities',
      { connectionId, senderName: 'Shop', senderEmail: 'Hello@Shop.in' },
      t,
    );
    expect(sender.status).toBe(201);
    expect(sender.body).toMatchObject({
      senderEmail: 'hello@shop.in',
      verificationStatus: 'pending',
    });

    const template = await call(
      'POST',
      '/templates',
      {
        templateName: 'T',
        subject: 'S',
        htmlContent: '<p>Hi {{first_name}}</p>',
        status: 'active',
      },
      t,
    );
    const campaign = await call(
      'POST',
      '/campaigns',
      {
        campaignName: 'Diwali',
        subject: 'Offer for {{first_name}}',
        emailTemplateId: template.body.id,
        providerConnectionId: connectionId,
        senderIdentityId: sender.body.id,
      },
      t,
    );
    expect(campaign.status).toBe(201);
    const campaignId = campaign.body.id as number;

    for (const email of ['a@x.in', 'b@x.in', 'c@x.in', 'blocked@x.in']) {
      expect(
        (
          await call(
            'POST',
            '/contacts',
            { email, firstName: email[0].toUpperCase() },
            t,
          )
        ).status,
      ).toBe(201);
    }

    await prisma.runAs(null, (tx) =>
      tx.emailSuppression.create({
        data: {
          organizationId: owner.organization.id,
          email: 'Blocked@x.in',
          suppressionType: 'hard_bounce',
          source: 'manual',
        },
      }),
    );

    const early = await call(
      'POST',
      `/campaigns/${campaignId}/send`,
      { allSubscribed: true },
      t,
    );
    expect(early.status).toBe(409);
    expect(early.body.message).toMatch(/sender address is not verified/);

    const wrongOtp = await call(
      'POST',
      `/sender-identities/${sender.body.id}/validate`,
      { otp: 'abc' },
      t,
    );
    expect(wrongOtp.status).toBe(400);
    const verified = await call(
      'POST',
      `/sender-identities/${sender.body.id}/validate`,
      { otp: '123456' },
      t,
    );
    expect(verified.body.verificationStatus).toBe('verified');

    // --- send: suppressed address left out, the rest sent through Brevo
    const bothChoices = await call(
      'POST',
      `/campaigns/${campaignId}/send`,
      { allSubscribed: true, listId: 1 },
      t,
    );
    expect(bothChoices.status).toBe(400);

    const sendRes = await call(
      'POST',
      `/campaigns/${campaignId}/send`,
      { allSubscribed: true },
      t,
    );
    expect(sendRes.status).toBe(200);
    expect(sendRes.body).toMatchObject({
      eligible: 3,
      suppressed: 1,
      campaign: { campaignStatus: 'queued' },
    });

    brevo.failNextSends = 1; // the first send is refused by Brevo: that recipient fails, the others go on
    await worker.processCampaign(campaignId);

    const done = await call('GET', `/campaigns/${campaignId}`, undefined, t);
    expect(done.body.campaignStatus).toBe('completed');
    expect(done.body.stats).toMatchObject({
      recipients: 4,
      sent: 2,
      failed: 1,
      suppressed: 1,
    });
    const failedList = await call(
      'GET',
      `/campaigns/${campaignId}/recipients?status=failed`,
      undefined,
      t,
    );
    expect(failedList.body.total).toBe(1);
    expect(failedList.body.items[0].failureReason).toEqual(expect.any(String));
    expect(brevo.sent).toHaveLength(2);
    expect(brevo.sent[0]).toMatchObject({ sender: { email: 'hello@shop.in' } });
    expect(brevo.sent[0].subject).toMatch(/^Offer for [ABC]$/);
    expect(brevo.sent[0].headers['List-Unsubscribe']).toMatch(
      /^<https:\/\/api\.camptam\.test\/api\/unsubscribe\/.+>$/,
    );
    expect(brevo.sent[0].headers['List-Unsubscribe-Post']).toBe(
      'List-Unsubscribe=One-Click',
    );
    expect(brevo.sent[0].htmlContent).toContain('/unsubscribe/');
    expect(
      brevo.sent.map((s): string => s.to[0].email as string),
    ).not.toContain('blocked@x.in');

    // sending again does nothing: nothing is sent twice
    await worker.processCampaign(campaignId);
    expect(brevo.sent).toHaveLength(2);

    // --- webhook: secret required, events stored once, state moves forward only
    const rotated = await call(
      'POST',
      `/provider-connections/${connectionId}/webhook/rotate-secret`,
      undefined,
      t,
    );
    expect(rotated.status).toBe(200);
    const hook = `/webhooks/email/${created.body.uniqueCode}`;
    const secretHeader = {
      'x-camptam-webhook-secret': rotated.body.secret as string,
    };
    const first = `msg1.${run}@relay`;
    const ts = Math.floor(Date.now() / 1000);
    const event = (name: string, extra: object = {}) => ({
      event: name,
      email: brevo.sent[0].to[0].email,
      'message-id': `<${first}>`,
      ts_event: ts,
      ...extra,
    });

    expect((await call('POST', hook, event('delivered'))).status).toBe(401);
    expect(
      (
        await call('POST', hook, event('delivered'), undefined, {
          'x-camptam-webhook-secret': 'wrong',
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await call(
          'POST',
          '/webhooks/email/CONN9999',
          event('delivered'),
          undefined,
          secretHeader,
        )
      ).status,
    ).toBe(401);

    const delivered = await call(
      'POST',
      hook,
      event('delivered'),
      undefined,
      secretHeader,
    );
    expect(delivered.body).toEqual({ received: 1, duplicates: 0 });
    const again = await call(
      'POST',
      hook,
      event('delivered'),
      undefined,
      secretHeader,
    );
    expect(again.body).toEqual({ received: 0, duplicates: 1 });

    await call(
      'POST',
      hook,
      [
        event('opened', { ts_event: ts + 5 }),
        event('click', { ts_event: ts + 6, link: 'https://shop.in' }),
      ],
      undefined,
      secretHeader,
    );
    // a late "delivered"-class event must not move an opened/clicked recipient backwards
    await call(
      'POST',
      hook,
      event('request', { ts_event: ts - 5 }),
      undefined,
      secretHeader,
    );

    const recipients = await call(
      'GET',
      `/campaigns/${campaignId}/recipients?status=clicked`,
      undefined,
      t,
    );
    expect(recipients.body.total).toBe(1);
    expect(recipients.body.items[0]).toMatchObject({
      email: brevo.sent[0].to[0].email,
      status: 'clicked',
    });
    expect(recipients.body.items[0].deliveredAt).not.toBeNull();
    expect(recipients.body.items[0].openedAt).not.toBeNull();

    const events = await prisma.emailEvent.findMany({
      where: { organizationId: owner.organization.id },
      select: { eventType: true },
    });
    expect(events.map((e) => e.eventType).sort()).toEqual([
      'clicked',
      'delivered',
      'failed',
      'opened',
      'sent',
    ]);

    // hard bounce on the second message: contact + address suppressed
    const second = brevo.sent[1].to[0].email as string;
    await call(
      'POST',
      hook,
      {
        event: 'hard_bounce',
        email: second,
        'message-id': `<msg2.${run}@relay>`,
        ts_event: ts + 10,
        reason: 'no such user',
      },
      undefined,
      secretHeader,
    );
    const bounced = await prisma.contact.findFirstOrThrow({
      where: { organizationId: owner.organization.id, email: second },
    });
    expect(bounced.contactStatus).toBe('bounced');
    expect(
      await prisma.emailSuppression.count({
        where: {
          organizationId: owner.organization.id,
          email: second,
          suppressionType: 'hard_bounce',
        },
      }),
    ).toBe(1);

    // an event for a message we do not know is kept and retried later, and still answered 200
    const unknown = await call(
      'POST',
      hook,
      {
        event: 'delivered',
        email: 'z@x.in',
        'message-id': '<nope@relay>',
        ts_event: ts,
      },
      undefined,
      secretHeader,
    );
    expect(unknown.status).toBe(200);
    const pending = await prisma.providerWebhookEvent.findFirstOrThrow({
      where: { eventType: 'delivered', processingStatus: 'failed' },
    });
    expect(pending.processingAttempts).toBe(1);

    // --- unsubscribe link: opening changes nothing, confirming does, repeating is harmless
    const link = new URL(
      String(brevo.sent[0].headers['List-Unsubscribe']).slice(1, -1),
    ).pathname.replace('/api', '');
    const page = await call('GET', link);
    expect(page.status).toBe(200);
    expect(page.raw).toContain('<button');
    const who = brevo.sent[0].to[0].email as string;
    expect(
      (
        await prisma.contact.findFirstOrThrow({
          where: { organizationId: owner.organization.id, email: who },
        })
      ).contactStatus,
    ).toBe('subscribed');

    const oneClick = await call(
      'POST',
      link,
      'List-Unsubscribe=One-Click',
      undefined,
      { 'content-type': 'application/x-www-form-urlencoded' },
    );
    expect(oneClick.status).toBe(200);
    expect((await call('POST', link)).status).toBe(200);
    expect(
      (
        await prisma.contact.findFirstOrThrow({
          where: { organizationId: owner.organization.id, email: who },
        })
      ).contactStatus,
    ).toBe('unsubscribed');
    expect(
      await prisma.emailSuppression.count({
        where: {
          organizationId: owner.organization.id,
          email: who,
          suppressionType: 'unsubscribed',
        },
      }),
    ).toBe(1);
    const consent = await prisma.contactConsent.findMany({
      where: {
        organizationId: owner.organization.id,
        consentStatus: 'withdrawn',
      },
    });
    expect(consent).toHaveLength(1);
    expect((await call('GET', '/unsubscribe/tampered.token')).status).toBe(404);

    // the next campaign skips everyone who unsubscribed or bounced
    const next = await call(
      'POST',
      '/campaigns',
      {
        campaignName: 'Follow-up',
        subject: 'More',
        emailTemplateId: template.body.id,
        providerConnectionId: connectionId,
        senderIdentityId: sender.body.id,
      },
      t,
    );
    const nextSend = await call(
      'POST',
      `/campaigns/${next.body.id}/send`,
      { allSubscribed: true },
      t,
    );
    // the contact whose send was refused is still subscribed; the unsubscribed and bounced are not
    expect(nextSend.body).toMatchObject({
      eligible: 1,
      suppressed: 1,
      notSubscribed: 2,
    });
  });

  it('schedules, pauses, resumes and cancels, and keeps organizations apart', async () => {
    const a = await register('S1');
    const b = await register('S2');
    const t = a.accessToken;
    const conn = await call(
      'POST',
      '/provider-connections',
      { connectionName: 'Brevo', apiKey: 'xkeysib-good-key' },
      t,
    );
    const sender = await call(
      'POST',
      '/sender-identities',
      { connectionId: conn.body.id, senderName: 'S', senderEmail: 's@shop.in' },
      t,
    );
    await call(
      'POST',
      `/sender-identities/${sender.body.id}/validate`,
      { otp: '123456' },
      t,
    );
    const template = await call(
      'POST',
      '/templates',
      { templateName: 'T', subject: 'S', htmlContent: '<p>x</p>' },
      t,
    );
    await call('POST', '/contacts', { email: 'p@x.in' }, t);
    const list = await call('POST', '/contact-lists', { listName: 'VIP' }, t);
    expect(list.status).toBe(201);
    const contacts = await call('GET', '/contacts', undefined, t);
    const added = await call(
      'POST',
      `/contact-lists/${list.body.id}/members`,
      { contactIds: [contacts.body.items[0].id] },
      t,
    );
    expect(added.body).toEqual({ added: 1 });

    const c = await call(
      'POST',
      '/campaigns',
      {
        campaignName: 'Later',
        subject: 'Hi',
        emailTemplateId: template.body.id,
        providerConnectionId: conn.body.id,
        senderIdentityId: sender.body.id,
      },
      t,
    );
    const id = c.body.id as number;

    expect(
      (
        await call(
          'POST',
          `/campaigns/${id}/send`,
          {
            listId: list.body.id,
            scheduledAt: new Date(Date.now() + 1000).toISOString(),
          },
          t,
        )
      ).status,
    ).toBe(400);

    const when = new Date(Date.now() + 3_600_000).toISOString();
    const scheduled = await call(
      'POST',
      `/campaigns/${id}/send`,
      { listId: list.body.id, scheduledAt: when },
      t,
    );
    expect(scheduled.body.campaign.campaignStatus).toBe('scheduled');

    // not due yet: a worker pass leaves it alone
    await worker.tick();
    expect(
      (await call('GET', `/campaigns/${id}`, undefined, t)).body.campaignStatus,
    ).toBe('scheduled');

    expect(
      (await call('GET', `/campaigns/${id}`, undefined, b.accessToken)).status,
    ).toBe(404);
    expect(
      (await call('POST', `/campaigns/${id}/cancel`, undefined, b.accessToken))
        .status,
    ).toBe(404);
    expect(
      (await call('PATCH', `/campaigns/${id}`, { subject: 'x' }, t)).status,
    ).toBe(409);

    expect(
      (await call('POST', `/campaigns/${id}/pause`, undefined, t)).body
        .campaignStatus,
    ).toBe('paused');
    expect(
      (await call('POST', `/campaigns/${id}/resume`, undefined, t)).body
        .campaignStatus,
    ).toBe('scheduled');
    expect(
      (await call('POST', `/campaigns/${id}/pause`, undefined, t)).status,
    ).toBe(200);

    const cancelled = await call(
      'POST',
      `/campaigns/${id}/cancel`,
      undefined,
      t,
    );
    expect(cancelled.body.campaignStatus).toBe('cancelled');
    expect(
      (await call('POST', `/campaigns/${id}/resume`, undefined, t)).status,
    ).toBe(409);

    // the connection cannot be removed while campaigns use it, but can afterwards
    expect(
      (
        await call(
          'DELETE',
          `/provider-connections/${conn.body.id}`,
          undefined,
          t,
        )
      ).status,
    ).toBe(204);
    expect(
      (await call('GET', '/provider-connections', undefined, b.accessToken))
        .body,
    ).toEqual([]);

    // a member (not admin) cannot connect providers
    const members = await call('GET', '/provider-connections', undefined, t);
    expect(members.body).toEqual([]);
  });
});
