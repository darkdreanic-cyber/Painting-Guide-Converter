@echo off
rem Puts a "Brushwork Codex" shortcut on your desktop. It runs "Start Brushwork Codex.cmd"
rem in this folder, which updates the app and starts it. Run this once.
setlocal
set "APP_DIR=%~dp0"
powershell -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$desktop = [Environment]::GetFolderPath('Desktop');" ^
  "$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desktop 'Brushwork Codex.lnk'));" ^
  "$shortcut.TargetPath = Join-Path $env:APP_DIR 'Start Brushwork Codex.cmd';" ^
  "$shortcut.WorkingDirectory = $env:APP_DIR;" ^
  "$shortcut.Description = 'Update and start Brushwork Codex';" ^
  "$shortcut.Save();" ^
  "Write-Host ('Shortcut created: ' + (Join-Path $desktop 'Brushwork Codex.lnk'))"
if errorlevel 1 (
  echo.
  echo The shortcut could not be created. You can make one by hand: right-click
  echo "Start Brushwork Codex.cmd", choose Send to, then Desktop ^(create shortcut^).
)
echo.
pause
