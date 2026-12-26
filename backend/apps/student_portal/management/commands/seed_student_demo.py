"""Give the demo student a few requests. Run after `seed_demo`. Development only."""

from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.utils import timezone

from apps.accounts.models import User
from apps.student_portal.models import LeaveReason, RequestStatus, RequestType, StudentRequest
from apps.student_portal.services import review_request, submit_request

STUDENT = "student1@demo.zeeqwat.test"
ADMIN = "admin@demo.zeeqwat.test"


class Command(BaseCommand):
    help = "Create sample student requests for the demo student (development only)."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("seed_student_demo only runs with DEBUG=True.")
        try:
            student = User.objects.get(email=STUDENT)
            admin = User.objects.get(email=ADMIN)
        except User.DoesNotExist as error:
            raise CommandError("Run `manage.py seed_demo` first.") from error

        if StudentRequest.objects.filter(student=student).exists():
            self.stdout.write("The demo student already has requests; nothing changed.")
            return

        today = timezone.localdate()
        approved = submit_request(
            student=student,
            type=RequestType.LEAVE,
            start_date=today - timedelta(days=12),
            end_date=today - timedelta(days=11),
            leave_reason=LeaveReason.FAMILY,
            guardian_informed=True,
            reason="Family event in Mandalay.",
        )
        review_request(
            reviewer=admin,
            request_id=approved.pk,
            decision=RequestStatus.APPROVED,
            note="Approved.",
        )
        rejected = submit_request(
            student=student,
            type=RequestType.ATTENDANCE_CORRECTION,
            start_date=today - timedelta(days=5),
            reason="I was marked late, but I arrived on time.",
        )
        review_request(
            reviewer=admin,
            request_id=rejected.pk,
            decision=RequestStatus.REJECTED,
            note="The gate record shows 8:52.",
        )
        submit_request(
            student=student,
            type=RequestType.DETAILS_CORRECTION,
            reason="Please correct my home address. I will bring the household list.",
        )
        self.stdout.write(self.style.SUCCESS(f"Created 3 sample requests for {STUDENT}."))
