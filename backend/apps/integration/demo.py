"""Fictional development data. Every name, number and mark here is invented.

Builds on the shared `seed_demo` schools and accounts: it adds staff records,
classes, a timetable, exams and so on for the teachers created there.

Dates are relative to the day you seed, so the demo always has a "today".
IDs are derived from names (uuid5), so they stay the same on every reseed.
"""

import datetime as dt
import uuid
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.apps import apps
from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Role, User
from apps.assignments.models import Assignment, LearningResource, Submission
from apps.attendance.models import AttendanceEntry, AttendanceRegister
from apps.examinations.models import Exam, ExamDuty, ExamPaper, MarkEntry, MarkSheet
from apps.schools.models import School

from .models import (
    Allocation,
    ClassSection,
    Enrollment,
    Event,
    EventDuty,
    Guardian,
    LeaveBalance,
    Message,
    MessageThread,
    Notice,
    Notification,
    ReviewRequest,
    SchoolOwned,
    SchoolPolicy,
    StaffAttendance,
    StaffMember,
    StoredFile,
    Student,
    Subject,
    Substitution,
    Term,
    TimetableSlot,
)

SPACE = uuid.UUID("6f1d3c0e-0000-4000-8000-7a6565717761")

STUDENTS = [
    ("Aye Chan", "အေးချမ်း"), ("Hnin Ei", "နှင်းအိ"), ("Kyaw Zin", "ကျော်ဇင်"), ("Min Khant", "မင်းခန့်"),
    ("Su Su", "စုစု"), ("Thiri", "သီရိ"), ("Zaw Lin", "ဇော်လင်း"), ("Ei Mon", "အိမွန်"),
    ("Htet Aung", "ထက်အောင်"), ("May Thu", "မေသူ"), ("Nay Lin", "နေလင်း"), ("Phyu Phyu", "ဖြူဖြူ"),
    ("Khin Lay", "ခင်လေး"), ("Moe Kyaw", "မိုးကျော်"), ("Nilar Oo", "နီလာဦး"), ("Soe Htut", "စိုးထွဋ်"),
    ("Wai Yan", "ဝေယံ"), ("Yadanar", "ရတနာ"), ("Zin Mar", "ဇင်မာ"), ("Pyae Sone", "ပြည့်စုံ"),
    ("Aung Myat", "အောင်မြတ်"), ("Cherry", "ချယ်ရီ"), ("Dwe Dwe", "ဒွေးဒွေး"), ("Hla Hla", "လှလှ"),
]  # fmt: skip
BANDS = [
    {"label": "A", "min_percent": 80},
    {"label": "B", "min_percent": 65},
    {"label": "C", "min_percent": 50},
    {"label": "D", "min_percent": 40},
    {"label": "E", "min_percent": 0},
]
PDF = (
    b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
    b"2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
)


def uid(*parts):
    return uuid.uuid5(SPACE, "/".join(map(str, parts)))


@transaction.atomic
def clear():
    """Delete Faculty data of the two demo schools. Accounts and other schools are not touched."""
    schools = School.objects.filter(code__in=("demo", "north"))
    for model in apps.get_models():
        if issubclass(model, SchoolOwned):
            rows = model.objects.filter(school__in=schools)
            if model is StoredFile:
                for row in rows:
                    row.file.delete(save=False)
            rows._raw_delete(rows.db)  # foreign keys are checked when the transaction ends
    SchoolPolicy.objects.filter(school__in=schools).delete()


