; インストール時に「デスクトップにショートカットを作成する」チェックボックスを表示する。
; デフォルトはチェックON。electron-builder の assisted インストーラ用カスタムスクリプト。

!include "nsDialogs.nsh"
!include "LogicLib.nsh"

Var DesktopCheckbox
Var CreateDesktopState

; 既定は「作成する(1)」。万一ページが出なくてもデフォルトでショートカットが作られる
!macro customInit
  StrCpy $CreateDesktopState 1
!macroend

; ディレクトリ選択の後に、追加オプションのページを挟む
!macro customPageAfterChangeDir
  Page custom desktopShortcutPageCreate desktopShortcutPageLeave
!macroend

Function desktopShortcutPageCreate
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 24u "インストールする内容を選べます。"
  Pop $1
  ${NSD_CreateCheckbox} 0 30u 100% 14u "デスクトップにショートカットを作成する"
  Pop $DesktopCheckbox
  ${If} $CreateDesktopState == 1
    ${NSD_Check} $DesktopCheckbox
  ${EndIf}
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
