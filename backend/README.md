# CampTam backend

REST API for CampTam. Every route is under `/api` except `GET /health`. Live API reference:
`http://localhost:8050/api/docs`.

## Stack

| Need | Library |
| --- | --- |
| Framework | NestJS 11 on **Fastify** |
| Database | Prisma 7 with the PostgreSQL adapter (`@prisma/adapter-pg`), Neon in production |
| Validation | `class-validator` + `class-transformer` (global `ValidationPipe`, whitelist) |
| Auth | JWT (`@nestjs/jwt`), argon2 password hashes, rate-limited sign-in (`@nestjs/throttler`) |
| API docs | `@nestjs/swagger` |
| Logging | `nestjs-pino` (the `Authorization` header is redacted) |
| Tests | Jest (needs **Node 24.9+**: some dependencies are ES-module only) |

## Commands

| Command | What it does |
| --- | --- |
| `npm run start:dev` | Dev server with auto-restart |
| `npm run build` | Compile to `dist/` |
| `npm run lint` | ESLint (with `--fix`) |
| `npm test` | Unit tests |
| `npx prisma migrate deploy` | Apply migrations (uses `DIRECT_URL` when set) |
| `npx prisma migrate dev --name <change>` | Create a new migration after editing `prisma/schema.prisma` |

## Environment (`.env`)

| Variable | Required | Meaning |
| --- | --- | --- |
| `CORS_ORIGINS` | yes | Comma-separated website origins, for example `http://localhost:3030` |
| `JWT_SECRET` | yes | At least 32 random characters (the API refuses to start otherwise) |
| `JWT_EXPIRES_IN_SECONDS` | no | Token life, default `86400` |
| `DATABASE_URL` | yes | Pooled PostgreSQL string; `sslmode` must be `require` or stricter in production |
| `DIRECT_URL` | for migrations | Direct (non-pooled) string |
| `PORT` | no | Default `8050` |

## Folder structure

```
src/
  main.ts               Startup: CORS, validation, Swagger
  app.module.ts         Lists every module
  config/               Reads and validates environment variables
  prisma/               PrismaService and the pg adapter
  common/               Shared building blocks, no business logic
    constants/            user roles
    decorators/           @CurrentUser, @Roles, @EntityIdParam, @ApiErrorResponse
    dto/                  PaginationQueryDto, SearchPaginationQueryDto, ErrorResponseDto
    guards/               JwtAuthGuard, RolesGuard
    utils/                entity-id, prisma-errors (withConflictMapping), transforms
  modules/              One folder per feature
    auth/                 register, login, me
    contacts/             contacts of the signed-in business
prisma/
  schema.prisma         The data model
  migrations/           SQL migrations (applied in order)
```

A module folder holds `<name>.module.ts`, `<name>.controller.ts`, `<name>.service.ts`, a `dto/`
folder and its specs. Lists take `page`, `pageSize`, `q`, `sort` and `order` and answer
`{ items, total, page, pageSize }`, which is what the frontend data grid sends and reads.

## Next modules

campaigns, templates, providers (SMTP and API senders with failover), mailboxes (Gmail and Outlook
OAuth), inbox (NDJSON streaming), classifier (AI labels for replies).
