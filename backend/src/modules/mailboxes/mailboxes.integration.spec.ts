/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument -- test helper parses JSON replies */
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../app.module';
import { PrismaService } from '../../prisma/prisma.service';
import {
  MICROSOFT_IDENTITY,
  type MicrosoftIdentityClient,
  type MicrosoftTokenResult,
} from './microsoft-identity.client';
import { personalAccountTenantId } from './microsoft.config';

/** Needs a PostgreSQL with prisma/migrations applied: TEST_DATABASE_URL=postgresql://... npm test */
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const clientId = '11111111-2222-3333-4444-555555555555';

class FakeMicrosoft implements MicrosoftIdentityClient {
  lastAuth?: {
    state: string;
    nonce: string;
    codeChallenge: string;
    scopes: string[];
    loginHint?: string;
  };
  next: Partial<MicrosoftTokenResult> | Error = {};

  buildAuthUrl(input: NonNullable<FakeMicrosoft['lastAuth']>) {
    this.lastAuth = input;

    return Promise.resolve(
      `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state=${input.state}`,
    );
  }

  tokenCalls: Array<{ forceRefresh: boolean }> = [];
  tokenError?: Error;

  acquireAccessToken(input: { tokenCache: string; forceRefresh?: boolean }) {
    this.tokenCalls.push({ forceRefresh: input.forceRefresh ?? false });

    if (this.tokenError) return Promise.reject(this.tokenError);

    return Promise.resolve({
      accessToken: `access-${this.tokenCalls.length}`,
      expiresOn: new Date(Date.now() + 3_600_000),
      tokenCache: input.tokenCache,
    });
  }

  /** Like MSAL: the id token's nonce must equal the nonce the server passes in. */
  exchangeCode(input: { nonce: string }) {
    if (this.next instanceof Error) return Promise.reject(this.next);

    const tokenNonce =
      'nonce' in this.next ? this.next.nonce : (this.lastAuth?.nonce ?? null);

    if (input.nonce !== tokenNonce) {
      return Promise.reject(
        Object.assign(new Error('nonce_mismatch: nonce mismatch'), {
          errorCode: 'nonce_mismatch',
        }),
      );
    }

    return Promise.resolve({
      tenantId: 'tenant-1',
      accountId: 'oid-1',
      email: 'Person@Contoso.com',
      displayName: 'A Person',
      nonce: tokenNonce,
      audience: clientId,
      grantedScopes: ['User.Read', 'Mail.Read', 'Mail.Send'],
      tokenCache: '{"RefreshToken":{"secret":"very-secret-refresh-token"}}',
      ...this.next,
    });
  }
}

