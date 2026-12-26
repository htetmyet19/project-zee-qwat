# Django admin is only a stand-in until the owning module has its own screens.
from django.contrib import admin

from .models import AcademicYear, Grade

admin.site.register([AcademicYear, Grade])
