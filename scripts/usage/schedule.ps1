# Runs the AI usage sync every five minutes on Windows, without a window.
#   pwsh scripts/usage/schedule.ps1           # add or update the task
#   pwsh scripts/usage/schedule.ps1 -Remove   # take it away again
param([switch]$Remove)
$ErrorActionPreference = 'Stop'

$name = 'Personal website usage sync'
if ($Remove) {
  Unregister-ScheduledTask -TaskName $name -Confirm:$false
  return
}

$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$bun = (Get-Command bun.exe -CommandType Application | Select-Object -First 1).Source
$log = "$HOME\.local\share\personal-website-usage\sync.log"

# conhost --headless keeps the console window from flashing up on every run.
$run = "/d /c `"`"$bun`" scripts\sync-ai-usage.ts > `"$log`" 2>&1`""
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless cmd.exe $run" -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
"Scheduled '$name' every five minutes. The last run is logged in $log"
