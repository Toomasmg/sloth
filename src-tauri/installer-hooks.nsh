; Instalaciones anteriores de Sloth hechas con Electron: se desinstala el programa viejo antes de instalar
; este, para que no queden dos Sloth ni accesos directos repetidos. Los datos (%APPDATA%\Sloth) no se tocan:
; la versión nueva sigue usando la misma carpeta.
!macro NSIS_HOOK_PREINSTALL
  IfFileExists "$LOCALAPPDATA\Programs\Sloth\Uninstall Sloth.exe" 0 +4
    ExecWait '"$LOCALAPPDATA\Programs\Sloth\Uninstall Sloth.exe" /currentuser /S _?=$LOCALAPPDATA\Programs\Sloth'
    RMDir /r "$LOCALAPPDATA\Programs\Sloth"
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\0169b5fe-df85-51bc-8c3c-54b3276a08d2"
!macroend

; Los enlaces sloth:// los registra solo el instalador: así una copia de desarrollo o de prueba nunca se los quita a
; la instalada. Sloth acepta únicamente esa forma, el enlace como único argumento.
; electron-updater lanza el instalador con --force-run y espera que la app vuelva a abrirse sola.
!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\sloth" "" "URL:Sloth"
  WriteRegStr HKCU "Software\Classes\sloth" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\sloth\DefaultIcon" "" '"$INSTDIR\${MAINBINARYNAME}.exe",0'
  WriteRegStr HKCU "Software\Classes\sloth\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
  ClearErrors
  ${GetParameters} $R1
  ${GetOptions} $R1 "--force-run" $R0
  ${IfNot} ${Errors}
    Exec '"$INSTDIR\${MAINBINARYNAME}.exe"'
  ${EndIf}
!macroend

; Si el registro apunta a otra copia, no se toca.
!macro NSIS_HOOK_POSTUNINSTALL
  ReadRegStr $R0 HKCU "Software\Classes\sloth\shell\open\command" ""
  ${If} $R0 == '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'
    DeleteRegKey HKCU "Software\Classes\sloth"
  ${EndIf}
!macroend