class Builder:
    def __init__(self, code, today, **policy):
        self.key, self.today = code, today
        self.school = School.objects.get(code=code)
        self.zone = ZoneInfo(SchoolPolicy.objects.create(school=self.school, **policy).timezone)
        self.student_count = 0

    def add(self, model, name, **values):
        return model.objects.create(pk=uid(self.key, model.__name__, name), school=self.school, **values)

    def day(self, offset):
        return self.today + dt.timedelta(days=offset)

    def moment(self, offset, hour, minute=0):
        return dt.datetime.combine(self.day(offset), dt.time(hour, minute), self.zone)

    def staff(self, email, code, name_my, **values):
        user = User.objects.get(email=email)
        User.objects.filter(pk=user.pk).update(phone="09 555 0100")
        return self.add(
            StaffMember,
            code,
            user=user,
            staff_code=code,
            name_my=name_my,
            joined_on=self.day(-700),
            address="Demo Street, Yangon",
            **values,
        )

    def class_with_students(self, term, grade, section, room, count, start):
        row = self.add(
            ClassSection, f"{term.pk}{grade}{section}", term=term, grade=grade, section=section, room=room
        )
        for index in range(count):
            name_en, name_my = STUDENTS[(start + index) % len(STUDENTS)]
            self.student_count += 1
            code = f"{self.key.upper()}-{self.student_count:04}"
            student = self.add(Student, code, code=code, name_en=name_en, name_my=name_my)
            self.add(Enrollment, code, student=student, class_section=row, joined_on=term.starts_on)
            self.add(
                Guardian,
                code,
                student=student,
                name_en=f"Daw Mya ({name_en})",
                name_my=f"ဒေါ်မြ ({name_my})",
                relation="mother",
                contact_allowed=index != count - 1,  # one guardian per class has opted out
            )
        return row

    def teach(self, staff, section, subject, lessons, weekdays):
        self.add(
            Allocation,
            f"{staff.pk}{section.pk}{subject.pk}",
            staff=staff,
            class_section=section,
            subject=subject,
        )
        for period, starts, ends in lessons:
            for weekday in weekdays:
                self.add(
                    TimetableSlot,
                    f"{section.pk}{weekday}{period}",
                    class_section=section,
                    subject=subject,
                    staff=staff,
                    weekday=weekday,
                    period_no=period,
                    starts=dt.time(*starts),
                    ends=dt.time(*ends),
                    room=section.room,
                )

    def students(self, section):
        return [
            row.student for row in section.enrollments.select_related("student").order_by("student__name_en")
        ]


@transaction.atomic
def build(today=None):
    today = today or timezone.localdate()
    demo_school(today)
    north_school(today)


