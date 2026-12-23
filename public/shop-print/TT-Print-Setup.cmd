@echo off
rem Puts TT Print on this computer, for this Windows user only. Run it on the computer that has the printer.
setlocal
set "NET=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319"
set "GAC=%WINDIR%\Microsoft.NET\assembly\GAC_MSIL"
set "META=%WINDIR%\System32\WinMetadata"
set "DIR=%LOCALAPPDATA%\TTPrint"
if not "%TTPRINT_BUILD%"=="" set "DIR=%TTPRINT_BUILD%"
if not exist "%DIR%" mkdir "%DIR%"
if exist "%~dp0TTPrint.cs" (copy /y "%~dp0TTPrint.cs" "%DIR%\TTPrint.cs" >nul) else (curl.exe -fsS -o "%DIR%\TTPrint.cs" https://ttconstruction.in/shop-print/TTPrint.cs || goto bad)
if "%TTPRINT_BUILD%"=="" taskkill /f /im TTPrint.exe >nul 2>nul
"%NET%\csc.exe" /nologo /target:winexe /platform:x64 /optimize /out:"%DIR%\TTPrint.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Management.dll /r:"%NET%\System.Runtime.WindowsRuntime.dll" /r:"%GAC%\System.Runtime\v4.0_4.0.0.0__b03f5f7f11d50a3a\System.Runtime.dll" /r:"%GAC%\System.Threading.Tasks\v4.0_4.0.0.0__b03f5f7f11d50a3a\System.Threading.Tasks.dll" /r:"%META%\Windows.Foundation.winmd" /r:"%META%\Windows.Storage.winmd" /r:"%META%\Windows.Data.winmd" "%DIR%\TTPrint.cs"
if errorlevel 1 goto bad
if not "%TTPRINT_BUILD%"=="" exit /b 0
"%DIR%\TTPrint.exe" /install
if errorlevel 1 goto bad
start "" "%DIR%\TTPrint.exe" /run
echo.
echo Done. Now go back to the website and press "Connect this computer".
if not "%1"=="/quiet" pause
exit /b 0
:bad
echo It did not work. Please send a photo of this window.
if not "%1"=="/quiet" pause
exit /b 1
