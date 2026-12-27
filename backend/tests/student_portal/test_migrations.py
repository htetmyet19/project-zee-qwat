import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

APP = "student_portal"


@pytest.mark.django_db(transaction=True)
def test_old_request_types_are_converted_without_losing_any():
    executor = MigrationExecutor(connection)
    executor.migrate([(APP, "0001_initial")])
    try:
        apps = executor.loader.project_state([(APP, "0001_initial")]).apps
        school = apps.get_model("schools", "School").objects.create(name="S", code="s")
        student = apps.get_model("accounts", "User").objects.create(
            email="s@demo.test", full_name="S", role="student", school=school
        )
        dates = {"start_date": "2026-12-01", "end_date": "2026-12-02"}
        for kind in ("contact_update", "academic_discrepancy", "result_query", "leave"):
            apps.get_model(APP, "StudentRequest").objects.create(
                school=school, student=student, type=kind, reason=kind,
                **(dates if kind == "leave" else {}),
            )
    finally:
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())

    from apps.student_portal.models import StudentRequest

    rows = StudentRequest.objects.order_by("id").values_list("type", "leave_reason", "reason")
    assert list(rows) == [
        ("details_correction", "", "contact_update"),
        ("details_correction", "", "academic_discrepancy"),
        ("result_query", "", "result_query"),
        ("leave", "other", "leave"),
    ]
