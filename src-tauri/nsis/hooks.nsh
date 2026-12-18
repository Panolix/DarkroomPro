; DarkroomPro NSIS installer hooks (Tauri CLI 2.11.x template).
;
; This file is included by Tauri before the generated product defines, so
; functions below use literal product/publisher names and ${__FILEDIR__}.
;
; It provides:
;   - legacy publisher ("panolix") registry compatibility
;   - clean shutdown of DarkroomPro
;   - Programs\DarkroomPro\ App + Uninstall Start Menu shortcuts
;   - removal of legacy root Start Menu shortcut and publisher registry keys

; Reinstall/uninstall page functions live next to this file. The Tauri 2.11.x
; bundler renders installer.nsi into a temp directory, so pass the absolute
; path through a define that installer.nsi includes after its product defines.
!define DARKROOMPRO_REINSTALL_NSH "${__FILEDIR__}\reinstall.nsh"

; Called from installer.nsi .onInit before RestorePreviousInstallLocation.
; Copies the previous install directory from the legacy publisher key into the
; new publisher key so Tauri's reinstall/uninstall flow sees the same path.
Function DarkroomProMigrateLegacyRegistry
  ReadRegStr $0 HKCU "Software\Panagiotis Smponias\DarkroomPro" ""
  ${If} $0 != ""
    Return
  ${EndIf}

  ; Legacy NSIS installs (publisher defaulted to "panolix" from the bundle
  ; identifier) store the install directory in the key's default value.
  ; Legacy MSI installs are detected and uninstalled by reinstall.nsh instead.
  ReadRegStr $0 HKCU "Software\panolix\DarkroomPro" ""
  ${If} $0 == ""
    Return
  ${EndIf}

  WriteRegStr HKCU "Software\Panagiotis Smponias\DarkroomPro" "" $0

  ReadRegStr $1 HKCU "Software\panolix\DarkroomPro" "Installer Language"
  ${If} $1 != ""
    WriteRegStr HKCU "Software\Panagiotis Smponias\DarkroomPro" "Installer Language" $1
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  ; Nothing extra here: the Tauri 2.13.x template already calls
  ; CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  ; immediately after this hook (DarkroomPro has no separate helper process;
  ; keepawake runs inside the main process).
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Required Start Menu layout: Programs\DarkroomPro\DarkroomPro.lnk (created
  ; by the template) and Programs\DarkroomPro\Uninstall DarkroomPro.lnk.
  ${If} $AppStartMenuFolder != ""
    StrCpy $0 $AppStartMenuFolder 1
    ${If} $0 != ">"
      CreateDirectory "$SMPROGRAMS\$AppStartMenuFolder"
      CreateShortcut "$SMPROGRAMS\$AppStartMenuFolder\Uninstall ${PRODUCTNAME}.lnk" "$INSTDIR\uninstall.exe" "" "$INSTDIR\uninstall.exe" 0
    ${EndIf}
  ${EndIf}

  ; Remove the old root Start Menu shortcut left by pre-migration installs.
  !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
  Pop $0
  ${If} $0 = 1
    !insertmacro UnpinShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  ${EndIf}

  ; Remove the legacy publisher registry key. Its install location and
  ; installer language were already migrated in .onInit.
  DeleteRegKey HKCU "Software\panolix\DarkroomPro"
  DeleteRegKey /ifempty HKCU "Software\panolix"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    ${If} $AppStartMenuFolder == ""
      !insertmacro MUI_STARTMENU_GETFOLDER Application $AppStartMenuFolder
    ${EndIf}
    ${If} $AppStartMenuFolder != ""
      Delete "$SMPROGRAMS\$AppStartMenuFolder\Uninstall ${PRODUCTNAME}.lnk"
      RMDir "$SMPROGRAMS\$AppStartMenuFolder"
    ${EndIf}
    !insertmacro IsShortcutTarget "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $0
    ${If} $0 = 1
      !insertmacro UnpinShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      Delete "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    ${EndIf}
  ${EndIf}
  DeleteRegKey HKCU "Software\panolix\DarkroomPro"
  DeleteRegKey /ifempty HKCU "Software\panolix"
!macroend
