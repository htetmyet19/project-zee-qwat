from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env(
    DJANGO_DEBUG=(bool, False),
    DJANGO_ALLOWED_HOSTS=(list, ["localhost", "127.0.0.1"]),
    FRONTEND_URL=(str, "http://localhost:3000"),
    TRUST_X_FORWARDED_FOR=(bool, False),
    POSTGRES_HOST=(str, "localhost"),
    POSTGRES_PORT=(str, "5432"),
    MEDIA_ROOT=(str, ""),
    BACKUP_DIR=(str, ""),
    BACKUP_KEEP=(int, 30),
)
environ.Env.read_env(BASE_DIR.parent / ".env")

SECRET_KEY = env("DJANGO_SECRET_KEY")
DEBUG = env("DJANGO_DEBUG")
ALLOWED_HOSTS = env("DJANGO_ALLOWED_HOSTS")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "apps.schools",
    "apps.accounts",
    "apps.audit",
    "apps.academics",
    "apps.students",
    "apps.faculty",
    "apps.finance",
    "apps.student_portal",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.postgresql",
        "NAME": env("POSTGRES_DB"),
        "USER": env("POSTGRES_USER"),
        "PASSWORD": env("POSTGRES_PASSWORD"),
        "HOST": env("POSTGRES_HOST"),
        "PORT": env("POSTGRES_PORT"),
    }
}

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en"
LANGUAGES = [("en", "English"), ("my", "Burmese")]
TIME_ZONE = "Asia/Yangon"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
# Evidence files are private: only the permission-checked finance download view serves them.
MEDIA_ROOT = Path(env("MEDIA_ROOT") or BASE_DIR / "media")
MAX_UPLOAD_BYTES = 5 * 1024 * 1024
# Outside the project folder, so losing the project does not take the backups with it.
BACKUP_DIR = Path(env("BACKUP_DIR") or Path.home() / "ZeeQwat backups")
BACKUP_KEEP = max(1, env("BACKUP_KEEP"))
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "apps.accounts.authentication.SessionAuthentication401",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
}

FRONTEND_URL = env("FRONTEND_URL")
TRUST_X_FORWARDED_FOR = env("TRUST_X_FORWARDED_FOR")

CSRF_TRUSTED_ORIGINS = [FRONTEND_URL]
CSRF_COOKIE_HTTPONLY = False
SESSION_COOKIE_SAMESITE = "Lax"

EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
DEFAULT_FROM_EMAIL = "ZeeQwat <no-reply@zeeqwat.test>"
PASSWORD_RESET_TIMEOUT = 259200  # 72 hours

SPECTACULAR_SETTINGS = {
    "TITLE": "ZeeQwat API",
    "VERSION": "0.1.0",
    # Two choice sets share the field name "role": every role (read) and the
    # roles a school admin may assign (write). Name both explicitly.
    # "status" is shared too: a user's status (Admin) and a student request's
    # status (Students), so the user one gets its own name.
    "ENUM_NAME_OVERRIDES": {
        "RoleEnum": "apps.accounts.models.Role",
        "SchoolRoleEnum": "apps.accounts.serializers.SCHOOL_ROLE_CHOICES",
        "UserStatusEnum": "apps.accounts.serializers.USER_STATUSES",
        # Two modules have a field called "type".
        "LedgerAccountTypeEnum": "apps.finance.models.Account.TYPES",
        "StudentRequestTypeEnum": "apps.student_portal.models.RequestType",
    },
}
