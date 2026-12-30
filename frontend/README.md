# CampTam frontend

The CampTam web app. It talks to the API in `../backend`.

## Stack

| Need | Library |
| --- | --- |
| UI framework | React 19 + TypeScript (strict) |
| Build tool | Vite (dev server on port 3030, `strictPort`) |
| UI components | Mantine 9 (theme in `src/app/theme`) |
| Routing | React Router 7 (lazy routes in `src/app/router.tsx`) |
| Server data | TanStack Query |
| **Tables and data grids** | **`@kvmb/react-data-grid` only** ([docs and demos](https://kvmb-data-table.kathiravanvittobha.com/)) |
| Forms | `@mantine/form` |
| Local state | Zustand (the sign-in token) |
| Icons | `@tabler/icons-react` |
| Dates | dayjs |

### Tables: one library

Every table and data grid uses `@kvmb/react-data-grid` through `src/components/data-grid/AppDataGrid.tsx`,
which sets the defaults all lists share. Do not add another table library (no Mantine Table lists,
no other grid packages). For a server-side list, copy `features/contacts/pages/ContactsPage.tsx`:
it passes `manualPagination`, `manualSorting`, `manualFiltering` and `rowCount`, keeps paging,
sorting, search and filters in the URL, and lets the backend do the work.

## Run it

```bash
npm install
npm run dev          # http://localhost:3030
```

`VITE_API_BASE_URL` (in `src/config/environments/.env.development`) points at the API, by default
`http://localhost:8050/api`. Only `VITE_` variables reach the browser, so never put secrets there.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check (`tsc -b`) then production build into `dist/` |
| `npm run lint` | ESLint |
| `npm test` | Unit tests for pure helpers (Node 24 runs the `.ts` files directly) |

## Folder structure

```
src/
  app/                  Providers, router, query client, theme, global CSS
  components/           Reusable UI used by many features
    data-grid/            AppDataGrid (the one table component)
    layouts/              app/ (sidebar frame), auth/ (sign-in frame)
  features/             One folder per business area
    auth/                 sign-in, registration, RequireAuth
    contacts/             contacts list and form
    dashboard/            the home screen
    coming-soon/          placeholders for campaigns, templates, inbox, settings
  shared/               Code with no UI
    api/                  api-client (the only fetch), api-endpoints, api (services), authStore
    lib/                  pure helpers (formatDate, parseRouteId)
tests/                  Node test runner files (*.test.mjs)
```

A feature folder holds `api/` (one hook per file plus `queryKeys.ts`), `components/`, `pages/` and
`types.ts`. Only `shared/api` knows endpoints and the client; components call hooks, hooks call
`api.<area>.<action>()`, and mutation hooks show the toasts.
