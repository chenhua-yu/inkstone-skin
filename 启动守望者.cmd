@echo off
chcp 65001 >nul
rem ============================================================
rem  手动启动「端砚皮肤守望者」(仅本次运行, 不注册任何开机自启)
rem  作用: 后台每 60 秒检查一次, 端砚更新覆盖皮肤后自动补回
rem  停止: 运行「停止守望者.cmd」
rem ============================================================
cd /d "%~dp0"
if not exist "%~dp0tools\skin-watcher.mjs" (
  echo [watcher] 找不到 tools\skin-watcher.mjs, 请确认解压完整
  pause
  exit /b 1
)
start "" wscript.exe "%~dp0tools\watcher-hidden.vbs" "%~dp0tools\skin-watcher.mjs"
timeout /t 2 >nul
echo [watcher] 已在后台启动 (未注册开机自启, 重启后不再运行)
echo [watcher] 日志: %%APPDATA%%\inkstone-desktop\skins\watcher.log
timeout /t 3 >nul
