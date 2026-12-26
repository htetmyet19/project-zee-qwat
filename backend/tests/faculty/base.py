"""Shared test case: the fictional demo data, seeded once per class on a fixed Monday morning."""

import io
import shutil
import tempfile

from django.core.management import call_command
from django.test import TestCase, override_settings
from freezegun import freeze_time
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.integration import demo
from apps.integration.models import ClassSection, Student, Subject

# 09:10 in Yangon on Monday 2 March 2026 (02:40 UTC): the 9:00 lesson is running.
NOW = "2026-03-02 02:40:00"
TODAY = "2026-03-02"
API = "/api/teacher/"


@freeze_time(NOW)
class FacultyTestCase(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.media = tempfile.mkdtemp(prefix="zeeqwat-test-")
        cls.media_override = override_settings(PRIVATE_MEDIA_ROOT=cls.media)
        cls.media_override.enable()
        super().setUpClass()

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        cls.media_override.disable()
        shutil.rmtree(cls.media, ignore_errors=True)

    @classmethod
    def setUpTestData(cls):
        with override_settings(DEBUG=True):
            call_command("seed_demo", stdout=io.StringIO())
        demo.build()

    def setUp(self):
        self.teacher = self.sign_in("teacher1@demo.zeeqwat.test")

    def sign_in(self, email):
        client = APIClient()
        client.force_login(User.objects.get(email=email))
        return client

    def section(self, grade, section):
        return ClassSection.objects.get(grade=grade, section=section)

    def subject(self, name, code="demo"):
        return Subject.objects.get(name_en=name, school__code=code)

    def students(self, section):
        return list(Student.objects.filter(enrollments__class_section=section).order_by("name_en"))

    def call(self, method, path, data=None, client=None, status=200):
        response = getattr(client or self.teacher, method)(f"{API}{path}", data, format="json")
        self.assertEqual(response.status_code, status, getattr(response, "data", None))
        return response.data

    def refused(self, method, path, code, status=400, data=None, client=None):
        body = self.call(method, path, data, client, status)
        self.assertEqual(body["code"], code, body)
        return body
