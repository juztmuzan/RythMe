; The language chooser opens on English, whatever language Windows uses.
; When Windows asks for admin rights the installer starts a second copy of itself: that one keeps the choice.
!macro preInit
  StrCpy $LANGUAGE 1033
  !ifndef BUILD_UNINSTALLER
    ${If} ${UAC_IsInnerInstance}
      !insertmacro UAC_AsUser_GetGlobalVar $LANGUAGE
    ${EndIf}
  !endif
!macroend

; RythMe reads this when it starts (installedLang in main.mjs): 1033 is English, 1057 is Indonesian.
!macro customInstall
  ; When RythMe renews itself (lib/app-update.mjs) nobody is asked for a language: without the file the app keeps its own.
  ${ifNot} ${isUpdated}
    FileOpen $0 "$INSTDIR\resources\language.txt" w
    FileWrite $0 "$LANGUAGE"
    FileClose $0
  ${endIf}
  ; An update keeps the shortcuts it finds, and Windows sees no difference between "rythMe" (up to 1.3.1) and "RythMe":
  ; moving each onto itself gives it the new capital.
  Rename "$newDesktopLink" "$newDesktopLink"
  Rename "$newStartMenuLink" "$newStartMenuLink"
  ClearErrors
  ; Windows' own compression for programs: the folder takes less than half the room, and nothing in the files changes.
  ; Where it isn't possible (another file system, an old Windows) the files stay as they are.
  DetailPrint "Compressing files..."
  nsExec::Exec '"$SYSDIR\compact.exe" /c /s:"$INSTDIR" /a /i /q /exe:lzx'
  Pop $0
  ; electron-builder keeps a copy of the whole installer for its own kind of automatic updates, which RythMe doesn't use: 185 MB for nothing.
  ; This also clears the copy an earlier version left. The folder is only removed when it is empty.
  SetShellVarContext current
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
  ${If} $installMode == "all"
    SetShellVarContext all
  ${EndIf}
  ClearErrors
!macroend

; The app used to be called Lumewave. An update of it would go into "Lumewave\RythMe": put it in a "RythMe" folder next to the old one.
; The old version itself is found through the registry and removed as in any update.
!macro useNewFolderName
  StrCpy $0 $INSTDIR "" -9
  ${If} $0 == "\Lumewave"
    StrCpy $INSTDIR $INSTDIR -9
    StrCpy $INSTDIR "$INSTDIR\RythMe"
  ${EndIf}
!macroend
!macro customInit ; silent installs
  !insertmacro useNewFolderName
!macroend
!macro customPageAfterChangeDir ; a page without anything to show, passed on the way to the installation
  Page custom newFolderName
  Function newFolderName
    !insertmacro useNewFolderName
  FunctionEnd
!macroend

; "Open with Windows" (app:autostart in main.mjs) is an entry of the user's own in the registry. An update removes the old version too: then it stays.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "RythMe"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "RythMe"
    ClearErrors
  ${endIf}
!macroend
