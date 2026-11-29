@echo off
setlocal EnableExtensions

set "APP_VERSION=0.2.0"
set "PROJ_DIR=%~dp0"
if "%PROJ_DIR:~-1%"=="\" set "PROJ_DIR=%PROJ_DIR:~0,-1%"
set "SLN_FILE=%PROJ_DIR%\HaiwellCustomLibraryManager.sln"
set "SRC_DIR=%PROJ_DIR%\src"
set "OUT_DIR=%SRC_DIR%\bin\Release\net472"
set "EXE_FILE=%OUT_DIR%\HaiwellCustomLibraryManager.exe"
set "ASSETS_DIR=%SRC_DIR%\library"
set "PUBLISH_DIR=%PROJ_DIR%\publish"
set "PORTABLE_DIR=%PUBLISH_DIR%\publish_output"
set "NSI_FILE=%SRC_DIR%\installer.nsi"
set "SETUP_EXE=%PUBLISH_DIR%\setupHaiwellCustomLibraryv%APP_VERSION%.exe"

:menu
cls
echo ============================================================================
echo   Haiwell Custom Library v%APP_VERSION% - Run / Build Portable / Create Installer
echo ============================================================================
echo.
echo   [1] Run Application
echo   [2] Build Portable Version (.\publish\publish_output)
echo   [3] Create NSIS Installer (.\publish\setupHaiwellCustomLibraryv%APP_VERSION%.exe)
echo   [4] Exit
echo.
set "CHOICE="
set /p "CHOICE=Select option [1-4]: "

if "%CHOICE%"=="1" goto :do_run
if "%CHOICE%"=="2" goto :do_build_portable
if "%CHOICE%"=="3" goto :do_create_installer
if "%CHOICE%"=="4" goto :do_exit

echo.
echo [ERROR] Invalid choice. Please enter 1, 2, 3, or 4.
echo.
pause
goto :menu

:find_msbuild
set "MSBUILD_EXE="
if exist "C:\Program Files\Microsoft Visual Studio\18\Professional\MSBuild\Current\Bin\amd64\MSBuild.exe" set "MSBUILD_EXE=C:\Program Files\Microsoft Visual Studio\18\Professional\MSBuild\Current\Bin\amd64\MSBuild.exe"
if not defined MSBUILD_EXE if exist "C:\Program Files\Microsoft Visual Studio\2022\Professional\MSBuild\Current\Bin\amd64\MSBuild.exe" set "MSBUILD_EXE=C:\Program Files\Microsoft Visual Studio\2022\Professional\MSBuild\Current\Bin\amd64\MSBuild.exe"
if not defined MSBUILD_EXE if exist "C:\Program Files\Microsoft Visual Studio\2022\Community\MSBuild\Current\Bin\amd64\MSBuild.exe" set "MSBUILD_EXE=C:\Program Files\Microsoft Visual Studio\2022\Community\MSBuild\Current\Bin\amd64\MSBuild.exe"
if not defined MSBUILD_EXE if exist "C:\Program Files\Microsoft Visual Studio\2022\Enterprise\MSBuild\Current\Bin\amd64\MSBuild.exe" set "MSBUILD_EXE=C:\Program Files\Microsoft Visual Studio\2022\Enterprise\MSBuild\Current\Bin\amd64\MSBuild.exe"
if not defined MSBUILD_EXE if exist "C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\amd64\MSBuild.exe" set "MSBUILD_EXE=C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\amd64\MSBuild.exe"
if not defined MSBUILD_EXE (
  for /f "delims=" %%I in ('where msbuild 2^>nul') do if not defined MSBUILD_EXE set "MSBUILD_EXE=%%I"
)
exit /b 0

:find_nsis
set "MAKENSIS_EXE="
if exist "C:\Program Files (x86)\NSIS\makensis.exe" set "MAKENSIS_EXE=C:\Program Files (x86)\NSIS\makensis.exe"
if not defined MAKENSIS_EXE if exist "C:\Program Files\NSIS\makensis.exe" set "MAKENSIS_EXE=C:\Program Files\NSIS\makensis.exe"
if not defined MAKENSIS_EXE (
  for /f "delims=" %%I in ('where makensis 2^>nul') do if not defined MAKENSIS_EXE set "MAKENSIS_EXE=%%I"
)
exit /b 0

