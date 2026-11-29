; ============================================================================
; NSIS Installer Script - Haiwell Custom Library v0.1 by Ismail Lowkey
; ============================================================================

!include "MUI2.nsh"

!define APP_NAME "Haiwell Custom Library"
!define APP_VERSION "0.3.1"
!define APP_PUBLISHER "Ismail Lowkey"
!define APP_EXE "HaiwellCustomLibraryManager.exe"
!define START_MENU_FOLDER "Haiwell Custom Library"
!define UNINSTALL_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\HaiwellCustomLibrary"

Name "${APP_NAME} v${APP_VERSION}"
OutFile "publish\setupHaiwellCustomLibraryv${APP_VERSION}.exe"
InstallDir "$PROGRAMFILES\${APP_NAME}"
InstallDirRegKey HKLM "Software\${APP_NAME}" "InstallDir"
RequestExecutionLevel admin
SetCompressor /SOLID lzma

; Modern UI Configuration
!define MUI_ABORTWARNING
!define MUI_ICON "src\app.ico"
!define MUI_UNICON "src\app.ico"
!define MUI_WELCOMEPAGE_TITLE "Welcome to ${APP_NAME} v${APP_VERSION} Setup"
!define MUI_WELCOMEPAGE_TEXT "This wizard will guide you through the installation of ${APP_NAME} v${APP_VERSION} by ${APP_PUBLISHER}.$\r$\n$\r$\nClick Next to continue."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${APP_NAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

; Default language: English
!insertmacro MUI_LANGUAGE "English"

Section "MainApplication" SecMain
  SetOutPath "$INSTDIR"
  SetOverwrite on

  ; Auto-remove previous installed files if upgrading/reinstalling
  IfFileExists "$INSTDIR\${APP_EXE}" 0 +3
    DetailPrint "Previous version detected. Overwriting existing installation..."
    RMDir /r "$INSTDIR\library"

  ; Package all files from the portable publish folder
  File /r "publish\publish_output\*.*"

  ; Save installation path and Add/Remove Programs metadata
  WriteRegStr HKLM "Software\${APP_NAME}" "InstallDir" "$INSTDIR"
  WriteRegStr HKLM "${UNINSTALL_REG_KEY}" "DisplayName" "${APP_NAME} v${APP_VERSION}"
  WriteRegStr HKLM "${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "${UNINSTALL_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKLM "${UNINSTALL_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKLM "${UNINSTALL_REG_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegDWORD HKLM "${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINSTALL_REG_KEY}" "NoRepair" 1

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Create Start Menu folder and overwrite shortcuts cleanly
  SetShellVarContext all
  CreateDirectory "$SMPROGRAMS\${START_MENU_FOLDER}"
  Delete "$SMPROGRAMS\${START_MENU_FOLDER}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${START_MENU_FOLDER}\Uninstall ${APP_NAME}.lnk"
  CreateShortCut "$SMPROGRAMS\${START_MENU_FOLDER}\${APP_NAME}.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  CreateShortCut "$SMPROGRAMS\${START_MENU_FOLDER}\Uninstall ${APP_NAME}.lnk" "$INSTDIR\Uninstall.exe"

  ; Notify Windows Shell to refresh shortcut icons
  System::Call 'shell32.dll::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  SetShellVarContext all

  Delete "$SMPROGRAMS\${START_MENU_FOLDER}\${APP_NAME}.lnk"
  Delete "$SMPROGRAMS\${START_MENU_FOLDER}\Uninstall ${APP_NAME}.lnk"
  RMDir "$SMPROGRAMS\${START_MENU_FOLDER}"

  RMDir /r "$INSTDIR"

  DeleteRegKey HKLM "${UNINSTALL_REG_KEY}"
  DeleteRegKey HKLM "Software\${APP_NAME}"
SectionEnd
