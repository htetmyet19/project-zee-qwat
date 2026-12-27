# Admin Slice 1 (Foundation + User Management) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the shared ZeeQwat foundation: login, roles, school isolation, Padauk-themed layout. On top of it, build the Admin User Management screens, delivered as two pull requests from `dev/admin`.

**Architecture:**
- A Django REST backend (`backend/`) and a Next.js frontend (`frontend/`).
- The browser only talks to Next.js, which forwards `/api/*` to Django, so Django session cookies and CSRF work same-origin.
- School isolation lives in one queryset mixin. Every user change goes through service functions that write the audit log.

**Tech Stack:**
- Backend: Python 3.14 (fallback 3.13), Django 5.2 LTS, Django REST Framework, drf-spectacular, django-environ, PostgreSQL 17 in Docker Compose. Tests: pytest + pytest-django + freezegun.
- Frontend: Next.js (latest, App Router) + TypeScript, Tailwind v4, shadcn/ui, TanStack Query, React Hook Form + Zod, next-intl, Lucide. Tests: Vitest and Playwright.

**Spec:** `docs/superpowers/specs/2026-12-26-admin-foundation-design.md`

## Global Constraints

**Git**
- Part 1 (Tasks 1–9) is committed on `dev/admin` and becomes PR 1.
- Part 2 (Tasks 10–17) is committed on branch `admin/user-management`, created from `dev/admin` after PR 1 is opened. It is merged back into `dev/admin` only after PR 1 is merged, then becomes PR 2. This stops PR 1 growing while Part 2 is built.
- Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Backend**
- Django 5.2 LTS + DRF. Python 3.14 if every dependency installs and imports; otherwise 3.13. Record the version in `backend/README.md`.
- PostgreSQL runs only in Docker Compose. Django runs in `backend/.venv`. All config comes from the single repo-root `.env` (template: `.env.example`).
- Backend apps live in `backend/apps/`: `schools`, `accounts`, `audit`. Tests live in `backend/tests/`.
- `AUTH_USER_MODEL = "accounts.User"` exists from the very first migration. Login is by email, stored lower-cased and trimmed, and unique.
- Roles, exactly: `super_admin`, `school_admin`, `finance`, `faculty`, `student`, `parent`. Only `super_admin` has no school.
- Portal paths: `school_admin` → `/admin`, `finance` → `/finance`, `faculty` → `/faculty`, `student` → `/students`, `parent` → `/parents`, `super_admin` → Django admin at `http://localhost:8000/django-admin/`.
- Authentication: Django sessions + CSRF only. No JWT and no tokens in browser storage.
- School-admin endpoints only return rows from `request.user.school`. Another school's object returns **404**.
- User changes are made only through `apps/accounts/services.py`, and each writes an `AuditLog`. Audit `changes` never contain `password` or `last_login`.
- Activation links are valid for 72 hours (`PASSWORD_RESET_TIMEOUT = 259200`) and work once.
- Login lockout: 5 failed attempts within 15 minutes for the same email + IP returns 429.
- API error shape for business rules: HTTP 400 `{"detail": "<message>"}`.

**Frontend**
- Colours come only from the CSS variables in `frontend/styles/theme.css`; no raw hex values in components.
- Sizes: sidebar 256 px, header 64 px, buttons 40 px tall with 8 px radius, cards 12 px radius with 24 px padding, body text 14 px.
- Fonts: Inter + Noto Sans Myanmar.
- All visible UI text comes from `frontend/messages/en.json` through next-intl. Burmese is added later as `messages/my.json`.

## Review Focus

1. **Email typed with different case or spaces** (`"  Admin@Demo.TEST "`): login, create and duplicate checks must treat it as the same address. Tests: Task 1 `test_create_user_normalizes_email`, Task 4 `test_login_email_is_case_insensitive`, Task 11 `test_create_rejects_duplicate_email_any_case`.
2. **Guessing another school's user ID on *every* detail route** (view, edit, activate, deactivate, reset, login history) must return 404 and leave the user unchanged. Test: Task 12 `test_other_school_user_is_404_on_every_route`.
3. **A deactivated user who is still logged in** must lose access on their very next request. Test: Task 12 `test_deactivated_user_session_stops_working`.
4. **Old activation links**: reusing one after the password is set, or using one after a reset or deactivation, must fail. Tests: Task 10 `test_activation_link_works_only_once`, `test_activation_link_rejected_for_deactivated_user`; Task 11 `test_reset_password_invalidates_old_link`.
5. **POST through the Next.js proxy**: the trailing slash and the CSRF header must reach Django intact, or login breaks only in the browser. Checks: Task 6 Step 7 (curl through port 3000) and the Task 9 e2e login tests.

---

# Part 1: Foundation (PR 1, branch `dev/admin`)

### Task 1: Backend skeleton, database, School and User models

**Files:**
- Create: `docker-compose.yml`
- Modify: `.env.example`
- Create: `backend/requirements.txt`, `backend/requirements-dev.txt`, `backend/pytest.ini`, `backend/manage.py`
- Create: `backend/config/__init__.py`, `settings.py`, `urls.py`, `wsgi.py`, `asgi.py`
- Create: `backend/apps/__init__.py`
- Create: `backend/apps/schools/{__init__,apps,models,admin}.py`
- Create: `backend/apps/accounts/{__init__,apps,models,managers,admin}.py`
- Test: `backend/tests/conftest.py`, `backend/tests/test_models.py`

**Interfaces:**
- Produces:
  - `apps.schools.models.School(name: CharField(200), code: SlugField unique, is_active: bool = True, created_at)`.
  - `apps.accounts.models.Role(TextChoices)` with the six roles. Labels: "Super admin", "School admin", "Finance", "Faculty", "Student", "Parent".
  - `apps.accounts.models.User(AbstractBaseUser, PermissionsMixin)` with:
    - `email` (unique), `full_name` (150), `phone` (30, blank), `role` (20), `school` (FK School, null, PROTECT, `related_name="users"`)
    - `preferred_language` (`"en"`/`"my"`, default `"en"`), `is_active` (default True), `is_staff` (default False), `date_joined`
    - `USERNAME_FIELD = "email"`, `REQUIRED_FIELDS = ["full_name"]`
  - `UserManager.create_user(email, full_name, password=None, **extra) -> User`. When `password` is None it sets an unusable password.
  - `UserManager.create_superuser(email, full_name, password, **extra) -> User`. Sets role `super_admin`, `school=None`, `is_staff`, `is_superuser` and `is_active`.
  - Fixtures in `conftest.py` (later tasks use these exact names):
    - `school`: "Demo School", code `demo`
    - `other_school`: "Other School", code `other`
    - `make_user(email, role=Role.FACULTY, school=<school>, password="Str0ng-pass-123", is_active=True, full_name="Test User")`. Passing `password=None` creates a user with an unusable password (a pending user).
    - `school_admin`: `admin@demo.test`
    - `admin_client`: an `APIClient` logged in as `school_admin`
    - `api_client`: an anonymous `APIClient`

- [ ] **Step 1: Database.** Write `docker-compose.yml`:
  - one service `db`, image `postgres:17-alpine`
  - env from `.env`: `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`
  - ports `"${POSTGRES_PORT:-5433}:5432"` (5433 avoids the locally installed PostgreSQL 18)
  - named volume `pgdata`

  In `.env.example`:
  - set `POSTGRES_PORT=5433`
  - replace `NEXT_PUBLIC_API_URL` with `FRONTEND_URL=http://localhost:3000`, `BACKEND_URL=http://localhost:8000`, `TRUST_X_FORWARDED_FOR=True`, `NEXT_PUBLIC_DJANGO_ADMIN_URL=http://localhost:8000/django-admin/`

  Copy it to `.env`, then run `docker compose up -d db && docker compose exec db pg_isready`.
  Expected: `accepting connections`.

