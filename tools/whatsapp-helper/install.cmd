@echo off
rem Puts the TT WhatsApp helper on this computer, for this Windows user only. Double-click to run.
setlocal
set "CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if not exist "%CSC%" set "CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe"
set "DIR=%LOCALAPPDATA%\TTWhatsApp"
if not exist "%DIR%" mkdir "%DIR%"
"%CSC%" /nologo /target:winexe /optimize /out:"%DIR%\TTWhatsApp.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll "%~dp0TTWhatsApp.cs"
if errorlevel 1 goto bad
"%DIR%\TTWhatsApp.exe" /install
if errorlevel 1 goto bad
echo Done. The WhatsApp PDF button now works on this computer.
if not "%1"=="/quiet" pause
exit /b 0
:bad
echo It did not work. Please send a photo of this window.
if not "%1"=="/quiet" pause
exit /b 1
