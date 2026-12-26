# Django admin is only a stand-in until the owning module has its own screens.
from django.contrib import admin

from .models import Guardian, Student

admin.site.register([Guardian, Student])
