"""Simulates what the Admin and Students portals will do. Development only; there is no URL for this."""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.assignments.models import Assignment, Submission
from apps.examinations.models import MarkSheet
from apps.examinations.services import admin_move_sheet
from apps.integration.decisions import decide
from apps.integration.directory import Teacher, lessons, notify, roster
from apps.integration.errors import ApiError
from apps.integration.models import Message, Notice, ReviewRequest, StaffMember, Substitution


class Command(BaseCommand):
    help = (
        "Simulate Admin decisions: list | approve ID | reject ID | publish ID | reply ID | hand-in ID | ..."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "action",
            choices=[
                "list",
                "approve",
                "reject",
                "publish",
                "reply",
                "hand-in",
                "activation-link",
                "deactivate",
            ],
        )
        parser.add_argument(
            "target", nargs="?", help="an ID from `list`, or an e-mail for the account actions"
        )
        parser.add_argument("--note", default="")
        parser.add_argument("--substitute", help="email who covers the lessons when approving leave")

    def handle(self, *args, action, target, note, substitute, **options):
        if not settings.DEBUG:
            raise CommandError("dev_admin only runs in development.")
        if action != "list" and not target:
            raise CommandError("Give an ID (run `manage.py dev_admin list`) or an e-mail.")
        try:
            getattr(self, action.replace("-", "_"))(target, note, substitute)
        except ApiError as error:
            raise CommandError(f"Refused: {error.code}") from error

    def list(self, *_):
        for row in ReviewRequest.objects.filter(status="pending").select_related("staff"):
            self.stdout.write(f"{row.pk}  request  {row.kind}  {row.staff.staff_code}")
        for row in MarkSheet.objects.filter(status__in=("submitted", "approved")).select_related(
            "updated_by"
        ):
            self.stdout.write(f"{row.pk}  marks    {row.status}  {row.updated_by.staff_code}")
        for row in Notice.objects.filter(status="pending").select_related("author"):
            self.stdout.write(f"{row.pk}  notice   {row.author.staff_code}")
        for row in Message.objects.filter(status="pending").select_related("thread__staff"):
            self.stdout.write(f"{row.pk}  message  {row.thread.channel}  {row.thread.staff.staff_code}")

    @transaction.atomic
    def approve(self, pk, note, substitute):
        self.resolve(pk, True, note)
        if substitute:
            row = ReviewRequest.objects.select_related("staff__school").get(pk=pk, kind="leave")
            cover = StaffMember.objects.get(user__email=substitute, school=row.school)
            span = [
                timezone.datetime.fromisoformat(row.payload[key]).date() for key in ("starts_on", "ends_on")
            ]
            for lesson in lessons(Teacher(row.staff), *span):
                if lesson.role == "own":
                    Substitution.objects.create(
                        school=row.school, slot=lesson.slot, date=lesson.date, staff=cover, note="Leave cover"
                    )

    def reject(self, pk, note, _):
        self.resolve(pk, False, note)

    @transaction.atomic
    def resolve(self, pk, ok, note):
        if ReviewRequest.objects.filter(pk=pk).exists():
            decide(pk, ok, note)
        elif MarkSheet.objects.filter(pk=pk).exists():
            admin_move_sheet(pk, MarkSheet.APPROVED if ok else MarkSheet.RETURNED, note)
        elif notice := Notice.objects.filter(pk=pk, status="pending").first():
            notice.status, notice.decision_note = ("published" if ok else "rejected"), note
            notice.published_at = timezone.now() if ok else None
            notice.save()
            notify(notice.author, f"notice_{notice.status}", "/faculty/announcements")
        elif message := Message.objects.filter(pk=pk, status="pending").first():
            message.status = "sent" if ok else "rejected"
            message.save()
            notify(message.thread.staff, f"message_{message.status}", "/faculty/messages")
        else:
            raise CommandError("Nothing is waiting under that ID.")
        self.stdout.write(self.style.SUCCESS("Approved." if ok else "Rejected."))

    def publish(self, pk, note, _):
        admin_move_sheet(pk, MarkSheet.PUBLISHED, note)
        self.stdout.write(self.style.SUCCESS("Results published."))

    def reply(self, pk, note, _):
        """Answer a sent message as its recipient."""
        message = Message.objects.select_related("thread__staff__user").get(
            pk=pk, sender="teacher", status="sent"
        )
        thread = message.thread
        Message.objects.create(
            school=thread.school, thread=thread, sender=thread.channel, body=note or "Thank you."
        )
        notify(thread.staff, "message_received", "/faculty/messages")
        self.stdout.write(self.style.SUCCESS("Reply added."))

    def hand_in(self, pk, note, _):
        """Hand in work for every student who has not done so yet."""
        row = Assignment.objects.select_related("class_section__school").get(pk=pk, status="published")
        done = set(row.submissions.values_list("student_id", flat=True))
        students = [s for s in roster(row.class_section, timezone.localdate()) if s.pk not in done]
        Submission.objects.bulk_create(
            Submission(
                school=row.school,
                assignment=row,
                student=s,
                text=note or "Demo answer.",
                submitted_at=timezone.now(),
            )
            for s in students
        )
        self.stdout.write(self.style.SUCCESS(f"{len(students)} students handed in work."))

    def deactivate(self, email, *_):
        StaffMember.objects.filter(user__email=email).update(status=StaffMember.INACTIVE)
        self.stdout.write(self.style.SUCCESS(f"{email} can no longer use the Faculty portal."))
