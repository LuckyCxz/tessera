Unicode true
!include MUI2.nsh
Name "Tessera"
OutFile "..\release\Tessera-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\Tessera"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Tessera"
!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Tessera.exe"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section
  ; WebView2 ships with Windows 11 and most of Windows 10.
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $0 == ""
    MessageBox MB_YESNO|MB_ICONINFORMATION "Tessera needs Microsoft Edge WebView2, which was not found on this PC.$\r$\n$\r$\nOpen Microsoft's download page?" IDNO +2
    ExecShell open "https://developer.microsoft.com/microsoft-edge/webview2/"
  ${EndIf}
  SetOutPath "$INSTDIR"
  ClearErrors
  File "..\release\windows\Tessera.exe"
  File "..\release\windows\WebView2Loader.dll"
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "Tessera is still running. Quit it from the tray icon, then run this installer again."
    Abort
  ${EndIf}
  CreateShortcut "$SMPROGRAMS\Tessera.lnk" "$INSTDIR\Tessera.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "Tessera"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\Tessera.exe"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
SectionEnd

Section Uninstall
  Delete "$INSTDIR\Tessera.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Tessera.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Tessera"
  DeleteRegKey HKCU "Software\Classes\AppUserModelId\app.tessera.desktop"
  DeleteRegKey HKCU "${UNINST}"
  MessageBox MB_YESNO|MB_DEFBUTTON2 "Also delete your Tessera data (notes, tasks, themes, wallpapers)? This cannot be undone." /SD IDNO IDNO +2
    RMDir /r "$LOCALAPPDATA\app.tessera.desktop"
SectionEnd
