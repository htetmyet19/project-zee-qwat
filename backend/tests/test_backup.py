import zipfile

import pytest
from django.core.management import CommandError, call_command
from django.db import connection

from apps.schools import backup
from apps.schools.models import School


@pytest.mark.django_db(transaction=True)
def test_backup_is_proved_restored_and_trimmed(settings, tmp_path, monkeypatch):
    settings.BACKUP_DIR, settings.BACKUP_KEEP = tmp_path / "backups", 2
    settings.MEDIA_ROOT = tmp_path / "media"
    (settings.MEDIA_ROOT / "evidence").mkdir(parents=True)
    (settings.MEDIA_ROOT / "evidence" / "bill.png").write_bytes(b"picture")
    School.objects.create(name_en="A", name_my="ကျောင်း")
    settings.BACKUP_DIR.mkdir()
    for day in ("01", "02"):
        (settings.BACKUP_DIR / f"zeeqwat-2020-01-{day}-000000.zip").write_bytes(b"old")
    call_command("backup")
    kept = sorted(p.name for p in settings.BACKUP_DIR.glob("*.zip"))
    assert len(kept) == 2 and kept[0] == "zeeqwat-2020-01-02-000000.zip"
    file = settings.BACKUP_DIR / kept[1]
    assert "OK" in (settings.BACKUP_DIR / "backup.log").read_text()

    name = f"{connection.settings_dict['NAME']}_restored"
    try:
        backup.restore(file, name, tmp_path / "back")
        with backup.connect(name) as new:
            assert new.execute("select name_my from schools_school").fetchall() == [("ကျောင်း",)]
        assert (tmp_path / "back" / "media" / "evidence" / "bill.png").read_bytes() == b"picture"
        with pytest.raises(CommandError, match="already exists"):
            backup.restore(file, name)
    finally:
        backup.drop(name)


@pytest.mark.django_db(transaction=True)
def test_a_failed_backup_is_noticed_and_keeps_the_old_ones(settings, tmp_path, monkeypatch):
    settings.BACKUP_DIR, settings.BACKUP_KEEP = tmp_path, 1
    old = tmp_path / "zeeqwat-2020-01-01-000000.zip"
    old.write_bytes(b"old")
    monkeypatch.setattr(backup, "check", lambda file: (_ for _ in ()).throw(CommandError("cannot be restored")))
    with pytest.raises(CommandError):
        call_command("backup")
    assert old.exists() and [p.suffix for p in tmp_path.iterdir()].count(".zip") == 1 and not list(tmp_path.glob("*.part"))
    assert "FAILED" in (tmp_path / "backup.log").read_text()
