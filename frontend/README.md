# Frontend

Next.js 16 (App Router) + TypeScript, Tailwind CSS v4 + shadcn/ui, TanStack Query, React Hook Form + Zod, next-intl.

- `app/`: one route folder per portal (`login`, `admin`, `finance`, `faculty`, `students`, `parents`)
- `components/`: shared UI used by every portal (`layout/` for the sidebar and header, `brand/` for the ZeeQwat logo)
- `lib/`, `services/`, `hooks/`: API client, auth calls, route rules and shared hooks
- `proxy.ts`: route protection (sends signed-out users to `/login`, and each role to its own portal)
- `messages/en.json`: every visible UI string (next-intl)
- `styles/theme.css`: shared Padauk theme tokens, imported from `app/globals.css`
- `e2e/`: Playwright end-to-end tests

## Setup

The frontend reads the repo-root `.env` (it needs `BACKEND_URL`); there is no `frontend/.env`. See the root README, "Run locally", for creating it.

From `frontend/`:

```bash
npm install
```

## Development

Start the backend first (`runserver 8000`, see [`../backend/README.md`](../backend/README.md)), then:

```bash
npm run dev
```

Open http://localhost:3000. The browser only talks to Next.js; requests to `/api/*` are forwarded to Django, so the session cookie and CSRF token stay same-origin.

## Checks

```bash
npm test            # unit tests (Vitest)
npx tsc --noEmit    # type check
npm run lint        # ESLint
npm run build       # production build (fine alongside `npm run dev`, which uses .next/dev)
```

## End-to-end tests

Playwright drives a real browser against the running servers; the config does not start them.

First time only:

```bash
npx playwright install chromium
```

Then, with PostgreSQL, Django (`runserver 8000`, after `manage.py seed_demo`) and `npm run dev` all running:

```bash
npm run e2e
```

The tests sign in with the `seed_demo` accounts. The wrong-password test uses a new, non-existent email each run, so running the suite repeatedly never locks a real demo account. Failures leave a trace and screenshots in `test-results/`; `npx playwright show-report` opens the HTML report.