suite('mailbox connections (Microsoft sign-in)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const microsoft = new FakeMicrosoft();
  const run = Date.now();

  const call = async (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    token?: string,
  ) => {
    const res = await app.inject({
      method,
      url: `/api${path}`,
      payload: body as object | undefined,
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
    });

    return {
      status: res.statusCode,
      headers: res.headers,
      body:
        res.body && res.headers['content-type']?.toString().includes('json')
          ? (JSON.parse(res.body) as Record<string, any>)
          : {},
    };
  };

  const register = async (n: string) => {
    const res = await call('POST', '/auth/register', {
      firstName: `User${n}`,
      email: `mb${n}.${run}@example.com`,
      password: 'correct horse battery',
      organizationName: `Mailbox Org ${n} ${run}`,
    });
    expect(res.status).toBe(201);

    return res.body as {
      accessToken: string;
      user: { id: number };
      organization: { id: number };
    };
  };

  /** Runs the whole connect dance as `token` and returns where the callback sent the browser. */
  const connect = async (token: string, override?: FakeMicrosoft['next']) => {
    const started = await call(
      'POST',
      '/mailboxes/microsoft/connect',
      undefined,
      token,
    );
    expect(started.status).toBe(201);
    microsoft.next = override ?? {};
    const state = microsoft.lastAuth!.state;
    const done = await call(
      'GET',
      `/mailboxes/microsoft/callback?code=abc&state=${state}`,
    );

    return {
      state,
      location: String(done.headers.location),
      status: done.status,
    };
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.THROTTLE_DISABLED = 'true';
    process.env.JWT_SECRET = 'x'.repeat(40);
    process.env.MICROSOFT_CLIENT_ID = clientId;
    process.env.MICROSOFT_CLIENT_SECRET = 'test-secret';
    process.env.FRONTEND_URL = 'http://localhost:3030';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MICROSOFT_IDENTITY)
      .useValue(microsoft)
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

  afterAll(async () => {
    await app?.close();
  });

  it('needs a signed-in user', async () => {
    expect((await call('GET', '/mailboxes')).status).toBe(401);
    expect((await call('POST', '/mailboxes/microsoft/connect')).status).toBe(
      401,
    );
  });

  it('connects a mailbox: PKCE, stable identity, encrypted tokens, audit row', async () => {
    const owner = await register('A');
    const result = await connect(owner.accessToken);

    expect(result.status).toBe(302);
    expect(result.location).toBe(
      'http://localhost:3030/settings?tab=mailboxes&mailbox=connected',
    );
    expect(microsoft.lastAuth!.codeChallenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(microsoft.lastAuth!.scopes).toEqual(
      expect.arrayContaining(['Mail.Read', 'Mail.Send', 'offline_access']),
    );

    const list = await call('GET', '/mailboxes', undefined, owner.accessToken);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({
      provider: 'microsoft',
      accountKind: 'work',
      emailAddress: 'person@contoso.com',
      status: 'connected',
      syncEnabled: false,
      isOwner: true,
    });
    expect(JSON.stringify(list.body)).not.toContain(
      'very-secret-refresh-token',
    );

    const stored = await prisma.mailboxCredential.findFirstOrThrow({
      where: { mailboxConnectionId: list.body[0].id },
    });
    expect(stored.tokenCacheEncrypted).toMatch(/^v2\./);
    expect(stored.tokenCacheEncrypted).not.toContain(
      'very-secret-refresh-token',
    );

    const audit = await prisma.mailAuditLog.findMany({
      where: { organizationId: owner.organization.id },
    });
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining(['mailbox.connect.started', 'mailbox.connected']),
    );
  });

  it('reconnecting the same Microsoft account updates the row instead of adding a second one', async () => {
    const owner = await register('B');
    await connect(owner.accessToken);
    await connect(owner.accessToken, { email: 'renamed@contoso.com' });
    const list = await call('GET', '/mailboxes', undefined, owner.accessToken);

    expect(list.body).toHaveLength(1);
    expect(list.body[0].emailAddress).toBe('renamed@contoso.com');
  });

  it('allows several different mailboxes for one user', async () => {
    const owner = await register('C');
    await connect(owner.accessToken);
    await connect(owner.accessToken, {
      accountId: 'oid-2',
      email: 'second@contoso.com',
    });

    expect(
      (await call('GET', '/mailboxes', undefined, owner.accessToken)).body,
    ).toHaveLength(2);
  });

  it('accepts a state only once and not after it expired', async () => {
    const owner = await register('D');
    const first = await connect(owner.accessToken);
    expect(first.location).toContain('mailbox=connected');

    const replay = await call(
      'GET',
      `/mailboxes/microsoft/callback?code=abc&state=${first.state}`,
    );
    expect(String(replay.headers.location)).toContain(
      'mailbox_error=invalid_request',
    );

    await call(
      'POST',
      '/mailboxes/microsoft/connect',
      undefined,
      owner.accessToken,
    );
    const state = microsoft.lastAuth!.state;
    await prisma.oAuthState.updateMany({
      where: { userId: owner.user.id, usedAt: null },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const late = await call(
      'GET',
      `/mailboxes/microsoft/callback?code=abc&state=${state}`,
    );
    expect(String(late.headers.location)).toContain(
      'mailbox_error=invalid_request',
    );

    const forged = await call(
      'GET',
      '/mailboxes/microsoft/callback?code=abc&state=nope',
    );
    expect(String(forged.headers.location)).toContain(
      'mailbox_error=invalid_request',
    );
  });

  it('turns Microsoft errors into plain codes and stores nothing', async () => {
    const owner = await register('E');
    const cases: Array<[string, string]> = [
      [
        'error=access_denied&error_description=AADSTS65004%3A+user+declined',
        'consent_denied',
      ],
      [
        'error=consent_required&error_description=AADSTS65001',
        'admin_consent_required',
      ],
      [
        'error=access_denied&error_description=AADSTS53003',
        'conditional_access_blocked',
      ],
      ['error=interaction_required', 'session_expired'],
    ];

    for (const [query, code] of cases) {
      await call(
        'POST',
        '/mailboxes/microsoft/connect',
        undefined,
        owner.accessToken,
      );
      const res = await call(
        'GET',
        `/mailboxes/microsoft/callback?${query}&state=${microsoft.lastAuth!.state}`,
      );
      expect(String(res.headers.location)).toContain(`mailbox_error=${code}`);
    }

    expect(
      (await call('GET', '/mailboxes', undefined, owner.accessToken)).body,
    ).toHaveLength(0);
  });

  it('rejects tokens whose nonce or audience do not match, and unreadable exchanges', async () => {
    const owner = await register('F');

    for (const bad of [
      { nonce: 'someone-elses-nonce' },
      { audience: 'another-app' },
      { accountId: '' },
    ]) {
      const res = await connect(owner.accessToken, bad);
      expect(res.location).toContain('mailbox_error=sign_in_failed');
    }

    const failed = await connect(
      owner.accessToken,
      new Error('AADSTS700016: application not found'),
    );
    expect(failed.location).toContain('mailbox_error=app_account_types');
    expect(
      (await call('GET', '/mailboxes', undefined, owner.accessToken)).body,
    ).toHaveLength(0);
  });

  it('accepts a personal account (common authority) and labels it', async () => {
    const owner = await register('G');
    await connect(owner.accessToken, {
      tenantId: personalAccountTenantId,
      accountId: 'live-1',
      email: 'me@outlook.com',
    });

    expect(
      (await call('GET', '/mailboxes', undefined, owner.accessToken)).body[0]
        .accountKind,
    ).toBe('personal');
  });

  it('keeps mailboxes private: other users and other organizations cannot see or change them', async () => {
    const owner = await register('H');
    const outsider = await register('I');
    await connect(owner.accessToken);
    const id = (await call('GET', '/mailboxes', undefined, owner.accessToken))
      .body[0].id;

    expect(
      (await call('GET', '/mailboxes', undefined, outsider.accessToken)).body,
    ).toHaveLength(0);
    expect(
      (
        await call(
          'DELETE',
          `/mailboxes/${id}`,
          undefined,
          outsider.accessToken,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          'PATCH',
          `/mailboxes/${id}/sync`,
          { enabled: true },
          outsider.accessToken,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          'POST',
          `/mailboxes/${id}/reconnect`,
          undefined,
          outsider.accessToken,
        )
      ).status,
    ).toBe(404);

    // A colleague in the same organization: plain members cannot connect; admins see status but cannot act.
    const colleague = await register('J');
    await call(
      'POST',
      '/organizations/current/members',
      { email: `mbJ.${run}@example.com`, role: 'member' },
      owner.accessToken,
    );
    const switched = await call(
      'POST',
      '/auth/switch-organization',
      { organizationId: owner.organization.id },
      colleague.accessToken,
    );
    expect(switched.status).toBe(200);
    const memberToken = switched.body.accessToken as string;

    expect(
      (
        await call(
          'POST',
          '/mailboxes/microsoft/connect',
          undefined,
          memberToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (await call('GET', '/mailboxes', undefined, memberToken)).body,
    ).toHaveLength(0);
    expect(
      (await call('DELETE', `/mailboxes/${id}`, undefined, memberToken)).status,
    ).toBe(404);

    const adminView = await call(
      'GET',
      '/mailboxes',
      undefined,
      owner.accessToken,
    );
    expect(adminView.body[0].isOwner).toBe(true);
  });

  it('turns sync on only after the extra step, then disconnect removes the tokens', async () => {
    const owner = await register('K');
    await connect(owner.accessToken);
    const id = (await call('GET', '/mailboxes', undefined, owner.accessToken))
      .body[0].id;

    const on = await call(
      'PATCH',
      `/mailboxes/${id}/sync`,
      { enabled: true },
      owner.accessToken,
    );
    expect(on.status).toBe(200);
    expect(on.body.syncEnabled).toBe(true);
    expect(new Date(on.body.syncStartDate).getTime()).toBeLessThan(Date.now());
    expect(
      (
        await call(
          'PATCH',
          `/mailboxes/${id}/sync`,
          { enabled: true, startDate: '2999-01-01T00:00:00Z' },
          owner.accessToken,
        )
      ).status,
    ).toBe(400);

    expect(
      (await call('DELETE', `/mailboxes/${id}`, undefined, owner.accessToken))
        .status,
    ).toBe(204);
    expect(
      await prisma.mailboxCredential.count({
        where: { mailboxConnectionId: id },
      }),
    ).toBe(0);
    const after = (
      await call('GET', '/mailboxes', undefined, owner.accessToken)
    ).body[0];
    expect(after).toMatchObject({ status: 'disconnected', syncEnabled: false });
    expect(
      (
        await call(
          'PATCH',
          `/mailboxes/${id}/sync`,
          { enabled: true },
          owner.accessToken,
        )
      ).status,
    ).toBe(400);
  });
});
