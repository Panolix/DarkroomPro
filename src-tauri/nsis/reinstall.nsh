; DarkroomPro reinstall/uninstall page, adapted from the Tauri CLI 2.11.4
; NSIS template. Re-diff against the upstream template whenever
; @tauri-apps/cli is upgraded.
;
; Differences from upstream:
;   - detects legacy MSI installs published by "panolix" (v1.0.2 - v1.3.3)
;     or the unreleased "darkroompro" identifier, so an old per-machine MSI
;     is uninstalled before the new per-user NSIS install is applied.
;     The 64-bit registry view is read explicitly because the 32-bit NSIS
;     installer would otherwise only see WOW6432Node.
;   - cleans up an in-place NSIS uninstaller directory after a successful
;     uninstall-before-install

Var PreviousInstallDir

!macro DarkroomProUse64BitRegistryView
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
!macroend

!macro DarkroomProRestoreRegistryView
  ${If} ${RunningX64}
    SetRegView 32
  ${EndIf}
!macroend

Function FindWixInstall
  StrCpy $WixMode 0
  StrCpy $R6 ""
  StrCpy $0 0
  !insertmacro DarkroomProUse64BitRegistryView
  wix_loop:
    EnumRegKey $1 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall" $0
    StrCmp $1 "" wix_loop_done ; Exit loop if there is no more keys to loop on
    IntOp $0 $0 + 1
    ReadRegStr $R0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$1" "DisplayName"
    ReadRegStr $R1 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$1" "Publisher"
    StrCmp "$R0$R1" "${PRODUCTNAME}${MANUFACTURER}" wix_match
    ; DarkroomPro compatibility: detect MSI installs published by the legacy
    ; default publisher ("panolix") and the unreleased old bundle identifier.
    StrCmp "$R0$R1" "${PRODUCTNAME}panolix" wix_match
    StrCmp "$R0$R1" "${PRODUCTNAME}darkroompro" wix_match
    Goto wix_loop
  wix_match:
    ; Only installations that are uninstalled through msiexec were installed by WiX.
    ReadRegStr $R0 HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$1" "UninstallString"
    ${If} $R0 == ""
      Goto wix_loop
    ${EndIf}
    ${StrCase} $R1 $R0 "L"
    ; Prefix with a sentinel so a match at index 0 can be distinguished from
    ; the empty string StrLoc returns when "msiexec" is not present.
    StrCpy $R1 "x$R1"
    ${StrLoc} $R0 $R1 "msiexec" ">"
    StrCmp $R0 "" wix_loop
    StrCpy $WixMode 1
    StrCpy $R6 "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\$1"
    Goto wix_loop_done
  wix_loop_done:
  !insertmacro DarkroomProRestoreRegistryView
FunctionEnd

Function PageReinstall
  ; Uninstall previous WiX installation if it exists.
  Call FindWixInstall
  ${If} $WixMode = 1
    Goto compare_version
  ${EndIf}

  ; Check if there is an existing installation, if not, abort the reinstall page
  ReadRegStr $R0 SHCTX "${UNINSTKEY}" ""
  ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"
  ${IfThen} "$R0$R1" == "" ${|} Abort ${|}

  ; Compare this installer version with the existing installation
  ; and modify the messages presented to the user accordingly
  compare_version:
  StrCpy $R4 "$(older)"
  ${If} $WixMode = 1
    !insertmacro DarkroomProUse64BitRegistryView
    ReadRegStr $R0 HKLM "$R6" "DisplayVersion"
    !insertmacro DarkroomProRestoreRegistryView
  ${Else}
    ReadRegStr $R0 SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${EndIf}
  ${IfThen} $R0 == "" ${|} StrCpy $R4 "$(unknown)" ${|}

  nsis_tauri_utils::SemverCompare "${VERSION}" $R0
  Pop $R0
  ; Reinstalling the same version
  ${If} $R0 = 0
    StrCpy $R1 "$(alreadyInstalledLong)"
    StrCpy $R2 "$(addOrReinstall)"
    StrCpy $R3 "$(uninstallApp)"
    !insertmacro MUI_HEADER_TEXT "$(alreadyInstalled)" "$(chooseMaintenanceOption)"
  ; Upgrading
  ${ElseIf} $R0 = 1
    StrCpy $R1 "$(olderOrUnknownVersionInstalled)"
    StrCpy $R2 "$(uninstallBeforeInstalling)"
    StrCpy $R3 "$(dontUninstall)"
    !insertmacro MUI_HEADER_TEXT "$(alreadyInstalled)" "$(choowHowToInstall)"
  ; Downgrading
  ${ElseIf} $R0 = -1
    StrCpy $R1 "$(newerVersionInstalled)"
    StrCpy $R2 "$(uninstallBeforeInstalling)"
    !if "${ALLOWDOWNGRADES}" == "true"
      StrCpy $R3 "$(dontUninstall)"
    !else
      StrCpy $R3 "$(dontUninstallDowngrade)"
    !endif
    !insertmacro MUI_HEADER_TEXT "$(alreadyInstalled)" "$(choowHowToInstall)"
  ${Else}
    Abort
  ${EndIf}

  ; Skip showing the page if passive
  ${If} $PassiveMode = 1
    Call PageLeaveReinstall
  ${Else}
    nsDialogs::Create 1018
    Pop $R4
    ${IfThen} $(^RTL) = 1 ${|} nsDialogs::SetRTL $(^RTL) ${|}

    ${NSD_CreateLabel} 0 0 100% 24u $R1
    Pop $R1

    ${NSD_CreateRadioButton} 30u 50u -30u 8u $R2
    Pop $R2
    ${NSD_OnClick} $R2 PageReinstallUpdateSelection

    ${NSD_CreateRadioButton} 30u 70u -30u 8u $R3
    Pop $R3
    ; Disable this radio button if downgrading and downgrades are disabled
    !if "${ALLOWDOWNGRADES}" == "false"
      ${IfThen} $R0 = -1 ${|} EnableWindow $R3 0 ${|}
    !endif
    ${NSD_OnClick} $R3 PageReinstallUpdateSelection

    ; Check the first radio button if this is the first time we enter this
    ; page or if the second button wasn't selected the last time we were here
    ${If} $ReinstallPageCheck <> 2
      SendMessage $R2 ${BM_SETCHECK} ${BST_CHECKED} 0
    ${Else}
      SendMessage $R3 ${BM_SETCHECK} ${BST_CHECKED} 0
    ${EndIf}

    ${NSD_SetFocus} $R2
    nsDialogs::Show
  ${EndIf}
