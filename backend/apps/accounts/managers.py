from django.contrib.auth.base_user import BaseUserManager


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, full_name, password=None, **extra):
        if not email or not email.strip():
            raise ValueError("Email is required")
        email = email.strip().lower()
        user = self.model(email=email, full_name=full_name, **extra)
        if password is None:
            user.set_unusable_password()
        else:
            user.set_password(password)
        user.save(using=self._db)
        return user

    def get_by_natural_key(self, email):
        # authenticate() and the Django admin login look users up here; emails
        # are stored trimmed and lower-cased, so normalise the input the same way.
        return self.get(**{self.model.USERNAME_FIELD: email.strip().lower()})

    def create_superuser(self, email, full_name, password, **extra):
        extra.update(
            role="super_admin",
            school=None,
            is_staff=True,
            is_superuser=True,
            is_active=True,
        )
        return self.create_user(email, full_name, password, **extra)
