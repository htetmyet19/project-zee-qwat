from django.db import models


class School(models.Model):
    name = models.CharField(max_length=200)
    code = models.SlugField(unique=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


# The Timetable slice flips this to True once per-period registers exist.
PERIOD_ATTENDANCE_READY = False


class AttendanceMode(models.TextChoices):
    DAY = "day", "Once a day"
    PERIOD = "period", "Per period"


class SchoolWeek(models.TextChoices):
    MON_FRI = "mon_fri", "Monday to Friday"
    MON_SAT = "mon_sat", "Monday to Saturday"


class SchoolSettings(models.Model):
    """A school's profile and school-wide switches. At most one row per school,
    created on the first save.

    Read it only through ``apps.schools.selectors``, which returns an unsaved row
    with the defaults when the school has none.
    """

    # CASCADE: this row is part of the school's identity; schools with data are already PROTECTed by users and audit logs.
    school = models.OneToOneField(School, on_delete=models.CASCADE, primary_key=True, related_name="+")
    name_my = models.CharField(max_length=200, blank=True)
    address_en = models.CharField(max_length=250, blank=True)
    address_my = models.CharField(max_length=250, blank=True)
    phone = models.CharField(max_length=40, blank=True)
    email = models.EmailField(blank=True)
    attendance_mode = models.CharField(max_length=10, choices=AttendanceMode.choices, default="day")
    school_week = models.CharField(max_length=10, choices=SchoolWeek.choices, default="mon_fri")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = verbose_name_plural = "school settings"

    def __str__(self):
        return self.school.name

    def save(self, *args, **kwargs):
        self.email = self.email.strip().lower()
        super().save(*args, **kwargs)
