from django.db.models import Count, Q
from rest_framework.response import Response

from apps.integration.api import FacultyView
from apps.integration.directory import class_json, plain, roster, student_json, subject_json
from apps.integration.files import file_json

from . import services
from .models import Assignment, LearningResource, Submission


def assignment_json(teacher, row):
    return {
        "id": row.pk,
        "class": class_json(row.class_section),
        "subject": subject_json(row.subject),
        "title": row.title,
        "instructions": row.instructions,
        "due_at": teacher.stamp(row.due_at),
        "max_points": plain(row.max_points),
        "attachment": file_json(row.attachment),
        "status": row.status,
        "published_at": teacher.stamp(row.published_at),
    }


def submission_json(teacher, row):
    if row is None:
        return None
    return {
        "id": row.pk,
        "text": row.text,
        "file": file_json(row.file),
        "submitted_at": teacher.stamp(row.submitted_at),
        "late": row.submitted_at > row.assignment.due_at,
        "status": row.status,
        "points": plain(row.points),
        "feedback": row.feedback,
    }


class AssignmentsView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        rows = (
            services.visible(Assignment, teacher)
            .select_related("attachment")
            .annotate(
                received=Count("submissions"),
                pending=Count("submissions", filter=Q(submissions__status=Submission.SUBMITTED)),
            )
            .order_by("-created_at")
        )
        return Response(
            [
                {**assignment_json(teacher, row), "received": row.received, "pending": row.pending}
                for row in rows
            ]
        )

    def post(self, request):
        teacher = self.teacher
        return Response(assignment_json(teacher, services.save_assignment(teacher, request.data)), status=201)


class AssignmentView(FacultyView):
    queryset = Assignment.objects.all()

    def get(self, request, pk):
        teacher = self.teacher
        row = services.get_or_404(services.visible(Assignment, teacher), pk)
        handed_in = {
            item.student_id: item for item in row.submissions.select_related("assignment", "file", "student")
        }
        students = roster(row.class_section, teacher.today)
        return Response(
            {
                **assignment_json(teacher, row),
                "students": [
                    {
                        **student_json(student),
                        "submission": submission_json(teacher, handed_in.get(student.pk)),
                    }
                    for student in students
                ],
            }
        )

    def put(self, request, pk):
        teacher = self.teacher
        return Response(assignment_json(teacher, services.save_assignment(teacher, request.data, pk)))


class PublishView(FacultyView):
    queryset = Assignment.objects.all()

    def post(self, request, pk):
        teacher = self.teacher
        return Response(assignment_json(teacher, services.publish_assignment(teacher, pk)))


class GradeView(FacultyView):
    queryset = Submission.objects.all()

    def put(self, request, pk):
        teacher = self.teacher
        return Response(submission_json(teacher, services.grade(teacher, pk, request.data)))


def resource_json(teacher, row):
    return {
        "id": row.pk,
        "class": class_json(row.class_section),
        "subject": subject_json(row.subject),
        "kind": row.kind,
        "title": row.title,
        "body": row.body,
        "url": row.url,
        "file": file_json(row.file),
        "status": row.status,
        "updated_at": teacher.stamp(row.updated_at),
    }


class ResourcesView(FacultyView):
    def get(self, request):
        teacher = self.teacher
        rows = services.visible(LearningResource, teacher).select_related("file").order_by("-updated_at")
        return Response(
            {
                "approved_hosts": teacher.policy.approved_link_hosts,
                "resources": [resource_json(teacher, row) for row in rows],
            }
        )

    def post(self, request):
        teacher = self.teacher
        return Response(resource_json(teacher, services.save_resource(teacher, request.data)), status=201)


class ResourceView(FacultyView):
    queryset = LearningResource.objects.all()

    def put(self, request, pk):
        teacher = self.teacher
        return Response(resource_json(teacher, services.save_resource(teacher, request.data, pk)))

    def delete(self, request, pk):
        """Archive. Nothing is erased."""
        teacher = self.teacher
        return Response(resource_json(teacher, services.archive_resource(teacher, pk)))
