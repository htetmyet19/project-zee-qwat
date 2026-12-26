# Backend

Django REST Framework + PostgreSQL. Not scaffolded yet.

- `config/`: Django settings
- `apps/`: one Django app per business area (see the table in the root README)
- `tests/`: unit and integration tests

Every school-owned table needs a `school_id`, and every query must filter by the current school (tenant isolation).
