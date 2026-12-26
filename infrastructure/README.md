# Infrastructure

Docker Compose and Nginx configuration. Added later. For now the only service
is the PostgreSQL database in the repo-root `docker-compose.yml`.

## Production proxy

Django uses the client IP for the login lockout (5 failed attempts per email
and IP in 15 minutes) and for the audit log. It reads `X-Forwarded-For` only
when `TRUST_X_FORWARDED_FOR=True`.

- Keep `TRUST_X_FORWARDED_FOR=False` unless Django sits behind a proxy that
  **overwrites** the header. The Next.js `/api` rewrite does not add
  `X-Forwarded-For` and passes through any value the browser sends, so trusting
  it lets anyone spoof their IP and get around the lockout.
- With Nginx in front, overwrite the header with the real client address:

  ```nginx
  proxy_set_header X-Forwarded-For $remote_addr;
  ```

  Do **not** use `$proxy_add_x_forwarded_for`: it appends to the value the
  client sent, and Django reads the first (client-controlled) entry.

## Deployment checklist

The settings are tuned for local development. Before the app is reachable by
anyone else (a demo server, staging or production), go through this list. It
documents what to change; none of it is switched on in the code yet.

1. **`DJANGO_DEBUG=False`.** With debug on, error pages show settings, SQL and
   stack traces to anyone.
2. **A real `DJANGO_SECRET_KEY`**: long, random, different from the one in any
   developer's `.env`, and kept out of git. Generate one with
   `python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"`.
3. **`DJANGO_ALLOWED_HOSTS`** lists only the real host names (e.g.
   `erp.example-school.edu.mm`), not `*`.
4. **`CSRF_TRUSTED_ORIGINS`** must contain the public `https://` origin of the
   site. It is built from `FRONTEND_URL`, so set `FRONTEND_URL` to that origin.
5. **HTTPS only.** Behind HTTPS add to `backend/config/settings.py` (ideally
   driven by environment variables):
   - `SESSION_COOKIE_SECURE = True` and `CSRF_COOKIE_SECURE = True`, so the
     session and CSRF cookies are never sent over plain HTTP;
   - `SECURE_HSTS_SECONDS` (start small, e.g. `3600`, then raise it) and
     `SECURE_SSL_REDIRECT = True`;
   - `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")`, but only
     when Nginx (or another proxy) terminates TLS and **sets** that header
     itself (`proxy_set_header X-Forwarded-Proto $scheme;`). Otherwise clients
     can fake it.
6. **Restrict the API docs.** `/api/docs/` and `/api/schema/` are public by
   default. Set `SPECTACULAR_SETTINGS["SERVE_PERMISSIONS"]` (e.g.
   `["rest_framework.permissions.IsAdminUser"]`) or don't route them in
   production.
7. **Client IP.** Follow the X-Forwarded-For rule in "Production proxy" above:
   `TRUST_X_FORWARDED_FOR=True` only behind a proxy that overwrites the header
   with `$remote_addr`.
8. **Run Django's own check** with the production environment loaded and fix
   every warning:

   ```bash
   python manage.py check --deploy
   ```