FunctionEnd

Function PageReinstallUpdateSelection
  ${NSD_GetState} $R2 $R1
  ${If} $R1 == ${BST_CHECKED}
    StrCpy $ReinstallPageCheck 1
  ${Else}
    StrCpy $ReinstallPageCheck 2
  ${EndIf}
FunctionEnd

Function PageLeaveReinstall
  ${NSD_GetState} $R2 $R1

  ; If migrating from WiX, always uninstall
  ${If} $WixMode = 1
    Goto reinst_uninstall
  ${EndIf}

  ; In update mode, always proceeds without uninstalling
  ${If} $UpdateMode = 1
    Goto reinst_done
  ${EndIf}

  ; $R0 holds whether same(0)/upgrading(1)/downgrading(-1) version
  ; $R1 holds the radio buttons state:
  ;   1 => first choice was selected
  ;   0 => second choice was selected
  ${If} $R0 = 0 ; Same version, proceed
    ${If} $R1 = 1
      Goto reinst_done
    ${Else}
      Goto reinst_uninstall
    ${EndIf}
  ${ElseIf} $R0 = 1 ; Upgrading
    ${If} $R1 = 1
      Goto reinst_uninstall
    ${Else}
      Goto reinst_done
    ${EndIf}
  ${ElseIf} $R0 = -1 ; Downgrading
    ${If} $R1 = 1
      Goto reinst_uninstall
    ${Else}
      Goto reinst_done
    ${EndIf}
  ${EndIf}

  reinst_uninstall:
    HideWindow
    ClearErrors
    StrCpy $PreviousInstallDir ""

    ${If} $WixMode = 1
      ; Legacy MSI is per-machine; Windows Installer may prompt for elevation.
      !insertmacro DarkroomProUse64BitRegistryView
      ReadRegStr $R1 HKLM "$R6" "UninstallString"
      !insertmacro DarkroomProRestoreRegistryView
      ExecWait '$R1' $0
    ${Else}
      ReadRegStr $PreviousInstallDir SHCTX "${MANUPRODUCTKEY}" ""
      ; Compatibility fallback for legacy publisher NSIS installs.
      ${If} $PreviousInstallDir == ""
        ReadRegStr $PreviousInstallDir HKCU "Software\panolix\DarkroomPro" ""
      ${EndIf}
      ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"
      ${IfThen} $UpdateMode = 1 ${|} StrCpy $R1 "$R1 /UPDATE" ${|}
      ${IfThen} $PassiveMode = 1 ${|} StrCpy $R1 "$R1 /P" ${|}
      StrCpy $R1 "$R1 _?=$PreviousInstallDir"
      ExecWait '$R1' $0
    ${EndIf}

    BringToFront

    ${IfThen} ${Errors} ${|} StrCpy $0 2 ${|}

    ${If} $0 <> 0
      ; User cancelled MSI uninstaller? return to select un/reinstall page
      ${If} $WixMode = 1
      ${AndIf} $0 = 1602
        Abort
      ${EndIf}

      ; User cancelled NSIS uninstaller? return to select un/reinstall page
      ${If} $WixMode = 0
      ${AndIf} $0 = 1
        Abort
      ${EndIf}

      ; Other errors? show generic error message and return to select un/reinstall page
      MessageBox MB_ICONEXCLAMATION "$(unableToUninstall)"
      Abort
    ${EndIf}

    ; For an in-place NSIS uninstall, make sure the old binary is gone before
    ; proceeding. A legacy MSI migration does not require this check: an old
    ; per-user NSIS install may still exist alongside the MSI and will be
    ; overwritten by the new installer.
    ${If} $WixMode = 0
      ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
        MessageBox MB_ICONEXCLAMATION "$(unableToUninstall)"
        Abort
      ${EndIf}
    ${EndIf}

    ; The NSIS uninstaller was run in place (`_?=`), so it cannot delete itself
    ; and the install directory, clean them up here once the uninstall succeeded.
    ${If} $WixMode = 0
    ${AndIf} $PreviousInstallDir != ""
      Delete "$PreviousInstallDir\uninstall.exe"
      RMDir "$PreviousInstallDir"
    ${EndIf}
  reinst_done:
FunctionEnd
