; インストール時に「デスクトップにショートカットを作成する」チェックボックスを表示する。
; デフォルトはチェックON。electron-builder の assisted インストーラ用カスタムスクリプト。

!include "nsDialogs.nsh"
!include "LogicLib.nsh"

Var DesktopCheckbox
Var CreateDesktopState

; ディレクトリ選択の後に、追加オプションのページを挟む
!macro customPageAfterChangeDir
  Page custom desktopShortcutPageCreate desktopShortcutPageLeave
!macroend

Function desktopShortcutPageCreate
  !insertmacro MUI_HEADER_TEXT "追加オプション" "ショートカットの作成"
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateCheckbox} 0 10u 100% 12u "デスクトップにショートカットを作成する"
  Pop $DesktopCheckbox
  ${NSD_Check} $DesktopCheckbox   ; デフォルトでチェックON
  nsDialogs::Show
FunctionEnd

Function desktopShortcutPageLeave
  ${NSD_GetState} $DesktopCheckbox $CreateDesktopState
FunctionEnd

; チェックされていればデスクトップにショートカットを作る
!macro customInstall
  ${If} $CreateDesktopState == 1
    CreateShortcut "$DESKTOP\${PRODUCT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${EndIf}
!macroend

; アンインストール時に消す
!macro customUnInstall
  Delete "$DESKTOP\${PRODUCT_NAME}.lnk"
!macroend
