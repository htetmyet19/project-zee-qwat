from django.apps import AppConfig


class ExaminationsConfig(AppConfig):
    name = "apps.examinations"

    def ready(self):
        from . import services  # noqa: F401  (registers Admin-decision handlers)
