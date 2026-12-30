from django.db.models import Count, Q
from rest_framework.response import Response

from apps.teacher_portal.api import FacultyView
from apps.teacher_portal.directory import class_json, plain, roster, stamp, student_json, subject_json
from apps.teacher_portal.files import file_json

from . import services
from .models import Assignment, LearningResource, Submission


def assignment_json(row):
    return {
        "id": str(row.pk),
        "class": class_json(row.section),
        "subject": subject_json(row.subject),
        "title": row.title,
        "instructions": row.instructions,
        "due_at": stamp(row.due_at),
        "max_points": plain(row.max_points),
        "attachment": file_json(row.attachment),
        "status": row.status,
    }


def submission_json(row):
    return {
        "id": str(row.pk),
        "text": row.text,
        "file": file_json(row.file),
        "submitted_at": stamp(row.submitted_at),
        "late": row.submitted_at > row.assignment.due_at,
        "status": row.status,
        "points": plain(row.points),
        "feedback": row.feedback,
    }


class AssignmentsView(FacultyView):
    returns_list = True

    def get(self, request):
        rows = (
            services.visible(Assignment, self.teacher)
            .select_related("section__grade", "subject", "attachment")
            .annotate(
                received=Count("submissions"),
                pending=Count("submissions", filter=Q(submissions__status=Submission.SUBMITTED)),
            )
            .order_by("-created_at")
        )
        return Response(
            [{**assignment_json(row), "received": row.received, "pending": row.pending} for row in rows]
        )

    def post(self, request):
        return Response(assignment_json(services.save_assignment(self.teacher, request.data)), status=201)


class AssignmentView(FacultyView):
    queryset = Assignment.objects.all()

    def get(self, request, pk):
        row = services.get_or_404(services.visible(Assignment, self.teacher), pk)
        handed_in = {
            item.student_id: item for item in row.submissions.select_related("assignment", "file", "student")
        }
        # Work from a student who has since left the class still needs checking.
        students = {student.pk: student for student in roster(row.section)}
        students |= {pk: item.student for pk, item in handed_in.items() if pk not in students}
        return Response(
            {
                **assignment_json(row),
                "students": [
                    {
                        **student_json(student),
                        "submission": submission_json(handed_in[student.pk]) if student.pk in handed_in else None,
                    }
                    for student in students.values()
                ],
            }
        )

    def put(self, request, pk):
        return Response(assignment_json(services.save_assignment(self.teacher, request.data, pk)))


class PublishView(FacultyView):
    queryset = Assignment.objects.all()

    def post(self, request, pk):
        return Response(assignment_json(services.publish_assignment(self.teacher, pk)))


class GradeView(FacultyView):
    queryset = Submission.objects.all()

    def put(self, request, pk):
        return Response(submission_json(services.grade(self.teacher, pk, request.data)))


def resource_json(row):
    return {
        "id": str(row.pk),
        "class": class_json(row.section),
        "subject": subject_json(row.subject),
        "kind": row.kind,
        "title": row.title,
        "body": row.body,
        "url": row.url,
        "file": file_json(row.file),
        "status": row.status,
        "updated_at": stamp(row.updated_at),
    }


class ResourcesView(FacultyView):
    def get(self, request):
        rows = (
            services.visible(LearningResource, self.teacher)
            .select_related("section__grade", "subject", "file")
            .order_by("-updated_at")
        )
        return Response(
            {
                "approved_hosts": services.APPROVED_LINK_HOSTS,
                "resources": [resource_json(row) for row in rows],
            }
        )

    def post(self, request):
        return Response(resource_json(services.save_resource(self.teacher, request.data)), status=201)


class ResourceView(FacultyView):
    queryset = LearningResource.objects.all()

    def put(self, request, pk):
        return Response(resource_json(services.save_resource(self.teacher, request.data, pk)))

    def delete(self, request, pk):
        """Archive. Nothing is erased."""
        return Response(resource_json(services.archive_resource(self.teacher, pk)))
