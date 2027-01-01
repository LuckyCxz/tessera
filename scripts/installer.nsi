Unicode true
!include MUI2.nsh
!include FileFunc.nsh
Name "Tessera"
OutFile "..\release\Tessera-Setup.exe"
Var Updating
InstallDir "$LOCALAPPDATA\Programs\Tessera"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Tessera"
!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Tessera.exe"
!insertmacro MUI_PAGE_LICENSE "..\TERMS.md"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  StrCpy $Updating 0
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/UPDATE" $1
  ${IfNot} ${Errors}
    StrCpy $Updating 1
  ${EndIf}
FunctionEnd

; After an update, start Tessera again even if files could not be replaced.
!macro RESTART
  ${If} $Updating == 1
  ${AndIf} ${FileExists} "$INSTDIR\Tessera.exe"
    Exec '"$INSTDIR\Tessera.exe"'
  ${EndIf}
!macroend

Section
  ; WebView2 ships with Windows 11 and most of Windows 10.
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $0 == ""
    MessageBox MB_YESNO|MB_ICONINFORMATION "Tessera needs Microsoft Edge WebView2, which was not found on this PC.$\r$\n$\r$\nOpen Microsoft's download page?" /SD IDNO IDNO +2
    ExecShell open "https://developer.microsoft.com/microsoft-edge/webview2/"
  ${EndIf}
  SetOutPath "$INSTDIR"
  ; Wait up to 20 seconds for a running copy to close.
  ${If} ${FileExists} "$INSTDIR\Tessera.exe"
    StrCpy $2 0
    ${Do}
      ClearErrors
      FileOpen $3 "$INSTDIR\Tessera.exe" a
      ${IfNot} ${Errors}
        FileClose $3
        ${Break}
      ${EndIf}
      Sleep 500
      IntOp $2 $2 + 1
    ${LoopUntil} $2 >= 40
  ${EndIf}
  SetOverwrite try
  ClearErrors
  File "..\release\windows\Tessera.exe"
  File /nonfatal "..\release\windows\WebView2Loader.dll"
  File "/oname=Terms.txt" "..\TERMS.md"
  File "/oname=Privacy.txt" "..\PRIVACY.md"
  File "..\THIRD-PARTY-NOTICES.txt"
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "Tessera is still running. Quit it from the tray icon, then run this installer again." /SD IDOK
    !insertmacro RESTART
    Abort
  ${EndIf}
  CreateShortcut "$SMPROGRAMS\Tessera.lnk" "$INSTDIR\Tessera.exe"
  ; Updates skip this, so a desktop icon that was deleted stays deleted.
  ${If} $Updating == 0
    CreateShortcut "$DESKTOP\Tessera.lnk" "$INSTDIR\Tessera.exe"
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "Tessera"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\Tessera.exe"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  !insertmacro RESTART
SectionEnd

Section Uninstall
  Delete "$INSTDIR\Tessera.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\Terms.txt"
  Delete "$INSTDIR\Privacy.txt"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.txt"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Tessera.lnk"
  Delete "$DESKTOP\Tessera.lnk"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Tessera"
  DeleteRegKey HKCU "Software\Classes\AppUserModelId\app.tessera.desktop"
  DeleteRegKey HKCU "${UNINST}"
  MessageBox MB_YESNO|MB_DEFBUTTON2 "Also delete your Tessera data (notes, tasks, themes, wallpapers)? This cannot be undone." /SD IDNO IDNO +2
    RMDir /r "$LOCALAPPDATA\app.tessera.desktop"
SectionEnd
