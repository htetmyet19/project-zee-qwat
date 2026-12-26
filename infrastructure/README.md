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
