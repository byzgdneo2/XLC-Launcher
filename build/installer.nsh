; XLC 启动器安装器自定义脚本（electron-builder 的 nsis.include）
;
; 修「应用和功能」里版本号显示不对的问题。
;
; 背景：electron-builder 写卸载注册表时
;   DisplayName    = ${UNINSTALL_DISPLAY_NAME}（默认 "${productName} ${version}"）
;   DisplayVersion = ${VERSION}（= package.json 根 version）
;
; 1) DisplayName 重复版本号
;    本项目 productName 里已经带了版本号（"Xero Lite Craft Launcher 1.5"），
;    根 version 又是 semver 强制的三段式（1.5.0），默认拼出来就是
;    "Xero Lite Craft Launcher 1.5 1.5.0" —— 版本号出现两次。
;    改法：package.json 用 nsis.uninstallDisplayName 指定干净的显示名，这里不处理。
;
; 2) DisplayVersion 显示成 "1.5.0" 而不是对外版本号 "1.5"
;    根 version 必须三段式（electron-builder 用 semver 校验，"1.5" 直接判非法、
;    打包会失败），所以 ${VERSION} 恒为 1.5.0。但对外版本号（APP_VERSION、产物
;    文件名、内置公告、官网）统一是 "1.5"，用户在「应用和功能」里看到的也该是 1.5。
;    改法：安装段末尾把 DisplayVersion 改写成去掉尾随 ".0" 的形式。
;    customInstall 宏在 installer.nsh 写完注册表之后才被调用（见 installSection.nsh），
;    覆盖写入安全。
;
; 卸载器不读 DisplayVersion（只删键），所以不用管卸载路径。
;
; 注意：UNINSTALL_REGISTRY_KEY 宏本身已含完整路径
;   "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}"
; SHELL_CONTEXT 宏按安装模式展开成 HKCU / HKLM，别写死根键。
;
; ---- NSIS 字符串截取的坑（实测踩过，别再改回去）----
;   StrCpy $x "$s" -1      → 砍掉最后 1 个字符（"1.5.0" 得到 "1.5."），**不是**取最后一个字符
;   StrCpy $x "$s" -2 1    → 从倒数第 2 位起取 1 个（"1.5.0" 得到 ".5"）
;   StrCpy $x "$s" -2      → 砍掉最后 2 个字符（"1.5.0" 得到 "1.5"）✓
; 所以「判断结尾是不是 .0」不能靠取末两位字符（那样条件永不成立，宏会静默不改），
; 要用「砍掉 .0 后拼回来是否等于原值」来判。

!macro customInstall
  ; 只在结尾恰好是 ".0" 时改写；1.5.1 / 1.6.0 这类带非零补丁号的保持原样
  StrCpy $0 "${VERSION}"
  StrCpy $1 "$0" -2        ; 砍掉最后 2 个字符
  StrCpy $2 "$1.0"         ; 拼回去，用它和原值比
  ${if} $2 == $0
    StrCpy $0 "$1"         ; 确认结尾是 ".0" → 用砍掉后的值
  ${endIf}

  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion" "$0"
!macroend
