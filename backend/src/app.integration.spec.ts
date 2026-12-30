/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call -- test helper parses JSON replies */
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';

/**
 * End-to-end checks against a real PostgreSQL that has prisma/migrations applied.
 * Skipped unless TEST_DATABASE_URL is set, e.g.
 *   TEST_DATABASE_URL=postgresql://user@localhost/camptam_test npm test
 */
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

interface Auth {
  accessToken: string;
  user: { id: number; uniqueCode: string; email: string };
  organization: { id: number; uniqueCode: string; role: string };
}

suite('foundation (database + auth + users + contacts)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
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
      body: res.body ? (JSON.parse(res.body) as Record<string, any>) : {},
    };
  };

  const register = async (n: string): Promise<Auth> => {
    const res = await call('POST', '/auth/register', {
      firstName: `User${n}`,
      email: `User${n}.${run}@Example.com`,
      password: 'correct horse battery',
      organizationName: `Org ${n} ${run}`,
    });
    expect(res.status).toBe(201);

    return res.body as Auth;
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.THROTTLE_DISABLED = 'true';
    process.env.JWT_SECRET = 'x'.repeat(40);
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
  });

  afterAll(async () => {
    await app?.close();
  });

  it('registers a user, organization, owner membership and Free subscription with generated codes', async () => {
    const a = await register('A');

    expect(a.user.uniqueCode).toMatch(/^USER\d{4,}$/);
    expect(a.organization.uniqueCode).toMatch(/^ORG\d{4,}$/);
    expect(a.organization.role).toBe('owner');
    expect(a.user.email).toBe(`usera.${run}@example.com`);

    const sub = await prisma.organizationSubscription.findFirst({
      where: { organizationId: a.organization.id },
    });
    expect(sub?.uniqueCode).toMatch(/^SUBS\d{4,}$/);

    // audit columns are filled by the database from the acting user
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: a.organization.id },
    });
    expect(Number(org.createdBy)).toBe(a.user.id);
  });

  it('rejects a duplicate email in any letter case with 409', async () => {
    await register('B');
    const res = await call('POST', '/auth/register', {
      firstName: 'Dup',
      email: `userb.${run}@example.com`,
      password: 'correct horse battery',
      organizationName: 'Dup Org',
    });
    expect(res.status).toBe(409);
  });

  it('does not create gaps or half-created accounts when registration fails', async () => {
    const before = await prisma.systemCodeSequence.findFirstOrThrow({
      where: { entityName: 'organizations' },
    });
    await call('POST', '/auth/register', {
      firstName: 'Dup',
      email: `userb.${run}@example.com`,
      password: 'correct horse battery',
      organizationName: 'Dup Org 2',
    });
    const after = await prisma.systemCodeSequence.findFirstOrThrow({
      where: { entityName: 'organizations' },
    });
    expect(after.currentNumber).toBe(before.currentNumber);
  });

  it('hands out distinct, sequential codes to concurrent registrations', async () => {
    const results = await Promise.all(
      ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'].map(register),
    );
    const codes = results.map((r) => r.user.uniqueCode);
    expect(new Set(codes).size).toBe(6);
    const numbers = codes.map((c) => Number(c.slice(4))).sort((x, y) => x - y);
    expect(numbers[5] - numbers[0]).toBe(5);
  });

  it('logs in, rejects wrong credentials and returns me', async () => {
    const a = await register('D');
    const email = `userd.${run}@example.com`;

    expect(
      (await call('POST', '/auth/login', { email, password: 'wrong password' }))
        .status,
    ).toBe(401);
    expect(
      (
        await call('POST', '/auth/login', {
          email: 'nobody@example.com',
          password: 'whatever1',
        })
      ).status,
    ).toBe(401);

    const login = await call('POST', '/auth/login', {
      email: email.toUpperCase(),
      password: 'correct horse battery',
    });
    expect(login.status).toBe(200);

    const me = await call('GET', '/auth/me', undefined, login.body.accessToken);
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(a.user.id);
    expect(me.body.organizations).toHaveLength(1);
    expect((await call('GET', '/auth/me')).status).toBe(401);

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: a.user.id },
    });
    expect(user.lastLoginAt).not.toBeNull();
  });

  it('revokes old tokens after a password change', async () => {
    const a = await register('E');
    const changed = await call(
      'POST',
      '/auth/change-password',
      {
        currentPassword: 'correct horse battery',
        newPassword: 'another long password',
      },
      a.accessToken,
    );
    expect(changed.status).toBe(200);
    // the old token was issued before the change
    expect(
      (await call('GET', '/auth/me', undefined, a.accessToken)).status,
    ).toBe(401);
    expect(
      (await call('GET', '/auth/me', undefined, changed.body.accessToken))
        .status,
    ).toBe(200);
  });

  it('manages contacts per organization with tags, soft delete and tenant isolation', async () => {
    const a = await register('F');
    const b = await register('G');

    const created = await call(
      'POST',
      '/contacts',
      {
        email: 'Kavya@Example.com',
        firstName: 'Kavya',
        tags: ['wholesale', 'Wholesale', 'diwali'],
        customFields: { city: 'Madurai' },
      },
      a.accessToken,
    );
    expect(created.status).toBe(201);
    expect(created.body.uniqueCode).toMatch(/^CONT\d{4,}$/);
    expect(created.body.tags).toEqual(['diwali', 'wholesale']);
    expect(created.body.email).toBe('kavya@example.com');

    expect(
      (
        await call(
          'POST',
          '/contacts',
          { email: 'kavya@example.com' },
          a.accessToken,
        )
      ).status,
    ).toBe(409);
    // the same address is fine in another organization
    expect(
      (
        await call(
          'POST',
          '/contacts',
          { email: 'kavya@example.com' },
          b.accessToken,
        )
      ).status,
    ).toBe(201);

    // tenant isolation: b cannot read, change or delete a's contact
    const id = created.body.id as number;
    expect(
      (await call('GET', `/contacts/${id}`, undefined, b.accessToken)).status,
    ).toBe(404);
    expect(
      (
        await call(
          'PATCH',
          `/contacts/${id}`,
          { firstName: 'X' },
          b.accessToken,
        )
      ).status,
    ).toBe(404);
    expect(
      (await call('DELETE', `/contacts/${id}`, undefined, b.accessToken))
        .status,
    ).toBe(404);

    const updated = await call(
      'PATCH',
      `/contacts/${id}`,
      { firstName: 'Kavitha', tags: ['diwali'] },
      a.accessToken,
    );
    expect(updated.status).toBe(200);
    expect(updated.body.tags).toEqual(['diwali']);
    expect(updated.body.updatedAt).not.toBeNull();

    const list = await call(
      'GET',
      '/contacts?q=kavi',
      undefined,
      a.accessToken,
    );
    expect(list.body.total).toBe(1);

    expect(
      (await call('DELETE', `/contacts/${id}`, undefined, a.accessToken))
        .status,
    ).toBe(204);
    expect(
      (await call('GET', `/contacts/${id}`, undefined, a.accessToken)).status,
    ).toBe(404);
    // soft deleted: the row remains, with who and when
    const row = await prisma.contact.findUniqueOrThrow({ where: { id } });
    expect(row.isDeleted).toBe(true);
    expect(Number(row.deletedBy)).toBe(a.user.id);
    expect(row.deletedDate).not.toBeNull();
    // and the address can be added again
    expect(
      (
        await call(
          'POST',
          '/contacts',
          { email: 'kavya@example.com' },
          a.accessToken,
        )
      ).status,
    ).toBe(201);
  });

  it('manages members: role limits, last-owner protection, soft removal', async () => {
    const owner = await register('H');
    const other = await register('I');

    const added = await call(
      'POST',
      '/organizations/current/members',
      { email: other.user.email, role: 'member' },
      owner.accessToken,
    );
    expect(added.status).toBe(201);
    expect(added.body.uniqueCode).toMatch(/^MEM\d{4,}$/);
    expect(
      (
        await call(
          'POST',
          '/organizations/current/members',
          { email: other.user.email },
          owner.accessToken,
        )
      ).status,
    ).toBe(409);

    // switch into the first organization as the new member: cannot administer
    const asMember = await call(
      'POST',
      '/auth/switch-organization',
      { organizationId: owner.organization.id },
      other.accessToken,
    );
    expect(asMember.status).toBe(200);
    expect(asMember.body.organization.role).toBe('member');
    expect(
      (
        await call(
          'PATCH',
          '/organizations/current',
          { name: 'Hacked' },
          asMember.body.accessToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await call(
          'POST',
          '/contacts',
          { email: 'x@example.com' },
          asMember.body.accessToken,
        )
      ).status,
    ).toBe(403);
    expect(
      (await call('GET', '/contacts', undefined, asMember.body.accessToken))
        .status,
    ).toBe(200);

    const members = await call(
      'GET',
      '/organizations/current/members',
      undefined,
      owner.accessToken,
    );
    const ownerMember = members.body.find((m: any) => m.role === 'owner');
    expect(
      (
        await call(
          'DELETE',
          `/organizations/current/members/${ownerMember.id}`,
          undefined,
          owner.accessToken,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call(
          'PATCH',
          `/organizations/current/members/${ownerMember.id}`,
          { role: 'member' },
          owner.accessToken,
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await call(
          'DELETE',
          `/organizations/current/members/${added.body.id}`,
          undefined,
          owner.accessToken,
        )
      ).status,
    ).toBe(204);
    // removed member's token no longer works
    expect(
      (await call('GET', '/contacts', undefined, asMember.body.accessToken))
        .status,
    ).toBe(401);
  });

  it('manages templates with versions, role limits and tenant isolation', async () => {
    const a = await register('T1');
    const b = await register('T2');

    const created = await call(
      'POST',
      '/templates',
      {
        templateName: 'Diwali offer',
        subject: 'Happy Diwali',
        htmlContent: '<p>Hello</p>',
      },
      a.accessToken,
    );
    expect(created.status).toBe(201);
    expect(created.body.uniqueCode).toMatch(/^TEMP\d+$/);
    expect(created.body.versionCount).toBe(1);
    const id = created.body.id as number;

    const edited = await call(
      'PATCH',
      `/templates/${id}`,
      { htmlContent: '<p>Hello again</p>', status: 'active' },
      a.accessToken,
    );
    expect(edited.status).toBe(200);
    expect(edited.body.versionCount).toBe(2);
    expect(edited.body.status).toBe('active');

    const renamed = await call(
      'PATCH',
      `/templates/${id}`,
      { templateName: 'Diwali sale' },
      a.accessToken,
    );
    expect(renamed.body.versionCount).toBe(2);

    const list = await call(
      'GET',
      '/templates?q=diwali',
      undefined,
      a.accessToken,
    );
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].htmlContent).toBeUndefined();

    expect(
      (await call('GET', `/templates/${id}`, undefined, b.accessToken)).status,
    ).toBe(404);
    expect(
      (await call('DELETE', `/templates/${id}`, undefined, b.accessToken))
        .status,
    ).toBe(404);
    expect(
      (await call('DELETE', `/templates/${id}`, undefined, a.accessToken))
        .status,
    ).toBe(204);
    expect(
      (await call('GET', `/templates/${id}`, undefined, a.accessToken)).status,
    ).toBe(404);
  });

  it('updates the profile and reads the code sequences', async () => {
    const a = await register('J');
    const res = await call(
      'PATCH',
      '/users/me',
      { firstName: 'Jaya', lastName: 'K' },
      a.accessToken,
    );
    expect(res.status).toBe(200);
    expect(res.body.firstName).toBe('Jaya');
    expect(
      await prisma.$queryRaw`SELECT generate_unique_code('does_not_exist')`.catch(
        (e: Error) => e.message,
      ),
    ).toContain('No active code sequence');
  });
});