:compile_release
if not exist "%SLN_FILE%" goto :err_sln_missing
if not exist "%ASSETS_DIR%" goto :err_assets_missing
call :ensure_node_modules
if not %errorlevel%==0 exit /b 1
call :find_msbuild
if not defined MSBUILD_EXE goto :try_dotnet_build

echo [BUILD] Compiling Release using MSBuild...
"%MSBUILD_EXE%" "%SLN_FILE%" /t:Restore,Build /p:Configuration=Release /v:minimal
if not %errorlevel%==0 goto :err_build_failed
goto :ensure_node_modules
if not exist "%ASSETS_DIR%\MysqlClient\node_modules\mysql2" call :npm_install_dir "%ASSETS_DIR%\MysqlClient"
if not %errorlevel%==0 exit /b 1
if not exist "%ASSETS_DIR%\PGSqlClient\node_modules\pg" call :npm_install_dir "%ASSETS_DIR%\PGSqlClient"
if not %errorlevel%==0 exit /b 1
if not exist "%ASSETS_DIR%\SQL Server\node_modules\mssql" call :npm_install_dir "%ASSETS_DIR%\SQL Server"
if not %errorlevel%==0 exit /b 1
exit /b 0

:npm_install_dir
set "NPM_TARGET=%~1"
where npm >nul 2>&1
if not %errorlevel%==0 goto :err_npm_missing
echo [NPM] Installing dependencies in "%NPM_TARGET%"...
pushd "%NPM_TARGET%"
call npm install --omit=dev
set "NPM_ERR=%errorlevel%"
popd
if not "%NPM_ERR%"=="0" goto :err_npm_failed
exit /b 0

:copy_assets_to_out

:try_dotnet_build
where dotnet >nul 2>&1
if not %errorlevel%==0 goto :err_no_build_tool
echo [BUILD] Compiling Release using dotnet CLI...
dotnet build "%SLN_FILE%" -c Release
if not %errorlevel%==0 goto :err_build_failed

:ensure_node_modules
if not exist "%ASSETS_DIR%\MysqlClient\node_modules\mysql2" call :npm_install_dir "%ASSETS_DIR%\MysqlClient"
if not %errorlevel%==0 exit /b 1
if not exist "%ASSETS_DIR%\PGSqlClient\node_modules\pg" call :npm_install_dir "%ASSETS_DIR%\PGSqlClient"
if not %errorlevel%==0 exit /b 1
if not exist "%ASSETS_DIR%\SQL Server\node_modules\mssql" call :npm_install_dir "%ASSETS_DIR%\SQL Server"
if not %errorlevel%==0 exit /b 1
exit /b 0

:npm_install_dir
set "NPM_TARGET=%~1"
where npm >nul 2>&1
if not %errorlevel%==0 goto :err_npm_missing
echo [NPM] Installing dependencies in "%NPM_TARGET%"...
pushd "%NPM_TARGET%"
call npm install --omit=dev
set "NPM_ERR=%errorlevel%"
popd
if not "%NPM_ERR%"=="0" goto :err_npm_failed
exit /b 0

:copy_assets_to_out
echo [LIBRARY] Syncing library files to "%OUT_DIR%\library"...
robocopy "%ASSETS_DIR%" "%OUT_DIR%\library" /E /NFL /NDL /NJH /NJS /NC /NS >nul
if %errorlevel% GEQ 8 goto :err_copy_failed
exit /b 0

:prepare_portable_dir
if not exist "%PUBLISH_DIR%" mkdir "%PUBLISH_DIR%"
if not %errorlevel%==0 goto :err_mkdir_publish
if not exist "%PORTABLE_DIR%" mkdir "%PORTABLE_DIR%"
if not %errorlevel%==0 goto :err_mkdir_portable
robocopy "%OUT_DIR%" "%PORTABLE_DIR%" /MIR /XD library /NFL /NDL /NJH /NJS /NC /NS >nul
if %errorlevel% GEQ 8 goto :err_copy_failed
if not exist "%PORTABLE_DIR%\library" mkdir "%PORTABLE_DIR%\library"
robocopy "%ASSETS_DIR%" "%PORTABLE_DIR%\library" /MIR /NFL /NDL /NJH /NJS /NC /NS >nul
if %errorlevel% GEQ 8 goto :err_copy_failed
exit /b 0

