# Deploying CampTam: Neon (database) + Render (API) + Vercel (website)

```
Browser ── https://app.YOUR_DOMAIN        (frontend, Vercel)
   └────── https://api.YOUR_DOMAIN/api    (backend, Render) ── Neon Postgres (neondb)
```

Replace `YOUR_DOMAIN` everywhere with your own domain (for example `example.com`).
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
3. In the service, **Environment**, set `CORS_ORIGINS` to `https://app.YOUR_DOMAIN` (the Blueprint has a placeholder). Do not set `PORT`.
4. After deploy, open `https://<service>.onrender.com/health` → `{"status":"ok","database":"up"}`, and `/api/docs`.

On the free plan the API sleeps after 15 idle minutes; the first request then takes up to a minute.

## 3. Vercel (website)

1. **Add New → Project**, import `KathiravanBCS/camptam`, set **Root Directory** to `frontend`. Build settings come from `vercel.json`.
2. **Environment Variables:** `VITE_API_BASE_URL` = `https://api.YOUR_DOMAIN/api` (Production). Redeploy after changing it.
3. **Settings → Git:** Production Branch = `main`.

## 4. Subdomains

| Subdomain | Points to | Where to add it |
| --- | --- | --- |
| `api.YOUR_DOMAIN` | Render service | Render → service → Settings → Custom Domains. Then at your registrar/DNS: `CNAME api → <service>.onrender.com` |
| `app.YOUR_DOMAIN` | Vercel project | Vercel → project → Settings → Domains → add `app.YOUR_DOMAIN`. Then at your registrar/DNS add what Vercel shows (usually `CNAME app → cname.vercel-dns.com`; use the value on screen) |

Notes: delete any `AAAA` record on `api` (stale ones block the certificate), make sure no CAA record blocks Let's Encrypt, then press **Verify** in Render. Certificates are free and renew themselves. DNS changes can take minutes to hours.

## 5. Check

- `https://api.YOUR_DOMAIN/health` shows `database: up`.
- `https://app.YOUR_DOMAIN` loads; refresh on a deep link works; register/sign in works.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Red CORS error in the browser | `CORS_ORIGINS` on Render must equal the website address exactly (https, no trailing slash); redeploy. |
| `database: down` | `DATABASE_URL` wrong, or not the pooled string. |
| API fails at start with a migrate error | `DIRECT_URL` missing or it is the pooled string. |
| Site calls `localhost` | `VITE_API_BASE_URL` was not set at build time; set it in Vercel and redeploy. |
