Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor /SOLID lzma
!include "MUI2.nsh"
!define BUILD "..\release\native-build"
!ifdef SETUP_TEST
    !define ID "WordCalcSetupTest"
    !define APP "WordCalcTest.exe"
    !define LINK "$INSTDIR\TestShortcut.lnk"
    !define OUTPUT "${BUILD}\SetupTest.exe"
!else
    !define ID "WordCalcNative"
    !define APP "WordCalc.exe"
    !define LINK "$SMPROGRAMS\WordCalc.lnk"
    !define OUTPUT "..\release\WordCalc-Setup-${VERSION}.exe"
!endif
!ifdef MAKE_UNINSTALLER
    OutFile "${BUILD}\MakeUninstaller.exe"
    SilentInstall silent
!else
    OutFile "${OUTPUT}"
!endif
!define PUBLISHER "Md. Akram Hossain"
!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\${ID}"
Name "WordCalc"
BrandingText "WordCalc  ${VERSION}"
InstallDir "$LOCALAPPDATA\${ID}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "ProductName" "WordCalc"
VIAddVersionKey "FileDescription" "WordCalc Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "WordCalc"
!define MUI_ICON "${BUILD}\WordCalc.ico"
!define MUI_UNICON "${BUILD}\WordCalc.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${BUILD}\wizard.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "${BUILD}\wizard.bmp"
!define MUI_WELCOMEPAGE_TITLE "Install WordCalc for Word"
!define MUI_WELCOMEPAGE_TEXT "Add variables and live calculations to desktop Word. Everything runs offline.$\r$\n$\r$\nSetup installs WordCalc for your Windows account and updates any previous native installation.$\r$\n$\r$\nSave your work and close Word before continuing."
!define MUI_PAGE_CUSTOMFUNCTION_SHOW Welcome
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "WordCalc is ready"
!define MUI_FINISHPAGE_TEXT "Open Microsoft Word and look for WordCalc on the Home tab."
!define MUI_FINISHPAGE_RUN "$INSTDIR\WordCalc.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open Microsoft Word"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Remove WordCalc from Word and your Windows account? Your documents and their displayed results will remain intact.$\r$\n$\r$\nSave your work and close Word first."
!ifndef SIGNED_UNINSTALLER
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!define MUI_FINISHPAGE_TEXT "WordCalc has been removed. Your documents are unchanged."
!insertmacro MUI_UNPAGE_FINISH
!endif
!insertmacro MUI_LANGUAGE "English"

Function Welcome
    IfFileExists "$INSTDIR\WordCalc.dll" 0 fresh
    SendMessage $mui.WelcomePage.Title ${WM_SETTEXT} 0 "STR:Update or repair WordCalc"
    GetDlgItem $0 $HWNDPARENT 1
    ReadRegStr $1 HKCU "${ARP}" "DisplayVersion"
    StrCmp $1 "${VERSION}" repair
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Update"
    Return
    repair:
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Repair"
    Return
    fresh:
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:Install"
FunctionEnd

!macro CheckWord
    SetShellVarContext current
    StrCpy $INSTDIR "$LOCALAPPDATA\${ID}"
!ifndef SETUP_TEST
    check:
    FindWindow $0 "OpusApp"
    StrCmp $0 0 ready
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Close Word and wait for it to finish exiting, then choose Retry. If Word is still running in the background, check Task Manager." /SD IDCANCEL IDRETRY check
    Abort
    ready:
!endif
    ClearErrors
!macroend

Section "WordCalc"
!ifdef MAKE_UNINSTALLER
    WriteUninstaller "$EXEDIR\${ID}-Uninstall.exe"
    IfErrors 0 +2
    SetErrorLevel 1
!else
!ifdef SETUP_TEST
    ; Reproduce an upgrade from a version without an Installed Apps entry.
    ReadRegStr $1 HKCU "${ARP}" "DisplayVersion"
!endif
    !insertmacro CheckWord
    ; Release 528040 is the first .NET Framework 4.8 release.
    ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full" "Release"
    IfErrors unknownVersion
    IntCmp $0 528040 frameworkReady outdated frameworkReady
    outdated:
    MessageBox MB_ICONSTOP "WordCalc requires .NET Framework 4.8 or later. Windows reported release $0." /SD IDOK
    Abort
    unknownVersion:
    ; Some machines restrict registry reads. Let the actual registration verify runtime availability.
    ClearErrors
    frameworkReady:
    SetOutPath "$INSTDIR"
    DetailPrint "Installing WordCalc for the current user..."
    File "${BUILD}\WordCalc.dll"
    File /oname=WordCalc.exe "${BUILD}\${APP}"
    File "README.md"
!ifdef SIGNED_UNINSTALLER
    File /oname=Uninstall.exe "${BUILD}\${ID}-Uninstall.exe"
!else
    WriteUninstaller "$INSTDIR\Uninstall.exe"
!endif
    IfErrors failed
    ClearErrors
    ExecWait '"$INSTDIR\WordCalc.exe" /register' $0
    IfErrors launchFailed
    StrCmp $0 0 registered
    MessageBox MB_ICONSTOP "WordCalc could not register the Word add-in (exit code $0). Close Word and retry setup." /SD IDOK
    Abort
    launchFailed:
    MessageBox MB_ICONSTOP "Windows could not start $INSTDIR\WordCalc.exe to register the add-in. Check the application permissions and retry." /SD IDOK
    Abort
    registered:
    ; Remove the per-user shortcut left by WordCalc 1.9.0 and 1.9.1.
    Delete "${LINK}"
    WriteRegStr HKCU "${ARP}" "Publisher" "${PUBLISHER}"
    WriteRegStr HKCU "${ARP}" "DisplayName" "WordCalc"
    WriteRegStr HKCU "${ARP}" "DisplayVersion" "${VERSION}"
    WriteRegStr HKCU "${ARP}" "DisplayIcon" '"$INSTDIR\WordCalc.exe",0'
    WriteRegStr HKCU "${ARP}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
    WriteRegStr HKCU "${ARP}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
    WriteRegDWORD HKCU "${ARP}" "NoModify" 1
    WriteRegDWORD HKCU "${ARP}" "NoRepair" 1
    IfErrors failed
    Goto done
    failed:
    MessageBox MB_ICONSTOP "WordCalc could not finish installation. Close Word and run setup again to repair it." /SD IDOK
    Abort
    done:
!endif
SectionEnd

!ifndef SIGNED_UNINSTALLER
Section "Uninstall"
    !insertmacro CheckWord
    InitPluginsDir
    File /oname=$PLUGINSDIR\Check.exe "${BUILD}\${APP}"
    ClearErrors
    ExecWait '"$PLUGINSDIR\Check.exe" /unregister' $0
    IfErrors failed
    StrCmp $0 0 +2
    Goto failed
    ClearErrors
    Delete "${LINK}"
    Delete "$INSTDIR\WordCalc.dll"
    Delete "$INSTDIR\WordCalc.exe"
    Delete "$INSTDIR\README.md"
    IfErrors failed
    DeleteRegKey HKCU "Software\${ID}\DialogPositions"
    DeleteRegKey HKCU "Software\${ID}\Settings"
    DeleteRegKey /ifempty HKCU "Software\${ID}"
    DeleteRegKey HKCU "${ARP}"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
    Goto done
    failed:
    MessageBox MB_ICONSTOP "Removal was incomplete. Close Word and run the uninstaller again." /SD IDOK
    Abort
    done:
SectionEnd
!endif