:do_run
echo.
call :compile_release
if not %errorlevel%==0 goto :end_pause
if not exist "%EXE_FILE%" goto :err_exe_missing

echo [RUN] Starting HaiwellCustomLibraryManager.exe...
start "" "%EXE_FILE%"
if not %errorlevel%==0 goto :err_run_failed
exit /b 0

:do_build_portable
echo.
call :compile_release
if not %errorlevel%==0 goto :end_pause
if not exist "%EXE_FILE%" goto :err_exe_missing

echo [PORTABLE] Preparing portable folder at "%PORTABLE_DIR%"...
call :prepare_portable_dir
if not %errorlevel%==0 goto :end_pause

echo.
echo ============================================================================
echo   SUCCESS! Portable version built at:
echo   "%PORTABLE_DIR%"
echo ============================================================================
exit /b 0

:do_create_installer
echo.
if not exist "%NSI_FILE%" goto :err_nsi_missing
call :find_nsis
if not defined MAKENSIS_EXE goto :err_nsis_missing

call :compile_release
if not %errorlevel%==0 goto :end_pause
if not exist "%EXE_FILE%" goto :err_exe_missing

echo [1/2] Preparing portable payload at "%PORTABLE_DIR%"...
call :prepare_portable_dir
if not %errorlevel%==0 goto :end_pause

echo [2/2] Compiling NSIS installer...
if exist "%PUBLISH_DIR%\setupHaiwellCustomLibraryv*.exe" del /F /Q "%PUBLISH_DIR%\setupHaiwellCustomLibraryv*.exe"
if exist "%PUBLISH_DIR%\setupHaiwellCustomLibraryv*.exe" goto :err_setup_locked
pushd "%PROJ_DIR%"
"%MAKENSIS_EXE%" /NOCD "%NSI_FILE%"
set "NSIS_ERR=%errorlevel%"
popd
if not "%NSIS_ERR%"=="0" goto :err_nsis_failed

echo.
echo ============================================================================
echo   SUCCESS! NSIS Installer created at:
echo   "%SETUP_EXE%"
echo ============================================================================
exit /b 0

:do_exit
exit /b 0

:err_sln_missing
echo [ERROR] Solution file not found: "%SLN_FILE%"
goto :end_pause

:err_nsi_missing
echo [ERROR] NSIS script not found: "%NSI_FILE%"
goto :end_pause

:err_assets_missing
echo [ERROR] Assets folder not found: "%ASSETS_DIR%"
goto :end_pause

:err_no_build_tool
echo [ERROR] Neither MSBuild.exe nor dotnet CLI was found on this machine.
goto :end_pause

:err_nsis_missing
echo [ERROR] NSIS makensis.exe was not found. Please install NSIS first.
goto :end_pause

:err_build_failed
echo [ERROR] Build failed. Make sure HaiwellCustomLibraryManager.exe is closed.
goto :end_pause

:err_copy_failed
echo [ERROR] Failed to copy files using robocopy.
goto :end_pause

:err_exe_missing
echo [ERROR] Executable not found after build: "%EXE_FILE%"
goto :end_pause

:err_run_failed
echo [ERROR] Failed to launch HaiwellCustomLibraryManager.exe.
goto :end_pause

:err_mkdir_publish
echo [ERROR] Failed to create publish folder: "%PUBLISH_DIR%"
goto :end_pause

:err_clean_portable
echo [ERROR] Failed to clean existing portable folder: "%PORTABLE_DIR%"
goto :end_pause

:err_mkdir_portable
echo [ERROR] Failed to create portable folder: "%PORTABLE_DIR%"
goto :end_pause

:err_nsis_failed
echo [ERROR] NSIS compilation failed. Check installer.nsi output above.
goto :end_pause

:err_setup_locked
echo [ERROR] Cannot overwrite existing installer because it is currently open or locked.
echo         Please close any running setup window and try again.
goto :end_pause

:err_npm_missing
echo [ERROR] node_modules is missing and npm was not found on this machine.
echo         Please install Node.js or restore node_modules inside src\library.
goto :end_pause

:err_npm_failed
echo [ERROR] npm install failed inside "%NPM_TARGET%".
goto :end_pause

:end_pause
echo.
pause
exit /b 1