- [ ] **Step 2: Python environment.**
  - `requirements.txt`: `Django>=5.2.8,<6.0`, `djangorestframework>=3.16`, `drf-spectacular>=0.28`, `django-environ>=0.12`, `psycopg[binary]>=3.2`
  - `requirements-dev.txt`: `-r requirements.txt`, `pytest>=8`, `pytest-django>=4.9`, `freezegun>=1.5`

  Run from `backend/`: `py -3.14 -m venv .venv && .venv/Scripts/python -m pip install -r requirements-dev.txt && .venv/Scripts/python -c "import django, rest_framework, psycopg, drf_spectacular; print(django.get_version())"`.
  Expected: prints `5.2.x`. If install or import fails, delete `.venv` and repeat with `py -3.13` (install Python 3.13 if `py -0` doesn't list it).

- [ ] **Step 3: Django config.** Create `manage.py` and `config/*` (`DJANGO_SETTINGS_MODULE=config.settings`). Settings read `BASE_DIR.parent / ".env"` with django-environ and pin these values:
  - `INSTALLED_APPS`: the Django defaults, then `rest_framework`, `drf_spectacular`, `apps.schools`, `apps.accounts`
  - `AUTH_USER_MODEL = "accounts.User"`
  - `DATABASES` from the `POSTGRES_*` variables
  - `LANGUAGE_CODE="en"`, `LANGUAGES=[("en","English"),("my","Burmese")]`, `TIME_ZONE="Asia/Yangon"`, `USE_TZ=True`
  - `REST_FRAMEWORK`:
    - authentication: `SessionAuthentication` only
    - default permission: `IsAuthenticated`
    - schema: `drf_spectacular.openapi.AutoSchema`
    - pagination: `PageNumberPagination` with `PAGE_SIZE=20`
  - `CSRF_TRUSTED_ORIGINS=[FRONTEND_URL]`, `CSRF_COOKIE_HTTPONLY=False`, `SESSION_COOKIE_SAMESITE="Lax"`
  - `EMAIL_BACKEND="django.core.mail.backends.console.EmailBackend"`, `DEFAULT_FROM_EMAIL="ZeeQwat <no-reply@zeeqwat.test>"`
  - `PASSWORD_RESET_TIMEOUT=259200`
  - `FRONTEND_URL`, `TRUST_X_FORWARDED_FOR` from env
  - `SPECTACULAR_SETTINGS={"TITLE": "ZeeQwat API", "VERSION": "0.1.0"}`

  `urls.py`: `django-admin/` → admin site, `api/schema/` → `SpectacularAPIView`, `api/docs/` → `SpectacularSwaggerView`.
  `pytest.ini`: `DJANGO_SETTINGS_MODULE = config.settings`, `testpaths = tests`.
  Create the app packages with empty `models.py`.

- [ ] **Step 4: Write the failing tests** in `tests/test_models.py`:

```python
def test_database_is_postgresql(db):
    from django.db import connection
    assert connection.vendor == "postgresql"

def test_create_user_normalizes_email(school):
    u = User.objects.create_user("  Teacher@Demo.TEST ", "T", role=Role.FACULTY, school=school)
    assert u.email == "teacher@demo.test"

def test_new_user_without_password_has_unusable_password(school):
    u = User.objects.create_user("p@demo.test", "P", role=Role.STUDENT, school=school)
    assert not u.has_usable_password()

def test_email_unique_regardless_of_case(make_user):
    make_user(email="teacher@demo.test")
    with pytest.raises(IntegrityError):
        make_user(email="TEACHER@demo.test")

def test_school_role_requires_school(db):
    with pytest.raises(IntegrityError):
        User.objects.create_user("x@demo.test", "X", role=Role.FACULTY, school=None)

def test_super_admin_must_not_have_school(school):
    with pytest.raises(IntegrityError):
        User.objects.create_user("s@zeeqwat.test", "S", role=Role.SUPER_ADMIN, school=school)

def test_create_superuser_is_super_admin(db):
    u = User.objects.create_superuser("super@zeeqwat.test", "Super", "Str0ng-pass-123")
    assert (u.role, u.school, u.is_staff, u.is_superuser, u.is_active) == (Role.SUPER_ADMIN, None, True, True, True)

def test_django_admin_user_add_page_loads(client, db):
    su = User.objects.create_superuser("super@zeeqwat.test", "Super", "Str0ng-pass-123")
    client.force_login(su)
    assert client.get("/django-admin/accounts/user/add/").status_code == 200
    assert client.get("/django-admin/schools/school/add/").status_code == 200

def test_api_schema_available(admin_client):
    assert admin_client.get("/api/schema/").status_code == 200
```

- [ ] **Step 5: Run the tests to verify they fail.** Run `docker compose up -d db`, then from `backend/` run `.venv/Scripts/python -m pytest tests/test_models.py -v`.
  Expected: collection errors (`School`/`User` not defined).

- [ ] **Step 6: Implement the models, manager and Django admin.**
  - **Email normalisation:** `User.save()` normalises `email` (strip, lower), and so does the manager.
  - **Constraints** (Django 5.2 uses `condition=`):
    - `UniqueConstraint(Lower("email"), name="user_email_ci_unique")`
    - `CheckConstraint(condition=Q(role="super_admin", school__isnull=True) | (~Q(role="super_admin") & Q(school__isnull=False)), name="user_school_matches_role")`
  - **Django admin:**
    - `UserAdmin` subclasses `django.contrib.auth.admin.UserAdmin`, adapted to email login (no `username`)
    - its add form has email, full_name, role, school, password1, password2
    - `SchoolAdmin` uses `list_display = ("name", "code", "is_active")`
  - Run `.venv/Scripts/python manage.py makemigrations schools accounts`.

- [ ] **Step 7: Run the tests to verify they pass.** Run `.venv/Scripts/python -m pytest -v`, then `.venv/Scripts/python manage.py migrate`.
  Expected: 9 passed; the migration applies cleanly.

- [ ] **Step 8: Commit.**

```bash
git add docker-compose.yml .env.example backend/
git commit -m "backend: Django project, Postgres in Docker, School and custom User models"
```
Make sure `.env` and `backend/.venv` aren't staged; `.gitignore` already covers them.

---

### Task 2: Audit log

**Files:**
- Create: `backend/apps/audit/{__init__,apps,models,services,request,admin}.py` and the migration
- Modify: `backend/config/settings.py` (add `apps.audit` to `INSTALLED_APPS`)
- Test: `backend/tests/test_audit.py`

**Interfaces:**
- Produces:
  - `AuditAction(TextChoices)` with values:
    - `USER_CREATED="user.created"`
    - `USER_UPDATED="user.updated"`
    - `USER_ROLE_CHANGED="user.role_changed"`
    - `USER_ACTIVATED="user.activated"`
    - `USER_DEACTIVATED="user.deactivated"`
    - `USER_PASSWORD_RESET="user.password_reset"`
    - `ACCOUNT_SET_UP="user.account_set_up"`
  - `AuditLog` fields:
    - `school` (FK School, null, PROTECT, `related_name="audit_logs"`)
    - `actor` (FK User, null, SET_NULL, `related_name="+"`)
    - `action` (50), `target_type` (50), `target_id` (64)
    - `changes` (JSON, default dict), `ip_address` (GenericIP, null)
    - `created_at` (auto_now_add, indexed); `Meta.ordering = ["-created_at"]`
  - `record_audit(*, school, actor, action: str, target: Model, changes: dict | None = None, ip: str | None = None) -> AuditLog`. `target_type = target._meta.model_name` and `target_id = str(target.pk)`. Keys in `SENSITIVE_FIELDS = {"password", "last_login"}` are dropped.
  - `diff_fields(before: dict, after: dict) -> dict[str, list]` returns `{field: [old, new]}` for changed keys only.
  - `get_client_ip(request) -> str | None`: the first `X-Forwarded-For` entry when `settings.TRUST_X_FORWARDED_FOR` is True **and** the header is present, else `REMOTE_ADDR`.
  - `get_user_agent(request) -> str`: `HTTP_USER_AGENT` truncated to 300 characters.

- [ ] **Step 1: Write the failing tests.**

```python
def test_record_audit_stores_target_and_changes(school, school_admin, make_user):
    target = make_user(email="t@demo.test")
    log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                       target=target, changes={"full_name": ["A", "B"]}, ip="10.0.0.1")
    assert (log.target_type, log.target_id, log.changes, log.ip_address) == ("user", str(target.pk), {"full_name": ["A", "B"]}, "10.0.0.1")

def test_record_audit_strips_sensitive_fields(school, school_admin):
    log = record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED,
                       target=school_admin, changes={"password": ["x", "y"], "last_login": [1, 2], "phone": ["1", "2"]})
    assert log.changes == {"phone": ["1", "2"]}

def test_diff_fields_returns_only_changed():
    assert diff_fields({"a": 1, "b": 2}, {"a": 1, "b": 3}) == {"b": [2, 3]}

def test_get_client_ip_trusts_forwarded_for_only_when_enabled(rf, settings):
    req = rf.get("/", HTTP_X_FORWARDED_FOR="203.0.113.5, 10.0.0.1", REMOTE_ADDR="127.0.0.1")
    settings.TRUST_X_FORWARDED_FOR = True
    assert get_client_ip(req) == "203.0.113.5"
    settings.TRUST_X_FORWARDED_FOR = False
    assert get_client_ip(req) == "127.0.0.1"
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_audit.py -v`. Expected: ImportError.
- [ ] **Step 3: Implement** the audit app as specified in Interfaces. Register `AuditLog` read-only in the Django admin. Run `makemigrations audit`.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git add backend/ && git commit -m "backend: audit log model and record_audit service"`

---

### Task 3: School isolation and role permissions

**Files:**
- Create: `backend/apps/schools/tenancy.py`, `backend/apps/accounts/permissions.py`
- Test: `backend/tests/test_tenancy.py`

**Interfaces:**
- Produces:
  - `SchoolScopedMixin` (for DRF generic views).
    - `school_field = "school"`
    - `get_queryset()` filters `super().get_queryset()` by `{school_field: request.user.school}`, and returns `.none()` when `request.user.school_id` is None.
  - `HasRole(BasePermission)` with class attribute `allowed_roles: tuple[str, ...] = ()`. It grants access when the user is authenticated, `user.role in allowed_roles`, and `user.school_id` is not None.
  - `IsSchoolAdmin(HasRole)` with `allowed_roles = (Role.SCHOOL_ADMIN,)`.

- [ ] **Step 1: Write the failing tests.** Define a test-only `ListAPIView` in the test file with `queryset = User.objects.all()`, `SchoolScopedMixin`, `permission_classes = [IsSchoolAdmin]`, and a minimal serializer (`id`, `email`). Call it with `APIRequestFactory` + `force_authenticate`.

```python
def test_scoped_view_only_returns_own_school(school_admin, make_user, other_school):
    make_user(email="mine@demo.test")
    make_user(email="theirs@other.test", school=other_school)
    emails = {row["email"] for row in call_view(school_admin).data}
    assert emails == {"admin@demo.test", "mine@demo.test"}

def test_scoped_queryset_is_empty_without_school(db):
    su = User.objects.create_superuser("super@zeeqwat.test", "S", "Str0ng-pass-123")
    assert list(scoped_queryset_for(su)) == []   # helper: mixin get_queryset with request.user = su

@pytest.mark.parametrize("role", [Role.FACULTY, Role.FINANCE, Role.STUDENT, Role.PARENT])
def test_is_school_admin_denies_other_roles(make_user, role):
    assert call_view(make_user(email=f"{role}@demo.test", role=role)).status_code == 403

def test_is_school_admin_denies_super_admin(db):
    su = User.objects.create_superuser("super@zeeqwat.test", "S", "Str0ng-pass-123")
    assert call_view(su).status_code == 403
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_tenancy.py -v`. Expected: ImportError.
- [ ] **Step 3: Implement** `SchoolScopedMixin`, `HasRole` and `IsSchoolAdmin` as specified.
- [ ] **Step 4: Run the tests to verify they pass.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: school-scoped queryset mixin and role permissions"` (add both files and the test).

---

### Task 4: Auth API (CSRF, login with history and lockout, logout, me)

**Files:**
- Modify: `backend/apps/accounts/models.py` (add `LoginEvent`) and add the migration
- Create: `backend/apps/accounts/services.py` (login part), `backend/apps/accounts/serializers.py`, `backend/apps/accounts/api/__init__.py`, `backend/apps/accounts/api/auth.py`, `backend/apps/accounts/urls.py`
- Modify: `backend/config/urls.py`
- Test: `backend/tests/test_auth_api.py`

**Interfaces:**
- Consumes: `get_client_ip`, `get_user_agent` (Task 2).
- Produces:
  - `LoginEvent` fields: `user` (FK, null, CASCADE, `related_name="login_events"`), `school` (FK, null, CASCADE), `email`, `success`, `ip_address` (null), `user_agent` (300, blank), `created_at` (auto_now_add); `ordering = ["-created_at"]`.
  - In `services.py`:
    - `LOGIN_MAX_FAILURES = 5`, `LOGIN_LOCK_WINDOW = timedelta(minutes=15)`
    - `is_login_locked(email: str, ip: str | None) -> bool`
    - `record_login_attempt(*, email: str, user: User | None, success: bool, ip: str | None, user_agent: str) -> LoginEvent`
  - `MeSerializer` fields: `id`, `email`, `full_name`, `role`, `preferred_language`, `school` (`{"id", "name"}` or null).
  - Endpoints (`auth_urls` in `apps/accounts/urls.py`, mounted at `api/auth/`):
    - `GET csrf/` → 200 and sets the `csrftoken` cookie (`ensure_csrf_cookie`)
    - `POST login/` with `{email, password}`. Possible responses: 200 Me, 400 `{"detail": "Invalid email or password."}`, or 429 `{"detail": "Too many failed attempts. Try again in 15 minutes."}`. The view is wrapped in `csrf_protect`.
    - `POST logout/` → 204
    - `GET me/` → 200 Me, or 401 when signed out (403 stays for "signed in but not allowed")

- [ ] **Step 1: Write the failing tests.** All use the `make_user` fixture. The default faculty user is `faculty@demo.test` / `Str0ng-pass-123`.

```python
def test_csrf_endpoint_sets_cookie(api_client):
    r = api_client.get("/api/auth/csrf/")
    assert r.status_code == 200 and "csrftoken" in r.cookies

def test_login_requires_csrf_token(make_user):
    make_user(email="faculty@demo.test")
    c = APIClient(enforce_csrf_checks=True)
    assert c.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json").status_code == 403

def test_login_success_returns_me_and_records_event(api_client, make_user, school):
    make_user(email="faculty@demo.test")
    r = api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json")
    assert r.status_code == 200
    assert r.data["role"] == "faculty" and r.data["school"] == {"id": school.id, "name": "Demo School"}
    assert "sessionid" in r.cookies
    assert LoginEvent.objects.get().success is True

def test_login_email_is_case_insensitive(api_client, make_user):
    make_user(email="faculty@demo.test")
    assert api_client.post("/api/auth/login/", {"email": "  Faculty@Demo.TEST ", "password": "Str0ng-pass-123"}, format="json").status_code == 200

@pytest.mark.parametrize("email,password,active", [
    ("faculty@demo.test", "wrong-pass", True),        # wrong password
    ("nobody@demo.test", "Str0ng-pass-123", True),    # unknown email
    ("faculty@demo.test", "Str0ng-pass-123", False),  # deactivated
])
def test_login_failure_same_message(api_client, make_user, email, password, active):
    make_user(email="faculty@demo.test", is_active=active)
    r = api_client.post("/api/auth/login/", {"email": email, "password": password}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "Invalid email or password."}
    assert LoginEvent.objects.filter(success=False).count() == 1

def test_login_locked_after_five_failures(api_client, make_user):
    make_user(email="faculty@demo.test")
    for _ in range(5):
        api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "bad"}, format="json")
    r = api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json")
    assert r.status_code == 429

def test_lockout_is_per_ip(make_user, settings):
    settings.TRUST_X_FORWARDED_FOR = False
    make_user(email="faculty@demo.test")
    a, b = APIClient(REMOTE_ADDR="10.0.0.1"), APIClient(REMOTE_ADDR="10.0.0.2")
    for _ in range(5):
        a.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "bad"}, format="json")
    assert b.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json").status_code == 200

def test_lockout_expires_after_15_minutes(api_client, make_user):
    make_user(email="faculty@demo.test")
    for _ in range(5):
        api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "bad"}, format="json")
    LoginEvent.objects.update(created_at=timezone.now() - timedelta(minutes=16))
    assert api_client.post("/api/auth/login/", {"email": "faculty@demo.test", "password": "Str0ng-pass-123"}, format="json").status_code == 200

def test_me_requires_login(api_client, db):
    assert api_client.get("/api/auth/me/").status_code == 401

def test_logout_ends_session(admin_client):
    assert admin_client.post("/api/auth/logout/").status_code == 204
    assert admin_client.get("/api/auth/me/").status_code == 401
```

- [ ] **Step 2: Run the tests to verify they fail.** `.venv/Scripts/python -m pytest tests/test_auth_api.py -v`. Expected: 404s or ImportError.
- [ ] **Step 3: Implement** `LoginEvent`, the login services, `MeSerializer`, the views and the URLs.
  - The login view checks `is_login_locked` **before** authenticating; locked attempts aren't recorded.
  - Authenticate with `authenticate(request, email=<normalised>, password=...)`, then `login(request, user)`.
  - Failed attempts record `user` (if the email exists) and that user's `school`.
  - Run `makemigrations accounts`.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: session login with history and lockout, logout, me"` (add `backend/`).

---

### Task 5: Demo data command and backend README

**Files:**
- Create: `backend/apps/accounts/management/__init__.py`, `backend/apps/accounts/management/commands/__init__.py`, `backend/apps/accounts/management/commands/seed_demo.py`
- Modify: `backend/README.md`
- Test: `backend/tests/test_seed_demo.py`

**Interfaces:**
- Produces:
  - `seed_demo` management command, with module constant `DEMO_PASSWORD = "Demo-pass-2026"`.
  - Idempotent (`update_or_create` by email or code).
  - Raises `CommandError` when `settings.DEBUG` is False.
  - Creates:
    - School "Demo Private School" (`demo`), with:
      - `admin@demo.zeeqwat.test` (school_admin)
      - `finance@demo.zeeqwat.test`
      - `teacher1..4@demo.zeeqwat.test` (faculty)
      - `student1..12@demo.zeeqwat.test`
      - `parent1..2@demo.zeeqwat.test`
    - School "North Demo School" (`north`), with `admin@north.zeeqwat.test`
    - Superuser `super@zeeqwat.test`

    All accounts use `DEMO_PASSWORD` and get readable full names. The command prints the logins.

- [ ] **Step 1: Write the failing tests.**

```python
def test_seed_demo_creates_schools_and_accounts(db, settings):
    settings.DEBUG = True
    call_command("seed_demo")
    demo = School.objects.get(code="demo")
    admin = User.objects.get(email="admin@demo.zeeqwat.test")
    assert admin.role == Role.SCHOOL_ADMIN and admin.school == demo and admin.check_password(DEMO_PASSWORD)
    counts = {r: demo.users.filter(role=r).count() for r in (Role.STUDENT, Role.FACULTY, Role.FINANCE, Role.PARENT)}
    assert counts == {Role.STUDENT: 12, Role.FACULTY: 4, Role.FINANCE: 1, Role.PARENT: 2}
    assert User.objects.get(email="admin@north.zeeqwat.test").school.code == "north"
    assert User.objects.get(email="super@zeeqwat.test").is_superuser

def test_seed_demo_is_idempotent(db, settings):
    settings.DEBUG = True
    call_command("seed_demo"); call_command("seed_demo")
    assert User.objects.count() == 22 and School.objects.count() == 2

def test_seed_demo_refuses_without_debug(db, settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed_demo")
```

- [ ] **Step 2: Run the tests to verify they fail.** Expected: `Unknown command: 'seed_demo'`.
- [ ] **Step 3: Implement the command.** Rewrite `backend/README.md` with:
  - the Python version actually used (from Task 1 Step 2)
  - setup: `docker compose up -d db`, venv, `pip install -r requirements-dev.txt`, `manage.py migrate`, `manage.py seed_demo`, `manage.py runserver 8000`
  - how to run tests
  - the API docs URL `http://localhost:8000/api/docs/`
- [ ] **Step 4: Run the tests to verify they pass.** Also run `manage.py seed_demo` against the dev database. Expected: tests pass and the logins are printed.
- [ ] **Step 5: Commit.** `git commit -m "backend: seed_demo command and setup README"`

---

### Task 6: Frontend skeleton (Next.js, theme, fonts, i18n, API proxy)

**Files:**
- Create (scaffolded): `frontend/package.json`, `next.config.ts`, `tsconfig.json`, `app/layout.tsx`, `app/globals.css`, `app/page.tsx`, the ESLint config, `components.json`, `components/ui/*` (shadcn: button, input, label, dialog, select, table, badge, tabs)
- Create: `frontend/app/providers.tsx`, `frontend/i18n/request.ts`, `frontend/messages/en.json`, `frontend/lib/api.ts`, `frontend/types/api.ts`, `frontend/vitest.config.mts`
- Already done (no edit needed): `frontend/styles/theme.css` holds the Padauk palette, uses `--highlight`/`--on-highlight` instead of `--accent`, and sets `--font-family` from `var(--font-inter)` and `var(--font-noto-myanmar)`. `docs/design/design-system.md` matches it.
- Test: `frontend/lib/api.test.ts`

**Interfaces:**
- Produces (`lib/api.ts`):
  - `class ApiError extends Error { constructor(status: number, data: unknown); status: number; data: unknown }`
  - `getCookie(name: string, cookieString?: string): string | null`
  - `apiFetch<T>(path: string, init?: RequestInit): Promise<T>`
    - sends `Content-Type: application/json` when there's a body
    - sends `X-CSRFToken` from the `csrftoken` cookie on non-GET/HEAD requests
    - throws `ApiError` (with the parsed JSON body) when the response isn't ok
    - returns `undefined` for 204
  - `ensureCsrf(): Promise<void>` (GET `/api/auth/csrf/`)
- Produces (`types/api.ts`):
  - `Role`
  - `Me` (matches `MeSerializer`)
  - `Paginated<T> { count; next; previous; results: T[] }`
  - Part 2 adds `SchoolUser`, `UserStatus`, `ActivationLink`, `LoginEvent`, `AuditLog`, `DashboardSummary` here.

- [ ] **Step 1: Scaffold.**
  - Move `frontend/` aside to `frontend-keep/`.
  - Run `npx create-next-app@latest frontend --ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm --yes`.
  - Move `frontend-keep/styles/` back into `frontend/`, replace the generated `frontend/README.md` with the kept one, and delete `frontend-keep/`.
  - Read `frontend/node_modules/next/dist/docs/` for: rewrites, the request-interception file convention (`proxy.ts` in Next 16, `middleware.ts` before), and fonts.
  - Run `npx shadcn@latest init` (base colour neutral), then `npx shadcn@latest add button input label dialog select table badge tabs`.
  - Install: `npm i @tanstack/react-query react-hook-form zod @hookform/resolvers next-intl lucide-react` and `npm i -D vitest jsdom @vitejs/plugin-react`. Add the script `"test": "vitest run"`.

- [ ] **Step 2: Theme wiring.**
  - `app/globals.css` imports `../styles/theme.css`.
  - Delete shadcn's `.dark` block and its generated colour values.
  - Map shadcn's variables onto the theme tokens:

    | shadcn variable | Theme token |
    |---|---|
    | `--foreground` | `var(--text-primary)` |
    | `--card`, `--popover` | `var(--surface)` |
    | `--card-foreground`, `--popover-foreground` | `var(--text-primary)` |
    | `--primary` | `var(--brand-primary)` |
    | `--primary-foreground` | `var(--on-primary)` |
    | `--secondary` | `var(--brand-accent)` |
    | `--secondary-foreground` | `var(--text-primary)` |
    | `--muted`, `--accent` | `var(--hover-bg)` |
    | `--muted-foreground` | `var(--text-secondary)` |
    | `--accent-foreground` | `var(--text-primary)` |
    | `--destructive` | `var(--error)` |
    | `--input` | `var(--input-border)` |
    | `--ring` | `var(--brand-primary)` |
    | `--radius` | `8px` |

  - `--background`, `--border` and `--sidebar` already have the right meaning in `theme.css`, so leave them alone.
  - Body uses `font-family: var(--font-family)` and `font-size: var(--font-size-body)`.
  - `app/layout.tsx` loads `Inter` and `Noto_Sans_Myanmar` via `next/font/google`, with `variable: "--font-inter"` and `"--font-noto-myanmar"`, `subsets` latin / myanmar.

- [ ] **Step 3: i18n, providers, proxy.**
  - `i18n/request.ts`: next-intl `getRequestConfig` without i18n routing, `SUPPORTED_LOCALES = ["en"] as const`; locale comes from the `NEXT_LOCALE` cookie, falling back to `"en"`.
  - `next.config.ts`:
    - wrap with `createNextIntlPlugin`
    - call `loadEnvConfig(path.resolve(process.cwd(), ".."))` from `@next/env`, so the repo-root `.env` is used
    - set `skipTrailingSlashRedirect: true`
    - `rewrites()` returns, in this order:
      - `{ source: "/api/:path*/", destination: \`${BACKEND_URL}/api/:path*/\` }`
      - `{ source: "/api/:path*", destination: \`${BACKEND_URL}/api/:path*\` }`
  - `app/providers.tsx`: `QueryClientProvider` (`retry: false` for 401/403) plus `NextIntlClientProvider`.
  - `app/page.tsx` redirects to `/login`.

- [ ] **Step 4: Write the failing test** `lib/api.test.ts` (jsdom environment):

```ts
it("reads a cookie by name", () => {
  expect(getCookie("csrftoken", "a=1; csrftoken=abc; b=2")).toBe("abc");
  expect(getCookie("csrftoken", "a=1")).toBeNull();
});
it("sends the CSRF header on POST but not GET", async () => {
  document.cookie = "csrftoken=tok";
  const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  await apiFetch("/api/x/", { method: "POST", body: "{}" });
  await apiFetch("/api/x/");
  expect(new Headers(fetchMock.mock.calls[0][1].headers).get("X-CSRFToken")).toBe("tok");
  expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get("X-CSRFToken")).toBeNull();
});
it("throws ApiError with status and body", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"detail":"no"}', { status: 400 })));
  await expect(apiFetch("/api/x/")).rejects.toMatchObject({ status: 400, data: { detail: "no" } });
});
it("returns undefined for 204", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
  await expect(apiFetch("/api/x/")).resolves.toBeUndefined();
});
```

- [ ] **Step 5: Run the test to verify it fails.** From `frontend/`: `npm test`. Expected: FAIL (module not found).
- [ ] **Step 6: Implement `lib/api.ts`** and `types/api.ts`. Run `npm test && npx tsc --noEmit && npm run lint`. Expected: all pass.
- [ ] **Step 7: Verify the proxy.** Run Django `runserver 8000` and `npm run dev`, then:
  - `curl -si http://localhost:3000/api/auth/csrf/` should return `200` with a `set-cookie: csrftoken=` header.
  - `curl -si -X POST http://localhost:3000/api/auth/login/ -H "Content-Type: application/json" -d "{}"` should return `403` (CSRF failure from Django), **not** 308, 404 or 500.
- [ ] **Step 8: Commit.** `git add frontend/ docs/design/design-system.md && git commit -m "frontend: Next.js skeleton with Padauk theme, fonts, i18n and API proxy"`

---

### Task 7: Login, route protection and placeholder portals

**Files:**
- Create: `frontend/lib/roles.ts`, `frontend/lib/route-guard.ts`, `frontend/services/auth.ts`
- Create: `frontend/app/login/page.tsx`, `frontend/proxy.ts` (or `middleware.ts`, per the Task 6 docs check)
- Create: `frontend/components/PortalPlaceholder.tsx`, `frontend/app/{finance,faculty,students,parents}/page.tsx`
- Modify: `frontend/messages/en.json`
- Test: `frontend/lib/roles.test.ts`, `frontend/lib/route-guard.test.ts`

**Interfaces:**
- Consumes: `apiFetch`, `ensureCsrf`, `Me`, `Role` (Task 6).
- Produces:
  - `PORTAL_PATHS: Record<Exclude<Role, "super_admin">, string>`
  - `roleHome(role: Role): string`. `super_admin` returns `process.env.NEXT_PUBLIC_DJANGO_ADMIN_URL ?? "http://localhost:8000/django-admin/"`.
  - `portalForPath(pathname: string): Role | null`. Matches whole path segments only.
  - `decideRedirect(pathname: string, me: Pick<Me, "role"> | null): string | null`
  - `safeNext(next: string | null, role: Role): string`. Returns `next` only if it starts with `/`, doesn't start with `//`, and `portalForPath(next) === role`; otherwise `roleHome(role)`.
  - `login(email, password): Promise<Me>`, `logout(): Promise<void>`, `useMe()` (query key `["me"]`).

- [ ] **Step 1: Write the failing tests.**

```ts
// roles.test.ts
expect(roleHome("school_admin")).toBe("/admin");
expect(roleHome("student")).toBe("/students");
expect(roleHome("super_admin")).toBe("http://localhost:8000/django-admin/");
expect(portalForPath("/admin/users/3")).toBe("school_admin");
expect(portalForPath("/parents")).toBe("parent");
expect(portalForPath("/administrator")).toBeNull();
expect(portalForPath("/login")).toBeNull();
expect(safeNext("/admin/users", "school_admin")).toBe("/admin/users");
expect(safeNext("/finance", "school_admin")).toBe("/admin");
expect(safeNext("//evil.example", "school_admin")).toBe("/admin");
// route-guard.test.ts
expect(decideRedirect("/admin", null)).toBe("/login?next=%2Fadmin");
expect(decideRedirect("/admin/users", { role: "faculty" })).toBe("/faculty");
expect(decideRedirect("/admin", { role: "school_admin" })).toBeNull();
expect(decideRedirect("/login", { role: "school_admin" })).toBe("/admin");
expect(decideRedirect("/login", null)).toBeNull();
expect(decideRedirect("/activate", { role: "student" })).toBeNull();
expect(decideRedirect("/", null)).toBe("/login");
expect(decideRedirect("/", { role: "parent" })).toBe("/parents");
```

- [ ] **Step 2: Run the tests to verify they fail.** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `roles.ts`, `route-guard.ts` and `services/auth.ts`.
  - `proxy.ts` matches every path except `/api`, `/_next` and static files. It fetches `${BACKEND_URL}/api/auth/me/`, forwarding the request's `cookie` header (200 means signed in), then applies `decideRedirect`.
  - **Login page:** centred card with the ZeeQwat name, email and password fields (React Hook Form + Zod), and a submit button.
    - It calls `ensureCsrf()` on mount.
    - On success it navigates to `safeNext(searchParams.next, me.role)`. Use `window.location.assign` for `super_admin`, whose home is an absolute URL.
    - It shows the server's `detail` message on 400 or 429.
  - **`PortalPlaceholder`:** shows the portal name, "Hi, {full_name}", a "This portal is being built by the {Module} team" message, and a Log out button. Each placeholder page renders it.
  - All text goes in `messages/en.json` under the `login` and `portal` namespaces.
- [ ] **Step 4: Run the tests to verify they pass.** Run `npm test && npx tsc --noEmit && npm run lint`, then a manual check: log in as `teacher1@demo.zeeqwat.test` / `Demo-pass-2026` and land on `/faculty`.
- [ ] **Step 5: Commit.** `git commit -m "frontend: login, role-based route protection, placeholder portals"`

---

### Task 8: Admin layout, sidebar and dashboard shell

**Files:**
- Create: `frontend/components/layout/{DashboardLayout,Sidebar,Header}.tsx`, `frontend/components/ComingSoon.tsx`, `frontend/lib/admin-nav.ts`
- Create: `frontend/app/admin/layout.tsx`, `frontend/app/admin/page.tsx`, `frontend/app/admin/[section]/page.tsx`
- Modify: `frontend/messages/en.json`
- Test: `frontend/lib/admin-nav.test.ts`

**Interfaces:**
- Consumes: `useMe`, `logout` (Task 7).
- Produces:
  - `NavItem { key: string; href: string; icon: LucideIcon; built: boolean }`
  - `ADMIN_NAV: NavItem[]`. Order: `dashboard` (`/admin`, built), `users` (built), then `admissions`, `students`, `faculty`, `academics`, `attendance`, `timetable`, `exams`, `finance`, `communication`, `reports`, `settings`, `events`, all `built: false`. Each `href` is `/admin/<key>`. Labels come from `nav.<key>`.
  - `DashboardLayout({ nav: NavItem[]; portalName: string; children })`: generic, so other portals reuse it.
  - `Sidebar`: 256 px wide; the active item uses `--active-bg` / `--active-text`; unbuilt items show a small "Soon" tag.
  - `Header`: 64 px tall; shows the school name, the user's name and role, and a Log out button.

- [ ] **Step 1: Write the failing test.**

```ts
expect(ADMIN_NAV.map(i => i.key)).toEqual(["dashboard","users","admissions","students","faculty","academics","attendance","timetable","exams","finance","communication","reports","settings","events"]);
expect(ADMIN_NAV.filter(i => i.built).map(i => i.key)).toEqual(["dashboard","users"]);
expect(new Set(ADMIN_NAV.map(i => i.href)).size).toBe(14);
```

- [ ] **Step 2: Run the test to verify it fails.** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `admin-nav.ts`, the layout components and the pages.
  - `app/admin/layout.tsx` wraps the admin pages in `DashboardLayout` with `ADMIN_NAV`.
  - `app/admin/page.tsx` shows "Welcome, {name}" and the school name; stat cards come in Task 16.
  - `[section]/page.tsx` renders `ComingSoon` for any `ADMIN_NAV` key and `notFound()` for anything else. Pages with their own route (such as `users` from Task 14) take precedence automatically, so `users` shows Coming Soon until then.
- [ ] **Step 4: Run the tests to verify they pass.** Run `npm test && npx tsc --noEmit && npm run lint && npm run build`, then a manual check as `admin@demo.zeeqwat.test`: the sidebar shows 14 items and "Timetable" shows Coming Soon. Expected: everything passes and the build succeeds.
- [ ] **Step 5: Commit.** `git commit -m "frontend: shared dashboard layout and admin navigation"`

---

### Task 9: Foundation end-to-end tests, README, PR 1

**Files:**
- Create: `frontend/playwright.config.ts`, `frontend/e2e/foundation.spec.ts`
- Modify: `README.md` ("Run locally" section), `frontend/README.md`, `frontend/package.json` (script `"e2e": "playwright test"`)

**Interfaces:**
- Consumes: the `seed_demo` accounts (Task 5); both servers running (`runserver 8000`, `npm run dev`).

- [ ] **Step 1: Write the e2e tests.**
  - Setup: run `npm i -D @playwright/test && npx playwright install chromium`. Config: `baseURL: "http://localhost:3000"`, `testDir: "e2e"`, chromium only, no `webServer`.
  - Tests:
    - `signed-out visit to /admin goes to login`
    - `admin logs in and sees the dashboard`: lands on `/admin` and the text "Demo Private School" is visible
    - `each role lands on its portal`: parametrised over finance → `/finance`, teacher1 → `/faculty`, student1 → `/students`, parent1 → `/parents`
    - `faculty opening /admin is sent to /faculty`
    - `wrong password shows the error`: text "Invalid email or password."
    - `log out returns to login`
    - `sidebar lists 14 items and unbuilt ones show Coming soon`
- [ ] **Step 2: Run them.** With `docker compose up -d db`, `manage.py seed_demo`, both servers running: `npm run e2e`. Expected: all pass. A failure means fixing the owning task's code, not the test.
- [ ] **Step 3: Docs.** Root `README.md` gets a "Run locally" section in four steps: database, backend, frontend, demo logins. It points to `backend/README.md` and `frontend/README.md` for details.
- [ ] **Step 4: Full check.**
  - In `backend/`: `.venv/Scripts/python -m pytest`
  - In `frontend/`: `npm test && npx tsc --noEmit && npm run lint && npm run build && npm run e2e`
  - Expected: all green.
- [ ] **Step 5: Commit, push and open PR 1.**

```bash
git add README.md frontend/
git commit -m "test: foundation end-to-end tests and run-locally docs"
git push
gh pr create --base main --head dev/admin --title "Admin foundation: login, roles, school isolation, layout" --body "<summary, how to run, demo logins, test results; ends with the Claude Code line>"
```
Don't merge. The Git lead decides after a teammate review.

---

# Part 2: User Management (PR 2)

**Branches (updated after Part 1 merged, 2026-12-26):** Part 1 is merged into `main` (PR #2). Part 2 runs as two parallel tracks in separate git worktrees: **Track A** (backend, Tasks 10→11→12→13) on branch `admin/um-backend`, and **Track B** (frontend, Tasks 14→15→16) on branch `admin/um-frontend`. Track B builds against the API contract in Tasks 12–13. Both tracks merge into `dev/admin`, then Task 17 runs the e2e suite against the combined app and opens PR 2.

**Rules added during Part 1 that every Part 2 task must follow** (they postdate the task text below):
- **Bilingual text.** All new UI text goes in BOTH `frontend/messages/en.json` and `messages/my.json`: natural, professional Burmese in Myanmar Unicode, the `-ပါသည်` / `-ပါ` register, with the glossary in `docs/i18n.md`. The parity and no-Zawgyi tests enforce this.
- **401 vs 403.** Signed out = **401**; the global handler in `app/providers.tsx` redirects to `/login?next=…`. Signed in but not allowed = **403**.
- **Phones.** New pages must work at 390 px wide: no horizontal scroll, and tables scroll inside their own container.
- **School isolation.** `SchoolScopedMixin` forces the user's school on create and update and fails closed on read. Views put the mixin first, and serializers keep `school` read-only.
- **Shared components.** DataTable, StatCard, StatusBadge, FormInput, Modal, SearchBar, Pagination, Loading and EmptyState are built here as SHARED components in `frontend/components/` for every team. The team guide says they're "coming with Admin Part 2".
- **Audit and requests.** `AuditLog.changes` uses `DjangoJSONEncoder`. `apiFetch` only sets the JSON Content-Type for string bodies.

### Task 10: Activation links

**Files:**
- Create: `backend/apps/accounts/tokens.py`
- Modify: `backend/apps/accounts/services.py`, `serializers.py`, `api/auth.py`, `urls.py`, `models.py` (add `User.status`)
- Test: `backend/tests/test_activation.py`, `backend/tests/helpers.py`

**Interfaces:**
- Consumes: `record_audit`, `AuditAction.ACCOUNT_SET_UP` (Task 2).
- Produces:
  - Test helper `tests/helpers.py`: `link_parts(link: ActivationLink) -> tuple[str, str]` returns `(uid, token)` from the URL query. Tests import it with `from helpers import link_parts`.
  - `User.status -> Literal["active", "pending", "inactive"]`: `"inactive"` if not `is_active`, else `"pending"` if there's no usable password, else `"active"`.
  - `activation_token`: a `PasswordResetTokenGenerator` subclass whose `_make_hash_value` appends `user.is_active`.
  - `@dataclass(frozen=True) ActivationLink(url: str, expires_at: datetime)`
  - `issue_activation_link(user: User) -> ActivationLink`
    - URL: `f"{settings.FRONTEND_URL}/activate?uid={urlsafe_base64(pk)}&token={token}"`
    - `expires_at` = now + `PASSWORD_RESET_TIMEOUT`
    - sends one email: subject "Set up your ZeeQwat account", body with the name, school, URL and expiry
  - `class InvalidActivationLink(Exception)`
  - `activate_account(*, uidb64: str, token: str, password: str) -> User`
    - raises `InvalidActivationLink`, or Django `ValidationError` for a weak password (`validate_password`)
    - sets the password and records `ACCOUNT_SET_UP` with actor = the user
  - Endpoint `POST /api/auth/activate/` with `{uid, token, password}` (wrapped in `csrf_protect`). Responses:
    - 200 `{"detail": "Account activated."}`
    - 400 `{"detail": "This link is invalid or has expired."}`
    - 400 `{"password": [...]}` for a weak password

- [ ] **Step 1: Write the failing tests** (a pending user is `make_user(password=None)`):

```python
from helpers import link_parts

def test_issue_activation_link_builds_url_and_sends_email(make_user, settings, mailoutbox):
    user = make_user(email="new@demo.test", password=None)
    link = issue_activation_link(user)
    assert link.url.startswith(f"{settings.FRONTEND_URL}/activate?uid=") and "&token=" in link.url
    assert len(mailoutbox) == 1 and link.url in mailoutbox[0].body and mailoutbox[0].to == ["new@demo.test"]

def test_status_reflects_password_and_active(make_user):
    assert make_user(email="a@demo.test", password=None).status == "pending"
    assert make_user(email="b@demo.test").status == "active"
    assert make_user(email="c@demo.test", is_active=False).status == "inactive"

def test_activate_account_sets_password(make_user):
    user = make_user(email="new@demo.test", password=None)
    uid, token = link_parts(issue_activation_link(user))
    activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")
    user.refresh_from_db()
    assert user.check_password("Brand-new-pass-77") and user.status == "active"
    assert AuditLog.objects.filter(action="user.account_set_up", actor=user).exists()

def test_activation_link_works_only_once(make_user):
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token=token, password="Other-new-pass-88")

def test_activation_link_rejected_for_deactivated_user(make_user):
    user = make_user(email="new@demo.test", password=None)
    uid, token = link_parts(issue_activation_link(user))
    user.is_active = False; user.save()
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")

def test_activation_link_expires_after_72_hours(make_user):
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    with freeze_time(timezone.now() + timedelta(hours=73)):
        with pytest.raises(InvalidActivationLink):
            activate_account(uidb64=uid, token=token, password="Brand-new-pass-77")

def test_activate_endpoint(api_client, make_user):
    uid, token = link_parts(issue_activation_link(make_user(email="new@demo.test", password=None)))
    assert api_client.post("/api/auth/activate/", {"uid": uid, "token": token, "password": "123"}, format="json").data.keys() == {"password"}
    assert api_client.post("/api/auth/activate/", {"uid": uid, "token": "bad", "password": "Brand-new-pass-77"}, format="json").data == {"detail": "This link is invalid or has expired."}
    assert api_client.post("/api/auth/activate/", {"uid": uid, "token": token, "password": "Brand-new-pass-77"}, format="json").status_code == 200
    assert api_client.post("/api/auth/login/", {"email": "new@demo.test", "password": "Brand-new-pass-77"}, format="json").status_code == 200
```

- [ ] **Step 2: Run the tests to verify they fail.** Expected: ImportError.
- [ ] **Step 3: Implement** as specified in Interfaces.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: one-time activation links and account set-up endpoint"`

---

### Task 11: User management services

**Files:**
- Modify: `backend/apps/accounts/services.py`
- Test: `backend/tests/test_user_services.py`

**Interfaces:**
- Consumes: `record_audit`, `diff_fields`, `AuditAction` (Task 2); `issue_activation_link`, `ActivationLink` (Task 10).
- Produces (each takes `ip: str | None = None` and records one audit entry with `school=actor.school`):
  - `class AccountRuleError(Exception)`
  - `SCHOOL_ROLES = (Role.SCHOOL_ADMIN, Role.FINANCE, Role.FACULTY, Role.STUDENT, Role.PARENT)`
  - `EDITABLE_FIELDS = ("email", "full_name", "phone", "role", "preferred_language")`
  - `create_school_user(*, actor, email, full_name, role, phone="", preferred_language="en", ip=None) -> tuple[User, ActivationLink]`
    - pending user in `actor.school`
    - audit `USER_CREATED`, with `changes` = `{field: [None, value]}` for the editable fields
  - `update_school_user(*, actor, user, changes: dict, ip=None) -> User`
    - only `EDITABLE_FIELDS` are accepted
    - action is `USER_ROLE_CHANGED` if `role` changed, else `USER_UPDATED`
    - `changes` comes from `diff_fields`; no audit entry if nothing changed
  - `deactivate_user(*, actor, user, ip=None) -> User`
  - `reactivate_user(*, actor, user, ip=None) -> tuple[User, ActivationLink | None]`. A link is issued only if there's no usable password.
  - `reset_password(*, actor, user, ip=None) -> ActivationLink`. Calls `set_unusable_password()`, saves, then issues a link.
  - `AccountRuleError` messages, exactly:
    - "A user with this email already exists."
    - "This role can't be assigned here."
    - "You can't change your own role."
    - "You can't deactivate your own account."
    - "This user is already inactive."
    - "This user is already active."
    - "Activate this user before resetting their password."

- [ ] **Step 1: Write the failing tests.**

```python
def test_create_school_user_is_pending_in_actor_school(school_admin, school, mailoutbox):
    user, link = create_school_user(actor=school_admin, email="New@Demo.test", full_name="New", role=Role.FACULTY)
    assert (user.email, user.school, user.status) == ("new@demo.test", school, "pending")
    log = AuditLog.objects.get(action="user.created")
    assert log.changes["role"] == [None, "faculty"] and len(mailoutbox) == 1

def test_create_rejects_duplicate_email_any_case(school_admin, make_user):
    make_user(email="t@demo.test")
    with pytest.raises(AccountRuleError, match="already exists"):
        create_school_user(actor=school_admin, email=" T@DEMO.test", full_name="T", role=Role.FACULTY)

def test_create_rejects_super_admin_role(school_admin):
    with pytest.raises(AccountRuleError, match="can't be assigned"):
        create_school_user(actor=school_admin, email="s@demo.test", full_name="S", role=Role.SUPER_ADMIN)

def test_update_records_diff_and_role_change(school_admin, make_user):
    u = make_user(email="t@demo.test", full_name="Old")
    update_school_user(actor=school_admin, user=u, changes={"full_name": "New", "phone": u.phone})
    assert AuditLog.objects.get(action="user.updated").changes == {"full_name": ["Old", "New"]}
    update_school_user(actor=school_admin, user=u, changes={"role": Role.FINANCE})
    assert AuditLog.objects.get(action="user.role_changed").changes == {"role": ["faculty", "finance"]}

def test_update_with_no_changes_writes_no_audit(school_admin, make_user):
    u = make_user(email="t@demo.test")
    update_school_user(actor=school_admin, user=u, changes={"full_name": u.full_name})
    assert not AuditLog.objects.exists()

def test_admin_cannot_change_own_role_or_deactivate_self(school_admin):
    with pytest.raises(AccountRuleError, match="own role"):
        update_school_user(actor=school_admin, user=school_admin, changes={"role": Role.FACULTY})
    with pytest.raises(AccountRuleError, match="own account"):
        deactivate_user(actor=school_admin, user=school_admin)

def test_deactivate_and_reactivate(school_admin, make_user):
    u = make_user(email="t@demo.test")
    assert deactivate_user(actor=school_admin, user=u).status == "inactive"
    with pytest.raises(AccountRuleError, match="already inactive"):
        deactivate_user(actor=school_admin, user=u)
    user, link = reactivate_user(actor=school_admin, user=u)
    assert user.status == "active" and link is None

def test_reactivating_pending_user_issues_link(school_admin, make_user):
    u = make_user(email="p@demo.test", password=None, is_active=False)
    _, link = reactivate_user(actor=school_admin, user=u)
    assert link is not None

def test_reset_password_invalidates_old_password_and_old_link(school_admin, make_user):
    u = make_user(email="t@demo.test")                          # active, password "Str0ng-pass-123"
    uid, old_token = link_parts(issue_activation_link(u))       # from helpers import link_parts
    reset_password(actor=school_admin, user=u)
    u.refresh_from_db()
    assert not u.check_password("Str0ng-pass-123") and u.status == "pending"
    with pytest.raises(InvalidActivationLink):
        activate_account(uidb64=uid, token=old_token, password="Brand-new-pass-77")
    assert AuditLog.objects.filter(action="user.password_reset").exists()

def test_reset_password_refused_for_inactive_user(school_admin, make_user):
    with pytest.raises(AccountRuleError, match="Activate this user"):
        reset_password(actor=school_admin, user=make_user(email="t@demo.test", is_active=False))

def test_audit_changes_never_contain_password(school_admin, make_user):
    u = make_user(email="t@demo.test")
    reset_password(actor=school_admin, user=u)
    assert all("password" not in log.changes for log in AuditLog.objects.all())
```

- [ ] **Step 2: Run the tests to verify they fail.** Expected: ImportError.
- [ ] **Step 3: Implement the services.** Each one runs in `transaction.atomic()`.
- [ ] **Step 4: Run the tests to verify they pass.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: audited user management services"`

---

### Task 12: Admin users API

**Files:**
- Create: `backend/apps/accounts/api/admin_users.py`
- Modify: `backend/apps/accounts/serializers.py`, `backend/config/urls.py` (`SimpleRouter` at `api/admin/`)
- Test: `backend/tests/test_admin_users_api.py`

**Interfaces:**
- Consumes: `SchoolScopedMixin`, `IsSchoolAdmin` (Task 3); the Task 11 services; `get_client_ip` (Task 2).
- Produces:
  - Serializers:
    - `SchoolUserSerializer`: `id`, `email`, `full_name`, `phone`, `role`, `preferred_language`, `status`, `last_login`, `date_joined`
    - `SchoolUserWriteSerializer`: the `EDITABLE_FIELDS`, with `role` choices limited to `SCHOOL_ROLES`. It's a plain `serializers.Serializer`, not a `ModelSerializer`, so there's no automatic unique validator: the service owns the duplicate-email check and its message. PATCH passes `validated_data` as `changes`.
    - `ActivationLinkSerializer`: `url`, `expires_at`
    - `LoginEventSerializer`: `id`, `success`, `ip_address`, `user_agent`, `created_at`
  - `SchoolUserViewSet` (router prefix `users`): list, create, retrieve, partial_update; no delete or PUT.
    - **List** is ordered by `full_name`, paginated, and accepts these filters:
      - `?search=`: icontains on name, email or phone
      - `?role=`
      - `?status=`: `active` (active + usable password), `pending` (active + password starting with `UNUSABLE_PASSWORD_PREFIX`), `inactive`
    - **Create** returns 201 `{...SchoolUserSerializer, "activation_link": {...}}`.
    - **PATCH** returns 200 `SchoolUserSerializer`.
    - `@action POST activate/` returns 200 `{"user": ..., "activation_link": ... | null}`.
    - `@action POST deactivate/` returns 200 `SchoolUserSerializer`.
    - `@action POST reset-password/` returns 200 `{"activation_link": ...}`.
    - `@action GET login-history/` returns a paginated `LoginEventSerializer` list, newest first.
    - `AccountRuleError` becomes 400 `{"detail": str(exc)}`; override `handle_exception`.

- [ ] **Step 1: Write the failing tests.**

```python
def test_list_only_own_school_paginated(admin_client, make_user, other_school):
    make_user(email="t@demo.test"); make_user(email="x@other.test", school=other_school)
    r = admin_client.get("/api/admin/users/")
    assert r.data["count"] == 2 and {u["email"] for u in r.data["results"]} == {"admin@demo.test", "t@demo.test"}

def test_list_search_role_and_status_filters(admin_client, make_user):
    make_user(email="aye@demo.test", full_name="Aye Aye", role=Role.STUDENT)
    make_user(email="pending@demo.test", password=None)
    make_user(email="off@demo.test", is_active=False)
    emails = lambda q: {u["email"] for u in admin_client.get(f"/api/admin/users/?{q}").data["results"]}
    assert emails("search=aye") == {"aye@demo.test"}
    assert emails("role=student") == {"aye@demo.test"}
    assert emails("status=pending") == {"pending@demo.test"}
    assert emails("status=inactive") == {"off@demo.test"}

def test_create_returns_activation_link(admin_client):
    r = admin_client.post("/api/admin/users/", {"email": "new@demo.test", "full_name": "New", "role": "faculty"}, format="json")
    assert r.status_code == 201 and r.data["status"] == "pending" and r.data["activation_link"]["url"]

def test_create_validation_errors(admin_client, make_user):
    make_user(email="t@demo.test")
    assert admin_client.post("/api/admin/users/", {"email": "T@demo.test", "full_name": "T", "role": "faculty"}, format="json").data == {"detail": "A user with this email already exists."}
    assert "role" in admin_client.post("/api/admin/users/", {"email": "s@demo.test", "full_name": "S", "role": "super_admin"}, format="json").data

def test_patch_and_own_role_rule(admin_client, school_admin, make_user):
    u = make_user(email="t@demo.test")
    assert admin_client.patch(f"/api/admin/users/{u.id}/", {"phone": "09-123"}, format="json").data["phone"] == "09-123"
    r = admin_client.patch(f"/api/admin/users/{school_admin.id}/", {"role": "faculty"}, format="json")
    assert r.status_code == 400 and r.data == {"detail": "You can't change your own role."}

def test_account_actions(admin_client, school_admin, make_user):
    u = make_user(email="t@demo.test")
    assert admin_client.post(f"/api/admin/users/{u.id}/deactivate/").data["status"] == "inactive"
    assert admin_client.post(f"/api/admin/users/{u.id}/activate/").data["user"]["status"] == "active"
    assert admin_client.post(f"/api/admin/users/{u.id}/reset-password/").data["activation_link"]["url"]
    assert admin_client.post(f"/api/admin/users/{school_admin.id}/deactivate/").status_code == 400

def test_login_history_newest_first(admin_client, make_user):
    u = make_user(email="t@demo.test")
    LoginEvent.objects.create(user=u, school=u.school, email=u.email, success=False)
    LoginEvent.objects.create(user=u, school=u.school, email=u.email, success=True)
    assert [e["success"] for e in admin_client.get(f"/api/admin/users/{u.id}/login-history/").data["results"]] == [True, False]

@pytest.mark.parametrize("method,suffix", [("get", ""), ("patch", ""), ("post", "activate/"), ("post", "deactivate/"), ("post", "reset-password/"), ("get", "login-history/")])
def test_other_school_user_is_404_on_every_route(admin_client, make_user, other_school, method, suffix):
    victim = make_user(email="x@other.test", school=other_school)
    r = getattr(admin_client, method)(f"/api/admin/users/{victim.id}/{suffix}", {"full_name": "Hacked"}, format="json")
    assert r.status_code == 404
    victim.refresh_from_db()
    assert victim.full_name == "Test User" and victim.status == "active"

def test_non_admin_forbidden(make_user):
    c = APIClient(); c.force_login(make_user(email="t@demo.test"))
    assert c.get("/api/admin/users/").status_code == 403

def test_deactivated_user_session_stops_working(admin_client, make_user):
    u = make_user(email="t@demo.test")
    c = APIClient(); c.force_login(u)
    assert c.get("/api/auth/me/").status_code == 200
    admin_client.post(f"/api/admin/users/{u.id}/deactivate/")
    assert c.get("/api/auth/me/").status_code == 401
```

- [ ] **Step 2: Run the tests to verify they fail.** Expected: 404 on every route.
- [ ] **Step 3: Implement** the serializers, the viewset and the router registration. Views pass `ip=get_client_ip(request)` to the services.
- [ ] **Step 4: Run the tests to verify they pass.** `.venv/Scripts/python -m pytest -v`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: admin users API with filters, account actions and login history"`

---

### Task 13: Audit log API and dashboard counts

**Files:**
- Create: `backend/apps/audit/api.py`, `backend/apps/audit/serializers.py`, `backend/apps/accounts/api/dashboard.py`
- Modify: `backend/config/urls.py`
- Test: `backend/tests/test_audit_dashboard_api.py`

**Interfaces:**
- Consumes: `SchoolScopedMixin`, `IsSchoolAdmin`, `AuditLog`.
- Produces:
  - `AuditLogSerializer`: `id`, `action`, `target_type`, `target_id`, `changes`, `ip_address`, `created_at`, `actor` (`{"id", "full_name"}` or null).
  - `AuditLogViewSet` (router prefix `audit-logs`): list only, newest first, paginated. Filters:
    - `?action=`
    - `?user=<id>`: `Q(target_type="user", target_id=str(id)) | Q(actor_id=id)`
  - `GET /api/admin/dashboard/summary/` returns `{"students": int, "teachers": int, "staff": int}`, counting active users in the admin's school. Students = `student`, teachers = `faculty`, staff = `school_admin` + `finance`.

- [ ] **Step 1: Write the failing tests.**

```python
def test_audit_logs_own_school_with_filters(admin_client, school_admin, make_user, other_school, school):
    u = make_user(email="t@demo.test")
    record_audit(school=school, actor=school_admin, action=AuditAction.USER_UPDATED, target=u)
    record_audit(school=school, actor=school_admin, action=AuditAction.USER_DEACTIVATED, target=school_admin)
    other_admin = make_user(email="a@other.test", school=other_school, role=Role.SCHOOL_ADMIN)
    record_audit(school=other_school, actor=other_admin, action=AuditAction.USER_UPDATED, target=other_admin)
    assert admin_client.get("/api/admin/audit-logs/").data["count"] == 2
    assert admin_client.get(f"/api/admin/audit-logs/?user={u.id}").data["count"] == 1
    row = admin_client.get("/api/admin/audit-logs/?action=user.deactivated").data["results"][0]
    assert row["actor"] == {"id": school_admin.id, "full_name": school_admin.full_name}

def test_dashboard_counts_active_users_in_own_school(admin_client, make_user, other_school):
    for i in range(3): make_user(email=f"s{i}@demo.test", role=Role.STUDENT, is_active=i != 0)
    for i in range(2): make_user(email=f"f{i}@demo.test", role=Role.FACULTY)
    make_user(email="fin@demo.test", role=Role.FINANCE)
    make_user(email="s@other.test", role=Role.STUDENT, school=other_school)
    assert admin_client.get("/api/admin/dashboard/summary/").data == {"students": 2, "teachers": 2, "staff": 2}

@pytest.mark.parametrize("url", ["/api/admin/audit-logs/", "/api/admin/dashboard/summary/"])
def test_non_admin_forbidden(make_user, url):
    c = APIClient(); c.force_login(make_user(email="t@demo.test"))
    assert c.get(url).status_code == 403
```

- [ ] **Step 2: Run the tests to verify they fail.** Expected: 404s.
- [ ] **Step 3: Implement** as specified.
- [ ] **Step 4: Run the tests to verify they pass.** Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "backend: audit log list and dashboard summary endpoints"`

---

### Task 14: Users list page with create-user modal

**Files:**
- Create: `frontend/components/{DataTable,SearchBar,Pagination,StatusBadge,Modal,FormInput,Loading,EmptyState}.tsx`
- Create: `frontend/services/admin-users.ts`, `frontend/lib/user-form.ts`
- Create: `frontend/app/admin/users/page.tsx`, `frontend/app/admin/users/CreateUserModal.tsx`
- Modify: `frontend/types/api.ts`, `frontend/messages/en.json`
- Test: `frontend/lib/user-form.test.ts`

**Interfaces:**
- Consumes: `apiFetch`, `ApiError`, `Paginated` (Task 6); the Task 12 endpoints.
- Produces:
  - Types: `UserStatus = "active" | "pending" | "inactive"`; `SchoolUser`, `ActivationLink`, `LoginEvent`, `AuditLog`, `DashboardSummary`, all matching the Task 12–13 serializers.
  - `userFormSchema` (Zod):
    - `email`: valid email
    - `full_name`: 1–150 characters
    - `phone`: optional, at most 30
    - `role`: one of `SCHOOL_ROLES`
    - `preferred_language`: `"en" | "my"`, default `"en"`
  - `apiErrorToFieldErrors(err: ApiError): { form?: string; fields: Record<string, string> }`. `detail` becomes `form`; `{field: [msg]}` becomes `fields[field] = msg`.
  - `useSchoolUsers(params: { search?: string; role?: string; status?: string; page?: number })`, `useCreateUser()`. Query key root `["admin-users"]`.
  - `DataTable<T>({ columns: { key: string; header: string; cell: (row: T) => ReactNode }[]; rows: T[]; isLoading: boolean; empty: ReactNode; onRowClick?: (row: T) => void })`
  - `StatusBadge({ status: UserStatus })`: active → success colours, pending → warning, inactive → neutral, always with a text label.

- [ ] **Step 1: Write the failing test.**

```ts
expect(userFormSchema.safeParse({ email: "a@b.co", full_name: "A", role: "faculty" }).success).toBe(true);
expect(userFormSchema.safeParse({ email: "nope", full_name: "A", role: "faculty" }).success).toBe(false);
expect(userFormSchema.safeParse({ email: "a@b.co", full_name: "A", role: "super_admin" }).success).toBe(false);
expect(apiErrorToFieldErrors(new ApiError(400, { detail: "A user with this email already exists." })))
  .toEqual({ form: "A user with this email already exists.", fields: {} });
expect(apiErrorToFieldErrors(new ApiError(400, { email: ["Enter a valid email address."] })))
  .toEqual({ fields: { email: "Enter a valid email address." } });
```
(If the `ApiError` constructor from Task 6 has a different signature, use that one; the test follows Task 6.)

- [ ] **Step 2: Run the test to verify it fails.** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Page header:** "Users" title, an "Audit log" link (to `/admin/audit-log`) and a "Create user" button.
  - **Filters:** `SearchBar` (300 ms debounce), role select, status select.
  - **Table:** Name, Email, Role, Status, Phone; clicking a row opens `/admin/users/[id]`. `Pagination` sits below it.
  - **Create modal:** after success it switches to a "User created" view showing the activation link with a Copy button and the warning "This link is shown only once. Share it with the user." Closing it refreshes the list.
  - **Errors:** server errors appear on the form via `apiErrorToFieldErrors`.
- [ ] **Step 4: Run the tests to verify they pass.** Run `npm test && npx tsc --noEmit && npm run lint`, then a manual check: create a user as the demo admin and see the link.
- [ ] **Step 5: Commit.** `git commit -m "frontend: users list with filters and create-user modal"`

---

### Task 15: User detail page (edit, account actions, login history)

**Files:**
- Create: `frontend/app/admin/users/[id]/page.tsx`, `frontend/app/admin/users/[id]/LoginHistoryTab.tsx`
- Modify: `frontend/services/admin-users.ts`, `frontend/messages/en.json`

**Interfaces:**
- Consumes: `userFormSchema`, `apiErrorToFieldErrors`, `DataTable`, `StatusBadge`, `Modal` (Task 14); `useMe` (Task 7).
- Produces: `useSchoolUser(id: number)`, `useUpdateUser(id)`, `useUserAction(id, action: "activate" | "deactivate" | "reset-password")`, `useLoginHistory(id, page)`. Every mutation invalidates `["admin-users"]`.

- [ ] **Step 1: Implement the page.**
  - **Header:** name, `StatusBadge`, role.
  - **Tabs:**
    - **Details:** the edit form (same schema), with a Save button that's disabled until something changes.
    - **Login history:** table of Time, Result (Success/Failed badge), IP address, Browser; paginated.
  - **Actions:**
    - Deactivate, or Activate when inactive, with a confirm modal.
    - Reset password, with a confirm modal that then shows the new link exactly like the create modal.
  - **When `me.id === user.id`:** hide Deactivate and disable the Role field.
  - **Errors:** 404 shows `EmptyState` "User not found". Rule errors (`detail`) appear as an inline alert.
- [ ] **Step 2: Verify.** Run `npx tsc --noEmit && npm run lint && npm run build`, then a manual check: edit a phone number, deactivate and reactivate, reset a password, view login history. Expected: all pass, and each action updates the badge without a page reload.
- [ ] **Step 3: Commit.** `git commit -m "frontend: user detail page with edit, account actions and login history"`

---

### Task 16: Activation page, audit log page, dashboard counts

**Files:**
- Create: `frontend/app/activate/page.tsx`, `frontend/app/admin/audit-log/page.tsx`, `frontend/components/StatCard.tsx`
- Modify: `frontend/app/admin/page.tsx`, `frontend/services/auth.ts` (add `activateAccount`), `frontend/services/admin-users.ts` (add `useAuditLogs`, `useDashboardSummary`), `frontend/messages/en.json`
- Test: `frontend/lib/audit-format.test.ts` (with `frontend/lib/audit-format.ts`)

**Interfaces:**
- Produces:
  - `activateAccount(uid: string, token: string, password: string): Promise<void>`
  - `useAuditLogs(params: { action?: string; user?: number; page?: number })`, `useDashboardSummary()`
  - `StatCard({ label: string; value: number | undefined; icon: LucideIcon })`
  - `formatChanges(changes: Record<string, [unknown, unknown]>): string`
    - `"full_name: Old → New; role: faculty → finance"`
    - `null`/empty values render as `—`

- [ ] **Step 1: Write the failing test.**

```ts
expect(formatChanges({ full_name: ["Old", "New"], role: ["faculty", "finance"] })).toBe("full_name: Old → New; role: faculty → finance");
expect(formatChanges({ email: [null, "a@b.co"] })).toBe("email: — → a@b.co");
expect(formatChanges({})).toBe("");
```

- [ ] **Step 2: Run the test to verify it fails.** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Activate page:** reads `uid` and `token` from the URL, shows password and confirm fields (Zod: at least 8 characters, must match), and calls `ensureCsrf()` then `activateAccount`.
    - On success: "Your account is ready", with a link to `/login`.
    - On a `detail` error: "This link is invalid or has expired. Ask your school admin for a new one."
    - Server `password` messages appear under the field.
  - **Audit log page:** table of Time, Actor, Action (translated label from `audit.actions.<value>`), Target, Changes (`formatChanges`); action filter select; pagination.
  - **Dashboard:** three `StatCard`s (Total students, Total teachers, Total staff) above the welcome text.
- [ ] **Step 4: Run the tests to verify they pass.** `npm test && npx tsc --noEmit && npm run lint && npm run build`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "frontend: activation page, audit log page and dashboard counts"`

---

### Task 17: User management end-to-end tests, PR 2

**Files:**
- Create: `frontend/e2e/user-management.spec.ts`

- [ ] **Step 1: Write the e2e tests.** Use a unique email per run (`e2e-${Date.now()}@demo.zeeqwat.test`).
  - `admin creates a user who activates and logs in`:
    - the admin creates a faculty user and reads the link from the modal
    - in a new browser context, opens the link and sets `E2e-pass-2026!`
    - logs in and lands on `/faculty`
  - `deactivated user cannot log in`:
    - the admin opens that user and deactivates them
    - the login attempt shows "Invalid email or password."
  - `admin search finds the user and the audit log shows the creation`
  - `dashboard shows the seeded counts`: students "12", teachers "4" on a freshly seeded database. If the count is higher because earlier runs created users, assert it's at least 12.
  - `north admin cannot see demo users`: logged in as `admin@north.zeeqwat.test`, searching "student1" finds no rows.
- [ ] **Step 2: Run them.** With both servers running: `npm run e2e`. Expected: all specs pass (foundation and user management).
- [ ] **Step 3: Full check.** Backend `pytest`, plus frontend `npm test && npx tsc --noEmit && npm run lint && npm run build && npm run e2e`. Expected: all green.
- [ ] **Step 4: Commit and push the task branch.** `git add frontend/e2e && git commit -m "test: user management end-to-end tests" && git push -u origin admin/user-management`
- [ ] **Step 5: Open PR 2 once PR 1 is merged.**

```bash
git checkout dev/admin && git pull && git pull origin main
git merge admin/user-management && git push
gh pr create --base main --head dev/admin --title "Admin: user management, activation links, audit log, dashboard counts" --body "<summary, screenshots, test results; ends with the Claude Code line>"
```
Don't merge; the Git lead decides after review.
