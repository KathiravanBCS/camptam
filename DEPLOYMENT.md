# Deploying CampTam: Neon (database) + Render (API) + Vercel (website)

```
Browser ── https://camptam.kathiravanvittobha.com        (frontend, Vercel)
   └────── https://camptam-api.kathiravanvittobha.com/api    (backend, Render) ── Neon Postgres (neondb)
```

What is already in the repository: `render.yaml` (API Blueprint, migrations run at every start),
`frontend/vercel.json` (build, page rewrite, security headers), `/health` check, and `.env.example` files.
What only you can do is below.

## 1. Neon database

1. Create a Neon project (region closest to Render, Singapore by default in `render.yaml`). The default database is `neondb`.
2. Click **Connect** and copy two strings (never paste them in chat or git):
   - **Pooled** (host contains `-pooler`) → `DATABASE_URL`
   - **Direct** (no `-pooler`) → `DIRECT_URL`
   Both must end with `?sslmode=require`.

Tables are created automatically: every start of the API runs `prisma migrate deploy` with `DIRECT_URL`.

## 2. Render (API)

1. Render dashboard → **New → Blueprint**, connect `KathiravanBCS/camptam`, pick the branch to deploy. Render reads `render.yaml`.
2. Fill the prompted values:
   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon pooled string |
   | `DIRECT_URL` | Neon direct string |
   | `JWT_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `CREDENTIALS_ENCRYPTION_KEY` | the same command, a different value. Keep it: it encrypts the Brevo API keys and signs unsubscribe links |
3. In the service, **Environment**, set `CORS_ORIGINS` to `https://camptam.kathiravanvittobha.com` (the Blueprint has a placeholder). Do not set `PORT`.
4. After deploy, open `https://<service>.onrender.com/health` → `{"status":"ok","database":"up"}`, and `/api/docs`.

On the free plan the API sleeps after 15 idle minutes; the first request then takes up to a minute. A sleeping API also pauses campaign sending (it runs inside the API) and Brevo delivery events wait until it wakes, so use a paid plan for real campaigns.

## 3. Vercel (website)

1. **Add New → Project**, import `KathiravanBCS/camptam`, set **Root Directory** to `frontend`. Build settings come from `vercel.json`.
2. **Environment Variables:** `VITE_API_BASE_URL` = `https://camptam-api.kathiravanvittobha.com/api` (Production). The value must end with `/api` (the API serves everything under `/api`). Redeploy after changing it.
3. **Settings → Git:** Production Branch = `main`.

## 4. Subdomains

| Subdomain | Points to | Where to add it |
| --- | --- | --- |
| `camptam-api.kathiravanvittobha.com` | Render service | Render → service → Settings → Custom Domains. Then at your registrar/DNS: `CNAME camptam-api → <service>.onrender.com` |
| `camptam.kathiravanvittobha.com` | Vercel project | Vercel → project → Settings → Domains → add `camptam.kathiravanvittobha.com`. Then at your registrar/DNS add what Vercel shows (usually `CNAME camptam → cname.vercel-dns.com`; use the value on screen) |

Notes: delete any `AAAA` record on `api` (stale ones block the certificate), make sure no CAA record blocks Let's Encrypt, then press **Verify** in Render. Certificates are free and renew themselves. DNS changes can take minutes to hours.

## 5. Check

- `https://camptam-api.kathiravanvittobha.com/health` shows `database: up`.
- `https://camptam.kathiravanvittobha.com` loads; refresh on a deep link works; register/sign in works.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Red CORS error in the browser | `CORS_ORIGINS` on Render must equal the website address exactly (https, no trailing slash); redeploy. |
| `database: down` | `DATABASE_URL` wrong, or not the pooled string. |
| API fails at start with a migrate error | `DIRECT_URL` missing or it is the pooled string. |
| Site calls `localhost` | `VITE_API_BASE_URL` was not set at build time; set it in Vercel and redeploy. |
