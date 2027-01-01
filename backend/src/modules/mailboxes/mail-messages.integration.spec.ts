/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- test helper parses JSON replies */
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../app.module';
import { SecretBoxService } from '../email/secret-box.service';
import { PrismaService } from '../../prisma/prisma.service';
import { GRAPH_FETCH, GRAPH_SLEEP } from './graph-client';
import {
  MICROSOFT_IDENTITY,
  ReauthRequiredError,
} from './microsoft-identity.client';

/** Needs a PostgreSQL with prisma/migrations applied: TEST_DATABASE_URL=postgresql://... npm test */
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const clientId = '11111111-2222-3333-4444-555555555555';

const message = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  conversationId: 'conv-1',
  subject: `Subject ${id}`,
  from: { emailAddress: { name: 'Ravi', address: 'ravi@example.com' } },
  toRecipients: [{ emailAddress: { address: 'me@contoso.com' } }],
  receivedDateTime: '2027-01-01T10:00:00Z',
  isRead: false,
  hasAttachments: true,
  importance: 'normal',
  bodyPreview: 'hello',
  ...extra,
});

suite('reading mail through Microsoft Graph', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const run = Date.now();
  const sleeps: number[] = [];
  const graphCalls: Array<{
    url: string;
    auth: string;
    headers: Record<string, string>;
  }> = [];
  let graphReply: (url: string, attempt: number) => Response;
  const identity = {
    tokenCalls: [] as Array<{ forceRefresh: boolean }>,
    tokenError: undefined as Error | undefined,
    buildAuthUrl: () => Promise.resolve('https://login.example/authorize'),
    exchangeCode: () => Promise.reject(new Error('not used')),
    acquireAccessToken(input: { tokenCache: string; forceRefresh?: boolean }) {
      identity.tokenCalls.push({ forceRefresh: input.forceRefresh ?? false });

      if (identity.tokenError) return Promise.reject(identity.tokenError);

      return Promise.resolve({
        accessToken: `access-${identity.tokenCalls.length}`,
        expiresOn: new Date(Date.now() + 3_600_000),
        tokenCache: input.tokenCache,
      });
    },
  };

  const json = (
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
  ) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json', ...headers },
    });

  const call = async (
    method: 'GET' | 'DELETE',
    path: string,
    token?: string,
  ) => {
    const res = await app.inject({
      method,
      url: `/api${path}`,
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
    });

    return {
      status: res.statusCode,
      body: res.body ? JSON.parse(res.body) : {},
    };
  };

  const register = async (n: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        firstName: `User${n}`,
        email: `rd${n}.${run}@example.com`,
        password: 'correct horse battery',
        organizationName: `Read Org ${n} ${run}`,
      },
    });

    return JSON.parse(res.body) as {
      accessToken: string;
      user: { id: number };
      organization: { id: number };
    };
  };

  /** A connected mailbox with stored (encrypted) credentials, created straight in the database. */
  const mailboxFor = async (
    who: Awaited<ReturnType<typeof register>>,
    label: string,
  ) => {
    const secrets = app.get(SecretBoxService);
    const created = await prisma.runAs(who.user.id, async (tx) => {
      const row = await tx.mailboxConnection.create({
        data: {
          organizationId: BigInt(who.organization.id),
          userId: BigInt(who.user.id),
          provider: 'microsoft',
          providerTenantId: 'tenant-1',
          providerAccountId: `oid-${label}-${run}`,
          accountKind: 'work',
          emailAddress: `${label}@contoso.com`,
          grantedScopes: ['Mail.Read'],
        },
      });
      await tx.mailboxCredential.create({
        data: {
          organizationId: row.organizationId,
          mailboxConnectionId: row.id,
          tokenCacheEncrypted: secrets.encrypt('{"cache":true}'),
          encryptionKeyId: secrets.keyId,
        },
      });

      return row;
    });

    return Number(created.id);
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.THROTTLE_DISABLED = 'true';
    process.env.JWT_SECRET = 'x'.repeat(40);
    process.env.MICROSOFT_CLIENT_ID = clientId;
    process.env.MICROSOFT_CLIENT_SECRET = 'test-secret';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MICROSOFT_IDENTITY)
      .useValue(identity)
      .overrideProvider(GRAPH_FETCH)
      .useValue((requestUrl: string, init: RequestInit) => {
        const headers = init.headers as Record<string, string>;
        graphCalls.push({
          url: requestUrl,
          auth: headers.authorization ?? '',
          headers,
        });

        return Promise.resolve(graphReply(requestUrl, graphCalls.length));
      })
      .overrideProvider(GRAPH_SLEEP)
      .useValue((ms: number) => {
        sleeps.push(ms);

        return Promise.resolve();
      })
      .compile();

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
  });

  beforeEach(() => {
    graphCalls.length = 0;
    sleeps.length = 0;
    identity.tokenCalls.length = 0;
    identity.tokenError = undefined;
    graphReply = () => json(200, { value: [] });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lists the inbox newest first with a cursor for the next page', async () => {
    const user = await register('A');
    const id = await mailboxFor(user, 'a');
    graphReply = () =>
      json(200, {
        value: [message('m1'), message('m2')],
        '@odata.nextLink':
          'https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$skiptoken=abc',
      });

    const res = await call(
      'GET',
      `/mailboxes/${id}/messages?top=2`,
      user.accessToken,
    );

    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0]).toMatchObject({
      id: 'm1',
      subject: 'Subject m1',
      from: { name: 'Ravi', email: 'ravi@example.com' },
      isRead: false,
    });
    expect(res.body.nextCursor).toEqual(expect.any(String));

    const first = new URL(graphCalls[0].url);
    expect(first.pathname).toBe('/v1.0/me/mailFolders/inbox/messages');
    expect(first.searchParams.get('$top')).toBe('2');
    expect(first.searchParams.get('$orderby')).toBe('receivedDateTime desc');
    expect(graphCalls[0].auth).toBe('Bearer access-1');
    expect(graphCalls[0].headers.prefer).toContain('ImmutableId');
    expect(graphCalls[0].headers['client-request-id']).toEqual(
      expect.any(String),
    );

    await call(
      'GET',
      `/mailboxes/${id}/messages?cursor=${res.body.nextCursor}`,
      user.accessToken,
    );
    expect(graphCalls[1].url).toContain('$skiptoken=abc');
  });

  it('reuses the access token while it is fresh', async () => {
    const user = await register('B');
    const id = await mailboxFor(user, 'b');
    await call('GET', `/mailboxes/${id}/messages`, user.accessToken);
    await call('GET', `/mailboxes/${id}/messages`, user.accessToken);

    expect(identity.tokenCalls).toHaveLength(1);
  });

  it('searches with $search (no $orderby), filters unread, and picks sent items', async () => {
    const user = await register('C');
    const id = await mailboxFor(user, 'c');
    await call(
      'GET',
      `/mailboxes/${id}/messages?q=${encodeURIComponent('invoice "march"')}`,
      user.accessToken,
    );
    await call(
      'GET',
      `/mailboxes/${id}/messages?unread=true`,
      user.accessToken,
    );
    await call(
      'GET',
      `/mailboxes/${id}/messages?folder=sentitems`,
      user.accessToken,
    );

    const search = new URL(graphCalls[0].url).searchParams;
    expect(search.get('$search')).toBe('"invoice  march "');
    expect(search.get('$orderby')).toBeNull();
    expect(graphCalls[0].headers.consistencylevel).toBe('eventual');
    expect(new URL(graphCalls[1].url).searchParams.get('$filter')).toBe(
      'isRead eq false',
    );
    expect(new URL(graphCalls[2].url).pathname).toContain(
      '/mailFolders/sentitems/',
    );
  });

  it('refuses page links that point anywhere but Microsoft Graph mail, and bad folders', async () => {
    const user = await register('D');
    const id = await mailboxFor(user, 'd');
    const evil = Buffer.from('https://evil.example/v1.0/me/messages').toString(
      'base64url',
    );
    const wrongPath = Buffer.from(
      'https://graph.microsoft.com/v1.0/users/x/messages',
    ).toString('base64url');

    expect(
      (
        await call(
          'GET',
          `/mailboxes/${id}/messages?cursor=${evil}`,
          user.accessToken,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call(
          'GET',
          `/mailboxes/${id}/messages?cursor=${wrongPath}`,
          user.accessToken,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call(
          'GET',
          `/mailboxes/${id}/messages?folder=../admin`,
          user.accessToken,
        )
      ).status,
    ).toBe(400);
    expect(graphCalls).toHaveLength(0);
  });

  it('opens a message with a sanitized body and attachment details', async () => {
    const user = await register('E');
    const id = await mailboxFor(user, 'e');
    graphReply = (requestUrl) =>
      requestUrl.includes('/attachments')
        ? json(200, {
            value: [
              {
                id: 'a1',
                name: 'invoice.pdf',
                contentType: 'application/pdf',
                size: 1234,
                isInline: false,
              },
            ],
          })
        : json(200, {
            ...message('m1'),
            ccRecipients: [{ emailAddress: { address: 'boss@contoso.com' } }],
            body: {
              contentType: 'html',
              content:
                '<p>Hi</p><script>alert(1)</script><img src="https://tracker.test/p.gif"><a href="javascript:x()">x</a>',
            },
          });

    const res = await call(
      'GET',
      `/mailboxes/${id}/messages/m1`,
      user.accessToken,
    );

    expect(res.status).toBe(200);
    expect(res.body.bodyHtml).toContain('<p>Hi</p>');
    expect(res.body.bodyHtml).not.toContain('script');
    expect(res.body.bodyHtml).not.toContain('tracker.test');
    expect(res.body.bodyHtml).not.toContain('javascript:');
    expect(res.body.remoteImagesBlocked).toBe(1);
    expect(res.body.cc[0].email).toBe('boss@contoso.com');
    expect(res.body.attachments[0]).toMatchObject({
      name: 'invoice.pdf',
      size: 1234,
    });

    const audit = await prisma.mailAuditLog.findMany({
      where: { mailboxConnectionId: id, action: 'mail.message.opened' },
    });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit[0].metadata)).not.toContain('Hi');
  });

  it('escapes plain-text bodies', async () => {
    const user = await register('F');
    const id = await mailboxFor(user, 'f');
    graphReply = (requestUrl) =>
      requestUrl.includes('/attachments')
        ? json(200, { value: [] })
        : json(200, {
            ...message('m2'),
            body: { contentType: 'text', content: '<b>not bold</b> & more' },
          });

    const res = await call(
      'GET',
      `/mailboxes/${id}/messages/m2`,
      user.accessToken,
    );

    expect(res.body.bodyHtml).toBe(
      '<pre>&lt;b&gt;not bold&lt;/b&gt; &amp; more</pre>',
    );
  });

  it('returns a conversation oldest first and refuses odd ids', async () => {
    const user = await register('G');
    const id = await mailboxFor(user, 'g');
    graphReply = () =>
      json(200, {
        value: [
          message('late', { receivedDateTime: '2027-01-02T10:00:00Z' }),
          message('early', { receivedDateTime: '2027-01-01T10:00:00Z' }),
        ],
      });

    const res = await call(
      'GET',
      `/mailboxes/${id}/conversations/AAQk-_=`,
      user.accessToken,
    );

    const odd = await call(
      'GET',
      `/mailboxes/${id}/conversations/${encodeURIComponent("x' or 1 eq 1")}`,
      user.accessToken,
    );
    expect(odd.status).toBe(400);
    expect((res.body as Array<{ id: string }>).map((m) => m.id)).toEqual([
      'early',
      'late',
    ]);
    expect(new URL(graphCalls[0].url).searchParams.get('$filter')).toBe(
      "conversationId eq 'AAQk-_='",
    );
  });

  it('waits for Retry-After on 429 and retries reads; gives up politely', async () => {
    const user = await register('H');
    const id = await mailboxFor(user, 'h');
    graphReply = (_url, attempt) =>
      attempt === 1
        ? json(
            429,
            { error: { code: 'TooManyRequests' } },
            { 'retry-after': '7' },
          )
        : json(200, { value: [message('m1')] });

    const ok = await call('GET', `/mailboxes/${id}/messages`, user.accessToken);
    expect(ok.status).toBe(200);
    expect(sleeps).toEqual([7000]);

    graphCalls.length = 0;
    graphReply = () =>
      json(429, { error: { code: 'TooManyRequests' } }, { 'retry-after': '1' });
    const slow = await call(
      'GET',
      `/mailboxes/${id}/messages`,
      user.accessToken,
    );
    expect(slow.status).toBe(503);
    expect(graphCalls).toHaveLength(5);
  });

  it('refreshes the token once on a 401, then asks for a reconnect', async () => {
    const user = await register('I');
    const id = await mailboxFor(user, 'i');
    graphReply = (_url, attempt) =>
      attempt === 1
        ? json(401, { error: { code: 'InvalidAuthenticationToken' } })
        : json(200, { value: [] });

    expect(
      (await call('GET', `/mailboxes/${id}/messages`, user.accessToken)).status,
    ).toBe(200);
    expect(identity.tokenCalls.map((c) => c.forceRefresh)).toEqual([
      false,
      true,
    ]);

    graphReply = () =>
      json(401, { error: { code: 'InvalidAuthenticationToken' } });
    const bad = await call(
      'GET',
      `/mailboxes/${id}/messages`,
      user.accessToken,
    );
    expect(bad.status).toBe(409);
    expect(bad.body.code).toBe('mailbox_reauth_required');
  });

  it('marks the mailbox needs_reauth when Microsoft says sign-in is required', async () => {
    const user = await register('J');
    const id = await mailboxFor(user, 'j');
    // Force a fresh token fetch by using a new mailbox (no cached access token) and a failing refresh.
    identity.tokenError = new ReauthRequiredError('invalid_grant');

    const res = await call(
      'GET',
      `/mailboxes/${id}/messages`,
      user.accessToken,
    );
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('mailbox_reauth_required');

    const row = await prisma.mailboxConnection.findUniqueOrThrow({
      where: { id },
    });
    expect(row.status).toBe('needs_reauth');
    expect(row.syncEnabled).toBe(false);

    const again = await call(
      'GET',
      `/mailboxes/${id}/messages`,
      user.accessToken,
    );
    expect(again.status).toBe(409);
    expect(graphCalls).toHaveLength(0);
  });

  it('maps Microsoft errors to safe answers without leaking details', async () => {
    const user = await register('K');
    const id = await mailboxFor(user, 'k');
    graphReply = () =>
      json(404, {
        error: { code: 'ErrorItemNotFound', message: 'secret internal detail' },
      });
    const missing = await call(
      'GET',
      `/mailboxes/${id}/messages/nope`,
      user.accessToken,
    );
    expect(missing.status).toBe(404);
    expect(JSON.stringify(missing.body)).not.toContain(
      'secret internal detail',
    );

    graphReply = () =>
      json(403, {
        error: { code: 'ErrorAccessDenied', message: 'policy xyz' },
      });
    const denied = await call(
      'GET',
      `/mailboxes/${id}/messages`,
      user.accessToken,
    );
    expect(denied.status).toBe(403);
    expect(JSON.stringify(denied.body)).not.toContain('policy xyz');

    graphReply = () => json(503, { error: { code: 'ServiceNotAvailable' } });
    expect(
      (await call('GET', `/mailboxes/${id}/messages`, user.accessToken)).status,
    ).toBe(502);
  });

  it('never lets another user or organization read a mailbox', async () => {
    const owner = await register('L');
    const outsider = await register('M');
    const id = await mailboxFor(owner, 'l');

    expect((await call('GET', `/mailboxes/${id}/messages`)).status).toBe(401);
    for (const path of [
      `/mailboxes/${id}/messages`,
      `/mailboxes/${id}/messages/m1`,
      `/mailboxes/${id}/conversations/c1`,
    ]) {
      expect((await call('GET', path, outsider.accessToken)).status).toBe(404);
    }

    expect(graphCalls).toHaveLength(0);
    expect(identity.tokenCalls).toHaveLength(0);
  });
});