def demo_school(today):
    b = Builder(
        "demo",
        today,
        attendance_mode="day",
        question_papers_enabled=True,
        leave_balance_enabled=True,
        approved_link_hosts=["wikipedia.org", "khanacademy.org"],
    )
    term = b.add(
        Term, "now", name_en="Second term", name_my="ဒုတိယစာသင်ကာလ", starts_on=b.day(-70), ends_on=b.day(80)
    )
    old = b.add(
        Term, "old", name_en="First term", name_my="ပထမစာသင်ကာလ", starts_on=b.day(-200), ends_on=b.day(-80)
    )
    english = b.add(Subject, "english", name_en="English", name_my="အင်္ဂလိပ်စာ")
    reading = b.add(Subject, "reading", name_en="Reading", name_my="စာဖတ်ချိန်")
    maths = b.add(Subject, "maths", name_en="Maths", name_my="သင်္ချာ")
    science = b.add(Subject, "science", name_en="Science", name_my="သိပ္ပံ")

    hnin = b.staff("teacher1@demo.zeeqwat.test", "T-101", "ဒေါ်နှင်းဝေ", can_submit_question_papers=True)
    min_thu = b.staff("teacher2@demo.zeeqwat.test", "T-102", "ဦးမင်းသူ")
    # teacher3 has left the school. teacher4 has no staff record yet.
    b.staff("teacher3@demo.zeeqwat.test", "T-103", "ဒေါ်အိဖြူ", status=StaffMember.INACTIVE)

    c5a = b.class_with_students(term, 5, "A", "12", 7, 0)
    c5b = b.class_with_students(term, 5, "B", "14", 8, 7)
    c6a = b.class_with_students(term, 6, "A", "9", 9, 15)
    c6b = b.class_with_students(term, 6, "B", "10", 6, 3)
    past = b.class_with_students(old, 4, "A", "3", 5, 10)

    # A real school closes at weekends. This one teaches every day, so the demo works whenever you open it.
    # The north school is closed at weekends and shows the "no classes today" state.
    every_day = range(7)
    b.teach(hnin, c5a, english, [(1, (9, 0), (9, 45))], every_day)
    b.teach(hnin, c5b, english, [(2, (10, 0), (10, 45))], every_day)
    b.teach(hnin, c6a, english, [(4, (13, 0), (13, 45))], every_day)
    b.teach(hnin, c5a, reading, [(5, (14, 0), (14, 45))], every_day)
    b.teach(hnin, past, english, [], every_day)
    b.teach(min_thu, c5a, maths, [(3, (11, 0), (11, 45))], every_day)
    b.teach(min_thu, c6b, science, [(3, (12, 0), (12, 45)), (6, (15, 0), (15, 45))], every_day)

    cover_day = b.day(1)
    b.add(
        Substitution,
        "cover",
        slot=TimetableSlot.objects.get(class_section=c6b, weekday=cover_day.weekday(), period_no=6),
        date=cover_day,
        staff=hnin,
        note="U Min Thu is at a training day",
    )

    # Attendance for the last two weeks. Today is left open on purpose.
    for section, teacher in ((c5a, hnin), (c5b, hnin), (c6a, hnin), (c6b, min_thu)):
        students = b.students(section)
        for offset in range(-14, 0):
            register = b.add(
                AttendanceRegister,
                f"{section.pk}{offset}",
                class_section=section,
                date=b.day(offset),
                submitted_by=teacher,
            )
            AttendanceEntry.objects.bulk_create(
                AttendanceEntry(
                    pk=uid(register.pk, student.pk),
                    school=b.school,
                    register=register,
                    student=student,
                    status={3: "late", 8: "absent", 13: "excused"}.get(
                        (index * 5 - offset * 3) % 17, "present"
                    ),
                )
                for index, student in enumerate(students)
            )

    # Homework: some to check, some returned, one draft.
    homework = b.add(
        Assignment,
        "homework",
        class_section=c5b,
        subject=english,
        created_by=hnin,
        title="My weekend",
        instructions="Write eight sentences about your weekend. Use the past tense.",
        due_at=b.moment(-1, 16),
        max_points=20,
        status="published",
        published_at=b.moment(-6, 15),
    )
    answers = [
        "I went to the market with my mother. We bought mangoes.",
        "I played football. My team won two goals to one.",
        "I helped my father in the garden and we planted flowers.",
        "I read a book about the sea. It was very long.",
        "We visited my grandmother in Bago. She cooked mohinga.",
        "I stayed at home because it rained all day.",
    ]
    file = StoredFile(
        pk=uid("demo", "file"),
        school=b.school,
        name="my-weekend.pdf",
        content_type="application/pdf",
        size=len(PDF),
    )
    file.file.save(f"{b.school.pk}/{file.pk.hex}.pdf", ContentFile(PDF), save=False)
    file.save()
    for index, (student, text) in enumerate(zip(b.students(c5b), answers, strict=False)):
        returned = index >= 4
        b.add(
            Submission,
            f"homework{index}",
            assignment=homework,
            student=student,
            text=text,
            file=file if index == 0 else None,
            submitted_at=b.moment(-1 if index == 3 else -2, 18),
            status="returned" if returned else "submitted",
            points=15 + index % 3 if returned else None,
            feedback="Good detail. Check your past tense verbs." if returned else "",
            returned_at=b.moment(-1, 19) if returned else None,
        )
    b.add(
        Assignment,
        "draft",
        class_section=c5a,
        subject=english,
        created_by=hnin,
        title="Reading page 24",
        instructions="Read page 24 and answer the five questions.",
        due_at=b.moment(4, 16),
        max_points=10,
    )
    b.add(
        LearningResource,
        "note",
        class_section=c5a,
        subject=english,
        created_by=hnin,
        kind="note",
        title="Past tense verbs",
        body="walk - walked\ngo - went\nsee - saw",
        status="published",
    )

    # Exams. The maximum mark differs by paper, so nothing may assume 50 or 100.
    monthly = b.add(
        Exam,
        "monthly",
        term=term,
        name_en="Monthly test",
        name_my="လပတ်စာမေးပွဲ",
        is_published=True,
        instructions_en="Students bring their own pens. Phones stay in the office.",
        instructions_my="ကျောင်းသားများ ကိုယ်ပိုင်ဘောပင် ယူလာပါ။ ဖုန်းများကို ရုံးခန်းတွင် ထားပါ။",
    )
    final = b.add(
        Exam,
        "final",
        term=term,
        name_en="Term exam",
        name_my="စာသင်ကာလ စာမေးပွဲ",
        is_published=True,
        instructions_en="Be in the room 15 minutes early. Count the papers before and after.",
        instructions_my="၁၅ မိနစ် ကြိုတင်ရောက်ရှိပါ။ မေးခွန်းလွှာများကို မစမီနှင့် ပြီးနောက် ရေတွက်ပါ။",
    )

    def paper(exam, section, subject, offset, max_mark, pass_mark, places=0):
        return b.add(
            ExamPaper,
            f"{exam.pk}{section.pk}{subject.pk}",
            exam=exam,
            class_section=section,
            subject=subject,
            date=b.day(offset),
            starts=dt.time(9),
            ends=dt.time(10, 30),
            room=section.room,
            max_mark=max_mark,
            pass_mark=pass_mark,
            decimal_places=places,
            grade_bands=BANDS,
        )

    open_paper = paper(monthly, c5a, english, -3, 50, 20)
    paper(monthly, c5b, english, -3, 40, 16, places=1)
    done = paper(monthly, c6a, english, -10, 100, 40)
    maths_paper = paper(monthly, c5a, maths, -4, 100, 40)
    upcoming = paper(final, c5a, english, 12, 100, 40)
    guarded = paper(final, c6b, science, 13, 100, 40)
    paper(final, c5b, english, 12, 100, 40)
    b.add(ExamDuty, "duty1", paper=guarded, staff=hnin, role="invigilator")
    b.add(ExamDuty, "duty2", paper=upcoming, staff=min_thu, role="chief_invigilator")

    def sheet(paper, teacher, status, marks):
        row = b.add(
            MarkSheet,
            str(paper.pk),
            paper=paper,
            status=status,
            updated_by=teacher,
            submitted_at=None if status == "draft" else b.moment(-2, 15),
        )
        for student, mark in zip(b.students(paper.class_section), marks, strict=False):
            if mark != "":
                b.add(
                    MarkEntry,
                    f"{row.pk}{student.pk}",
                    sheet=row,
                    student=student,
                    mark=None if mark is None else Decimal(mark),
                    absent=mark is None,
                )

    sheet(open_paper, hnin, "draft", [42, 38, "", 45, "", 40, 33])
    sheet(done, hnin, "published", [84, 78, 71, 0, None, 66, 59, 91, 47])
    sheet(maths_paper, min_thu, "published", [71, 65, 88, 54, 49, 77, 62])

    # Notices, events, notifications.
    b.add(
        Notice,
        "n1",
        title="Parent meeting on Saturday",
        title_my="စနေနေ့ မိဘတွေ့ဆုံပွဲ",
        status="published",
        body="Class teachers please be ready by 8:30.",
        body_my="အတန်းပိုင်ဆရာ၊ ဆရာမများ ၈:၃၀ တွင် အသင့်ရှိပါရန်။",
        published_at=b.moment(-1, 9),
    )
    b.add(
        Notice,
        "n2",
        title="Library is open again",
        title_my="စာကြည့်တိုက် ပြန်ဖွင့်ပါပြီ",
        status="published",
        body="Classes may borrow books from this week.",
        body_my="ဤအပတ်မှစ၍ အတန်းများ စာအုပ်ငှားနိုင်ပါသည်။",
        published_at=b.moment(-4, 9),
    )
    b.add(
        Notice,
        "n3",
        class_section=c5b,
        author=hnin,
        title="Bring your storybook tomorrow",
        status="published",
        body="Please bring one storybook for reading time.",
        published_at=b.moment(-2, 11),
    )
    meeting = b.add(
        Event,
        "meeting",
        title="Parent meeting",
        title_my="မိဘတွေ့ဆုံပွဲ",
        place="Main hall",
        place_my="ခန်းမကြီး",
        starts_on=b.day(5),
        ends_on=b.day(5),
    )
    b.add(
        Event,
        "sports",
        title="Sports days",
        title_my="အားကစားပွဲတော်",
        place="School field",
        place_my="ကျောင်းကွင်း",
        starts_on=b.day(20),
        ends_on=b.day(22),
    )
    b.add(EventDuty, "d1", event=meeting, staff=hnin, duty="Welcome desk", duty_my="ဧည့်ကြိုစားပွဲ")

    # Own attendance and leave.
    for offset in range(-12, 0):
        b.add(
            StaffAttendance,
            str(offset),
            staff=hnin,
            date=b.day(offset),
            status="late" if offset == -5 else "present",
            checked_in=dt.time(8, 50) if offset == -5 else dt.time(8, 20),
        )
    for leave_type, allowed, used in (("casual", 10, 2), ("medical", 30, 0), ("earned", 10, 0)):
        b.add(
            LeaveBalance, leave_type, staff=hnin, leave_type=leave_type, days_allowed=allowed, days_used=used
        )
    leave_day = b.day(9)
    b.add(
        ReviewRequest,
        "leave",
        staff=hnin,
        kind="leave",
        reason="Family event",
        status="approved",
        payload={"leave_type": "casual", "starts_on": str(leave_day), "ends_on": str(leave_day)},
        decision_note="Approved. U Min Thu covers the 9:00 class.",
        decided_at=b.moment(-1, 10),
    )
    b.add(
        Substitution,
        "leave",
        date=leave_day,
        staff=min_thu,
        note="Leave cover",
        slot=TimetableSlot.objects.get(class_section=c5a, weekday=leave_day.weekday(), period_no=1),
    )
    b.add(
        Notification,
        "leave",
        staff=hnin,
        code="request_approved",
        params={"kind": "leave"},
        link="/faculty/leave",
    )

    # A question from a student, waiting for a reply.
    student = b.students(c5a)[1]
    thread = b.add(
        MessageThread, "q", staff=hnin, channel="student", student=student, subject="Question about page 24"
    )
    b.add(Message, "q", thread=thread, sender="student", body="Teacher, do we answer in full sentences?")
    b.add(Notification, "q", staff=hnin, code="message_received", link="/faculty/messages")


def north_school(today):
    email = "teacher1@north.zeeqwat.test"
    if not User.objects.filter(email=email).exists():
        # Same demo password as every other seed_demo account.
        shared = User.objects.get(email="teacher1@demo.zeeqwat.test")
        teacher = User(
            email=email, full_name="Daw Nilar", role=Role.FACULTY, school=School.objects.get(code="north")
        )
        teacher.password = shared.password
        teacher.save()
    b = Builder(
        "north",
        today,
        attendance_mode="period",
        notices_need_approval=False,
        messages_need_review=False,
        approved_link_hosts=["wikipedia.org"],
    )
    term = b.add(Term, "now", name_en="Term 2", name_my="စာသင်ကာလ ၂", starts_on=b.day(-60), ends_on=b.day(60))
    science = b.add(Subject, "science", name_en="Science", name_my="သိပ္ပံ")
    nilar = b.staff(email, "S-201", "ဒေါ်နီလာ")
    c7a = b.class_with_students(term, 7, "A", "2", 6, 5)
    b.teach(nilar, c7a, science, [(1, (9, 0), (9, 45)), (3, (11, 0), (11, 45))], range(5))
