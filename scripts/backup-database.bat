@echo off
REM Complete logical export, outside the repository. No automatic backup deletion.
node "%~dp0recovery\create-backup.mjs" %*
exit /b %errorlevel%
