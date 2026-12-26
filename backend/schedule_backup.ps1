# Makes a backup every day at 18:00, or as soon as the computer is on again. Run once on the computer that holds the data.
# To stop it:  Unregister-ScheduledTask -TaskName "ZeeQwat daily backup"
$here = $PSScriptRoot
$action = New-ScheduledTaskAction -Execute "$here\.venv\Scripts\pythonw.exe" -Argument 'manage.py backup' -WorkingDirectory $here
$when = New-ScheduledTaskTrigger -Daily -At 18:00
$rules = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName "ZeeQwat daily backup" -Action $action -Trigger $when -Settings $rules -Force -ErrorAction Stop | Out-Null
"The daily backup is set for 18:00."
