# Django admin is where positions and letterheads are set until the Admin portal has a screen for them.
from django.contrib import admin

from .models import FinanceMember, Letterhead

admin.site.register([FinanceMember, Letterhead])
