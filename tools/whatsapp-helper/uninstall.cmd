@echo off
rem Removes the TT WhatsApp helper from this computer.
if exist "%LOCALAPPDATA%\TTWhatsApp\TTWhatsApp.exe" "%LOCALAPPDATA%\TTWhatsApp\TTWhatsApp.exe" /uninstall
if exist "%LOCALAPPDATA%\TTWhatsApp" rmdir /s /q "%LOCALAPPDATA%\TTWhatsApp"
echo Removed.
pause
