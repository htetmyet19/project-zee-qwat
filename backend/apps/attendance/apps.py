from django.apps import AppConfig


class AttendanceConfig(AppConfig):
    name = "apps.attendance"

    def ready(self):
        from . import services  # noqa: F401  (registers Admin-decision handlers)
