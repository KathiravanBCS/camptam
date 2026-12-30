# CampTam

Email marketing for Tamil Nadu businesses and the Tamil diaspora: campaigns in Tamil and English,
sending with provider failover, a unified Gmail and Outlook inbox, AI classification of replies,
and NDJSON streaming of large mailboxes.

The stack and folder layout follow the Ecommerce project.

| Folder | What it is | Stack |
| --- | --- | --- |
| [`backend/`](backend/README.md) | REST API on `http://localhost:8050` (`/api`, docs at `/api/docs`) | NestJS 11 on Fastify, Prisma 7 + PostgreSQL (Neon), JWT + argon2, pino |
| [`frontend/`](frontend/README.md) | Web app on `http://localhost:3030` | React 19, Vite, Mantine 9, TanStack Query, React Router 7, Zustand, **@kvmb/react-data-grid** |

## Run it locally

```bash
# 1. API (needs Node 24.9+ and a PostgreSQL database)
cd backend
npm install
cp .env.example .env          # fill in DATABASE_URL, DIRECT_URL, JWT_SECRET
npx prisma migrate deploy
npm run start:dev

# 2. Web app (another terminal)
cd frontend
npm install
npm run dev                   # open http://localhost:3030 and create an account
```

## Deploying

Same free setup as Ecommerce: the API on Render (`render.yaml`), the database on Neon, the web app
on Vercel (`frontend/vercel.json`). Set the frontend's `VITE_API_BASE_URL` to the API address and the
backend's `CORS_ORIGINS` to the website address.

## What exists so far

- Sign-in and registration (business OWNER accounts).
- Contacts: list with server-side search, status filter, sorting and paging, plus add, edit and delete.
- Dashboard with contact counts.
- Menu entries for Campaigns, Templates, Inbox and Settings (placeholders for the next modules).
